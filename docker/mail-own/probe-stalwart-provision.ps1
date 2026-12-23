[CmdletBinding()]
param(
  [string]$Image = "stalwartlabs/stalwart:v1.2.4",
  [string]$BootstrapPassword = $env:DZ23_STALWART_BOOTSTRAP_PASSWORD,
  [string]$UserPassword = $env:DZ23_STALWART_USER_PASSWORD,
  [ValidateRange(1, 10000)]
  [int]$SearchCount = 1,
  [string]$ResourcePrefix = "dz23-stalwart-probe",
  [string]$Platform = "",
  [switch]$DynamicPorts,
  [switch]$KeepResources
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($BootstrapPassword) -or [string]::IsNullOrWhiteSpace($UserPassword)) {
  throw "Set DZ23_STALWART_BOOTSTRAP_PASSWORD and DZ23_STALWART_USER_PASSWORD in the process environment."
}
if ($Platform -and $Platform -notin @("linux/amd64", "linux/arm64")) {
  throw "Platform must be linux/amd64 or linux/arm64 when provided."
}
$platformArgs = if ($Platform) { @("--platform", $Platform) } else { @() }
$jmapReadinessAttempts = if ($Platform -eq "linux/arm64") { 60 } else { 30 }

$safeResourcePrefix = ($ResourcePrefix -replace '[^a-zA-Z0-9_.-]', '-')
if ([string]::IsNullOrWhiteSpace($safeResourcePrefix)) {
  throw "ResourcePrefix must contain at least one Docker-safe character."
}
$bootstrapContainer = "${safeResourcePrefix}-bootstrap"
$runtimeContainer = "${safeResourcePrefix}-runtime"
$restoreContainer = "${safeResourcePrefix}-restore"
$dataVolume = "${safeResourcePrefix}-data"
$configVolume = "${safeResourcePrefix}-config"
$restoreDataVolume = "${safeResourcePrefix}-restore-data"
$restoreConfigVolume = "${safeResourcePrefix}-restore-config"
$bootstrapPort = 18082
$httpsPort = 18444
$lmtpPort = 12424
$restoreHttpsPort = 18445

function Get-FreeTcpPort {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  try {
    $listener.Start()
    return ([System.Net.IPEndPoint]$listener.LocalEndpoint).Port
  } finally {
    $listener.Stop()
  }
}

if ($DynamicPorts) {
  $bootstrapPort = Get-FreeTcpPort
  $httpsPort = Get-FreeTcpPort
  $lmtpPort = Get-FreeTcpPort
  $restoreHttpsPort = Get-FreeTcpPort
}

function Invoke-Jmap {
  param(
    [string]$Url,
    [string]$Credential,
    [string]$Body,
    [switch]$Tls,
    [switch]$Get
  )

  $curlArgs = @("-sS", "--connect-timeout", "5", "--max-time", "5", "-u", $Credential)
  if (-not $Get) { $curlArgs += @("-H", "Content-Type: application/json", "--data-binary", "@-") }
  if ($Tls) { $curlArgs = @("-k") + $curlArgs }
  $response = if ($Get) { & curl.exe @curlArgs $Url } else { $Body | & curl.exe @curlArgs $Url }
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($response)) {
    throw "JMAP request failed: $Url"
  }
  return ($response | ConvertFrom-Json)
}

function Wait-TcpPort {
  param([int]$Port)
  for ($attempt = 0; $attempt -lt 45; $attempt++) {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $async = $null
    try {
      $async = $tcp.BeginConnect("127.0.0.1", $Port, $null, $null)
      if ($async.AsyncWaitHandle.WaitOne(1000) -and $tcp.Connected) {
        $tcp.EndConnect($async)
        return
      }
    } catch {
      # The port is not ready yet; retry within the bounded probe window.
    } finally {
      if ($tcp) { $tcp.Close() }
    }
    Start-Sleep -Seconds 1
  }
  throw "Timed out waiting for TCP port $Port"
}

function Read-LineWithTimeout {
  param(
    [System.IO.StreamReader]$Reader,
    [int]$TimeoutMs = 5000
  )

  $task = $Reader.ReadLineAsync()
  if (-not $task.Wait($TimeoutMs)) {
    throw "Timed out waiting for protocol response after ${TimeoutMs}ms"
  }
  return $task.Result
}

function Invoke-ImapProbe {
  param([string]$Username, [string]$Password, [int]$Port)

  $tcp = New-Object System.Net.Sockets.TcpClient
  $tcp.ReceiveTimeout = 5000
  $tcp.SendTimeout = 5000
  $network = $null
  $ssl = $null
  $reader = $null
  $writer = $null
  try {
    $tcp.Connect("127.0.0.1", $Port)
    $ssl = New-Object System.Net.Security.SslStream($tcp.GetStream(), $false, ({ param($sender, $certificate, $chain, $errors); return $true }))
    $ssl.AuthenticateAsClient("localhost")
    $ssl.ReadTimeout = 5000
    $ssl.WriteTimeout = 5000
    $reader = New-Object System.IO.StreamReader($ssl, [System.Text.Encoding]::ASCII, $false, 1024, $true)
    $writer = New-Object System.IO.StreamWriter($ssl, [System.Text.Encoding]::ASCII, 1024, $true)
    $writer.AutoFlush = $true
    $greeting = Read-LineWithTimeout $reader
    if ([string]::IsNullOrWhiteSpace($greeting)) { throw "IMAP greeting missing" }
    $writer.WriteLine("a1 LOGIN $Username $Password")
    $loginLine = ""
    do { $loginLine = Read-LineWithTimeout $reader } while ($loginLine -and $loginLine -notmatch '^a1\s')
    if ($loginLine -notmatch '^a1\s+OK') { throw "IMAP LOGIN rejected" }
    $writer.WriteLine("a2 SELECT INBOX")
    $selectLine = ""
    do { $selectLine = Read-LineWithTimeout $reader } while ($selectLine -and $selectLine -notmatch '^a2\s')
    if ($selectLine -notmatch '^a2\s+OK') { throw "IMAP SELECT INBOX rejected" }
    $writer.WriteLine("a3 LOGOUT")
    return $true
  } finally {
    if ($reader) { $reader.Dispose() }
    if ($writer) { $writer.Dispose() }
    if ($ssl) { $ssl.Dispose() }
    if ($tcp) { $tcp.Dispose() }
  }
}

function Invoke-SieveProbe {
  param([string]$Username, [string]$Password, [int]$Port)

  $tcp = New-Object System.Net.Sockets.TcpClient
  $tcp.ReceiveTimeout = 5000
  $tcp.SendTimeout = 5000
  $ssl = $null
  $reader = $null
  $writer = $null
  try {
    $tcp.Connect("127.0.0.1", $Port)
    $network = $tcp.GetStream()
    $network.ReadTimeout = 5000
    $network.WriteTimeout = 5000
    $reader = New-Object System.IO.StreamReader($network, [System.Text.Encoding]::ASCII, $false, 1024, $true)
    $writer = New-Object System.IO.StreamWriter($network, [System.Text.Encoding]::ASCII, 1024, $true)
    $writer.AutoFlush = $true
    $greeting = ""
    do { $greeting = Read-LineWithTimeout $reader } while ($greeting -and $greeting -notmatch '^OK')
    if ($greeting -notmatch '^OK') { throw "ManageSieve greeting missing" }
    $writer.WriteLine("STARTTLS")
    $startTlsLine = Read-LineWithTimeout $reader
    if ($startTlsLine -notmatch '^OK') { throw "ManageSieve STARTTLS rejected: $startTlsLine" }
    $reader.Dispose()
    $writer.Dispose()
    $ssl = New-Object System.Net.Security.SslStream($network, $false, ({ param($sender, $certificate, $chain, $errors); return $true }))
    $ssl.AuthenticateAsClient("localhost")
    $ssl.ReadTimeout = 5000
    $ssl.WriteTimeout = 5000
    $reader = New-Object System.IO.StreamReader($ssl, [System.Text.Encoding]::ASCII, $false, 1024, $true)
    $writer = New-Object System.IO.StreamWriter($ssl, [System.Text.Encoding]::ASCII, 1024, $true)
    $writer.AutoFlush = $true
    $postTlsGreeting = ""
    do { $postTlsGreeting = Read-LineWithTimeout $reader } while ($postTlsGreeting -and $postTlsGreeting -notmatch '^OK')
    if ($postTlsGreeting -notmatch '^OK') { throw "ManageSieve post-TLS greeting missing" }
    $plain = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes("`0$Username`0$Password"))
    $writer.WriteLine("AUTHENTICATE `"PLAIN`" `"$plain`"")
    $authLine = Read-LineWithTimeout $reader
    if ($authLine -notmatch '^OK') { throw "ManageSieve authentication rejected: $authLine" }
    $writer.WriteLine("LISTSCRIPTS")
    $listLine = ""
    do { $listLine = Read-LineWithTimeout $reader } while ($listLine -and $listLine -notmatch '^OK')
    if ($listLine -notmatch '^OK') { throw "ManageSieve LISTSCRIPTS rejected" }
    $writer.WriteLine("LOGOUT")
    return $true
  } finally {
    if ($reader) { $reader.Dispose() }
    if ($writer) { $writer.Dispose() }
    if ($ssl) { $ssl.Dispose() }
    if ($tcp) { $tcp.Dispose() }
  }
}

function Test-TlsProtocol {
  param([int]$Port, [System.Security.Authentication.SslProtocols]$Protocol)

  for ($attempt = 0; $attempt -lt 10; $attempt++) {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $ssl = $null
    try {
      $tcp.ReceiveTimeout = 5000
      $tcp.SendTimeout = 5000
      $tcp.Connect("127.0.0.1", $Port)
      $ssl = New-Object System.Net.Security.SslStream($tcp.GetStream(), $false, ({ param($sender, $certificate, $chain, $errors); return $true }))
      $ssl.AuthenticateAsClient("localhost", $null, $Protocol, $false)
      if ($ssl.IsAuthenticated) { return $true }
    } catch {
      # TLS listeners can accept TCP before the certificate/configuration is ready.
    } finally {
      if ($ssl) { $ssl.Dispose() }
      if ($tcp) { $tcp.Dispose() }
    }
    Start-Sleep -Seconds 1
  }
  return $false
}

function Invoke-LmtpGreetingProbe {
  param([int]$Port)

  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $reader = $null
    try {
      $tcp.ReceiveTimeout = 5000
      $tcp.SendTimeout = 5000
      $tcp.Connect("127.0.0.1", $Port)
      $reader = New-Object System.IO.StreamReader($tcp.GetStream(), [System.Text.Encoding]::ASCII, $false, 1024, $true)
      $greeting = Read-LineWithTimeout $reader
      if ($greeting -match '^220\s') { return $true }
    } catch {
      # Listener startup can accept and close a socket while the registry settles.
    } finally {
      if ($reader) { $reader.Dispose() }
      if ($tcp) { $tcp.Dispose() }
    }
    Start-Sleep -Milliseconds 500
  }
  throw "LMTP listener did not provide a 220 greeting after bounded retries"
}

function Invoke-LmtpDeliveryProbe {
  param([int]$Port)

  $tcp = New-Object System.Net.Sockets.TcpClient
  $reader = $null
  $writer = $null
  try {
    $tcp.ReceiveTimeout = 30000
    $tcp.SendTimeout = 5000
    $tcp.Connect("127.0.0.1", $Port)
    $network = $tcp.GetStream()
    $network.ReadTimeout = 30000
    $network.WriteTimeout = 5000
    $reader = New-Object System.IO.StreamReader($network, [System.Text.Encoding]::ASCII, $false, 4096, $true)
    $writer = New-Object System.IO.StreamWriter($network, [System.Text.Encoding]::ASCII, 4096, $true)
    $writer.NewLine = "`r`n"
    $writer.AutoFlush = $true
    $greeting = Read-LineWithTimeout $reader 30000
    if ($greeting -notmatch '^220\s') { throw "LMTP delivery greeting missing: $greeting" }
    $writer.WriteLine("LHLO dz23-probe")
    do { $line = Read-LineWithTimeout $reader 30000 } while ($line -and $line -notmatch '^250\s')
    if ($line -notmatch '^250\s') { throw "LMTP LHLO rejected: $line" }
    $writer.WriteLine("MAIL FROM:<alice@probe.example.test>")
    $mailResponse = Read-LineWithTimeout $reader 30000
    if ($mailResponse -notmatch '^250\s') { throw "LMTP MAIL FROM rejected: $mailResponse" }
    $writer.WriteLine("RCPT TO:<bob@probe.example.test>")
    $rcptResponse = Read-LineWithTimeout $reader 30000
    if ($rcptResponse -notmatch '^250\s') { throw "LMTP RCPT TO rejected: $rcptResponse" }
    $writer.WriteLine("DATA")
    $dataResponse = Read-LineWithTimeout $reader 30000
    if ($dataResponse -notmatch '^354\s') { throw "LMTP DATA rejected: $dataResponse" }
    $writer.Write("From: alice@probe.example.test`r`nTo: bob@probe.example.test`r`nSubject: DZ23 LMTP delivery probe`r`nMessage-ID: <dz23-lmtp-delivery@probe.example.test>`r`nDate: Mon, 01 Jan 2024 00:00:00 +0000`r`nMIME-Version: 1.0`r`nContent-Type: text/plain; charset=utf-8`r`n`r`nLMTP delivery probe.`r`n.`r`n")
    $finalResponse = Read-LineWithTimeout $reader 30000
    if ($finalResponse -notmatch '^250\s') { throw "LMTP DATA final response rejected: $finalResponse" }
    return $true
  } finally {
    if ($reader) { $reader.Dispose() }
    if ($writer) { $writer.Dispose() }
    if ($tcp) { $tcp.Dispose() }
  }
}

function Remove-ProbeResources {
  docker rm -f $bootstrapContainer $runtimeContainer $restoreContainer $copyDataContainer $copyConfigContainer 2>$null | Out-Null
  docker volume rm -f $dataVolume $configVolume $restoreDataVolume $restoreConfigVolume 2>$null | Out-Null
}

function Copy-DockerVolume {
  param(
    [Parameter(Mandatory = $true)][string]$SourceVolume,
    [Parameter(Mandatory = $true)][string]$DestinationVolume,
    [Parameter(Mandatory = $true)][string]$CopyContainer,
    [int]$TimeoutSeconds = 120
  )

  $job = Start-Job -ScriptBlock {
    param($SourceVolume, $DestinationVolume, $CopyContainer)
    & docker run --name $CopyContainer --rm `
      -v "${SourceVolume}:/src:ro" `
      -v "${DestinationVolume}:/dst" `
      alpine:3.20 sh -c "tar -C /src -cf - . | tar -C /dst -xf -"
    [int]$LASTEXITCODE
  } -ArgumentList $SourceVolume, $DestinationVolume, $CopyContainer

  try {
    if ($null -eq (Wait-Job -Job $job -Timeout $TimeoutSeconds)) {
      Stop-Job -Job $job -ErrorAction SilentlyContinue
      throw "Timed out copying Docker volume $SourceVolume to $DestinationVolume after ${TimeoutSeconds}s"
    }
    $result = @(Receive-Job -Job $job -ErrorAction SilentlyContinue)
    $exitCode = if ($result.Count -gt 0) { [int]$result[-1] } else { 1 }
    if ($exitCode -ne 0) {
      throw "Docker volume copy failed for $SourceVolume to $DestinationVolume (exit $exitCode)"
    }
  } finally {
    Remove-Job -Job $job -Force -ErrorAction SilentlyContinue
    docker rm -f $CopyContainer 2>$null | Out-Null
  }
}

try {
  Remove-ProbeResources
  docker volume create $dataVolume | Out-Null
  docker volume create $configVolume | Out-Null

  $bootstrapCredential = "admin:$BootstrapPassword"
  docker run @platformArgs -d --name $bootstrapContainer `
    -p "${bootstrapPort}:8080" `
    -e "STALWART_RECOVERY_ADMIN=$bootstrapCredential" `
    -e STALWART_RECOVERY_MODE_BIND=0.0.0.0 `
    -v "${dataVolume}:/var/lib/stalwart" `
    -v "${configVolume}:/etc/stalwart" `
    $Image | Out-Null

  Wait-TcpPort $bootstrapPort

  $bootstrapGet = @{
    methodCalls = @(, @("x:Bootstrap/get", @{ ids = @("singleton") }, "c0"))
    using = @("urn:ietf:params:jmap:core", "urn:stalwart:jmap")
  } | ConvertTo-Json -Depth 8 -Compress
  $bootstrapReady = $false
  for ($attempt = 0; $attempt -lt $jmapReadinessAttempts; $attempt++) {
    try {
      $null = Invoke-Jmap "http://127.0.0.1:$bootstrapPort/jmap/" $bootstrapCredential $bootstrapGet
      $bootstrapReady = $true
      break
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if (-not $bootstrapReady) { throw "Timed out waiting for Stalwart bootstrap JMAP" }

  $bootstrapSet = @{
    methodCalls = @(, @(
        "x:Bootstrap/set",
        @{ update = @{ singleton = @{ defaultHostname = "mail.example.test"; defaultDomain = "example.test"; requestTlsCertificate = $false; generateDkimKeys = $false } } },
        "c1"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:stalwart:jmap")
  } | ConvertTo-Json -Depth 12 -Compress

  $bootstrapResponse = Invoke-Jmap "http://127.0.0.1:$bootstrapPort/jmap/" $bootstrapCredential $bootstrapSet
  $bootstrapResult = $bootstrapResponse.methodResponses[0][1].updated.singleton
  $adminCredential = "$($bootstrapResult.username):$($bootstrapResult.secret)"

  docker rm -f $bootstrapContainer | Out-Null
  docker run @platformArgs -d --name $runtimeContainer `
    -p "${httpsPort}:443" `
    -p "19994:993" `
    -p "14191:4190" `
    -p "${lmtpPort}:24" `
    --read-only `
    --tmpfs "/tmp" `
    -v "${dataVolume}:/var/lib/stalwart" `
    -v "${configVolume}:/etc/stalwart" `
    $Image | Out-Null

  $runtimeReadOnly = docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' $runtimeContainer
  if ($runtimeReadOnly -ne "true") { throw "Stalwart runtime is not read-only" }

  Wait-TcpPort $httpsPort
  $tls12Ok = Test-TlsProtocol $httpsPort ([System.Security.Authentication.SslProtocols]::Tls12)
  $tls13Ok = Test-TlsProtocol $httpsPort ([System.Security.Authentication.SslProtocols]::Tls13)
  $session = $null
  for ($attempt = 0; $attempt -lt $jmapReadinessAttempts; $attempt++) {
    try {
      $session = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/session" $adminCredential "" -Tls -Get
      break
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if ($null -eq $session) { throw "Timed out waiting for Stalwart runtime JMAP session" }

  $lmtpListenerSet = @{
    methodCalls = @(, @(
        "x:NetworkListener/set",
        @{ create = @{ lmtp = @{ name = "dz23-lmtp"; protocol = "lmtp"; bind = @{ "0.0.0.0:24" = $true }; useTls = $false; implicitTls = $false; overrideProxyTrustedNetworks = @{}; tlsDisableCipherSuites = @{}; tlsDisableProtocols = @{} } } },
        "lmtp1"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:stalwart:jmap")
  } | ConvertTo-Json -Depth 16 -Compress
  $lmtpListenerResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" $adminCredential $lmtpListenerSet -Tls
  $lmtpListenerCreated = $null -ne $lmtpListenerResponse.methodResponses[0][1].created.lmtp.id
  if (-not $lmtpListenerCreated) { throw "Stalwart LMTP listener was not created" }

  $lmtpAuthSet = @{
    methodCalls = @(, @(
        "x:MtaStageAuth/set",
        @{ update = @{ singleton = @{ require = @{ else = "local_port != 25 && protocol != 'lmtp'" } } } },
        "lmtp2"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:stalwart:jmap")
  } | ConvertTo-Json -Depth 16 -Compress
  $lmtpAuthResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" $adminCredential $lmtpAuthSet -Tls
  $lmtpAuthConfigured = $null -eq $lmtpAuthResponse.methodResponses[0][1].notUpdated -and $null -ne $lmtpAuthResponse.methodResponses[0][1].updated
  if (-not $lmtpAuthConfigured) { throw "Stalwart LMTP AUTH policy was not updated" }

  $lmtpDataSet = @{
    methodCalls = @(, @(
        "x:MtaStageData/set",
        @{ update = @{ singleton = @{ enableSpamFilter = @{ else = "protocol != 'lmtp'" } } } },
        "lmtp3"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:stalwart:jmap")
  } | ConvertTo-Json -Depth 16 -Compress
  $lmtpDataResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" $adminCredential $lmtpDataSet -Tls
  $lmtpDataConfigured = $null -eq $lmtpDataResponse.methodResponses[0][1].notUpdated -and $null -ne $lmtpDataResponse.methodResponses[0][1].updated
  if (-not $lmtpDataConfigured) { throw "Stalwart LMTP DATA spam-filter policy was not updated" }

  docker restart $runtimeContainer | Out-Null
  Wait-TcpPort $httpsPort
  Wait-TcpPort $lmtpPort
  $lmtpGreetingOk = Invoke-LmtpGreetingProbe $lmtpPort
  if (-not $lmtpGreetingOk) { throw "Stalwart LMTP greeting probe failed" }

  $session = $null
  for ($attempt = 0; $attempt -lt $jmapReadinessAttempts; $attempt++) {
    try {
      $session = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/session" $adminCredential "" -Tls -Get
      break
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if ($null -eq $session) { throw "Timed out waiting for Stalwart JMAP after LMTP restart" }

  $domainSet = @{
    methodCalls = @(, @(
        "x:Domain/set",
        @{ create = @{ new1 = @{ aliases = @{}; certificateManagement = @{ "@type" = "Manual" }; dnsManagement = @{ "@type" = "Manual" }; name = "probe.example.test"; subAddressing = @{ "@type" = "Enabled" } } } },
        "c1"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:stalwart:jmap")
  } | ConvertTo-Json -Depth 12 -Compress
  $domainResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" $adminCredential $domainSet -Tls
  $domainId = $domainResponse.methodResponses[0][1].created.new1.id

  $accountMaxEmails = if ($SearchCount -gt 1) { $SearchCount + 1 } else { 1 }
  $accountTemplate = @{
    "@type" = "User"
    aliases = @{}
    credentials = @{ "0" = @{ "@type" = "Password"; secret = $UserPassword } }
    domainId = $domainId
    encryptionAtRest = @{ "@type" = "Disabled" }
    memberGroupIds = @{}
    permissions = @{ "@type" = "Inherit" }
    quotas = @{ maxEmails = $accountMaxEmails }
    roles = @{ "@type" = "User" }
  }
  $accountCreate = @{}
  foreach ($name in @("alice", "bob")) {
    $account = $accountTemplate.Clone()
    $account.name = $name
    $accountCreate[$name] = $account
  }
  $accountSet = @{
    methodCalls = @(, @(
        "x:Account/set",
        @{ create = $accountCreate },
        "c2"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:stalwart:jmap")
  } | ConvertTo-Json -Depth 16 -Compress
  $accountResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" $adminCredential $accountSet -Tls
  $created = $accountResponse.methodResponses[0][1].created
  $userSession = $null
  for ($attempt = 0; $attempt -lt 10; $attempt++) {
    try {
      $userSession = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/session" "alice@probe.example.test:$UserPassword" "" -Tls -Get
      break
    } catch {
      Start-Sleep -Milliseconds 500
    }
  }
  $mailAccountId = $userSession.primaryAccounts.'urn:ietf:params:jmap:mail'
  $mailboxGet = @{
    methodCalls = @(, @(
        "Mailbox/get",
        @{ accountId = $mailAccountId; ids = $null; properties = @("id", "name", "role", "totalEmails") },
        "m1"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
  } | ConvertTo-Json -Depth 12 -Compress
  $mailboxResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "alice@probe.example.test:$UserPassword" $mailboxGet -Tls
  $mailboxes = $mailboxResponse.methodResponses[0][1].list
  $inbox = @($mailboxes | Where-Object { $_.role -eq "inbox" })[0]
  $mailboxOk = $null -ne $inbox.id
  $mailboxIds = @{}
  $mailboxIds[$inbox.id] = $true
  $emailCreate = @{
    mailboxIds = $mailboxIds
    keywords = @{}
    from = @(, @{ email = "alice@probe.example.test" })
    to = @(, @{ email = "bob@probe.example.test" })
    subject = "Busca ação pt-BR"
    bodyStructure = @{ type = "text/plain"; partId = "1" }
    bodyValues = @{ "1" = @{ value = "Mensagem sintética para busca ação" } }
  }
  $emailSet = @{
    methodCalls = @(, @(
        "Email/set",
        @{ accountId = $mailAccountId; create = @{ probe1 = $emailCreate } },
        "m2"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
  } | ConvertTo-Json -Depth 16 -Compress
  $emailResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "alice@probe.example.test:$UserPassword" $emailSet -Tls
  $emailCreated = $emailResponse.methodResponses[0][1].created.probe1
  $emailOk = $null -ne $emailCreated.id
  $emailError = if ($emailResponse.methodResponses[0][1].notCreated) { ($emailResponse.methodResponses[0][1].notCreated.PSObject.Properties | ForEach-Object { $_.Value.type } | Sort-Object -Unique) -join "," } else { "" }
  $bulkElapsedMs = 0
  $bulkCreatedCount = 1
  if ($SearchCount -gt 1) {
    $bulkTimer = [System.Diagnostics.Stopwatch]::StartNew()
    # Keep the request count bounded for the 10k acceptance probe while
    # staying below the conservative per-call create limit used here.
    $batchSize = 100
    for ($offset = 1; $offset -lt $SearchCount; $offset += $batchSize) {
      $bulkCreates = @{}
      $end = [math]::Min($SearchCount, $offset + $batchSize)
      for ($index = $offset; $index -lt $end; $index++) {
        $bulkEmail = $emailCreate.Clone()
        $bulkEmail.subject = "Busca ação pt-BR $index"
        $bulkCreates["bulk$index"] = $bulkEmail
      }
      $bulkSet = @{
        methodCalls = @(, @(
            "Email/set",
            @{ accountId = $mailAccountId; create = $bulkCreates },
            "bulk$offset"
          ))
        using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
      } | ConvertTo-Json -Depth 16 -Compress
      $bulkResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "alice@probe.example.test:$UserPassword" $bulkSet -Tls
      $createdBatch = $bulkResponse.methodResponses[0][1].created
      $bulkCreatedCount += @($createdBatch.PSObject.Properties).Count
    }
    $bulkTimer.Stop()
    $bulkElapsedMs = $bulkTimer.ElapsedMilliseconds
  }
  $quotaError = "not_tested"
  $quotaOk = $true
  if ($SearchCount -eq 1) {
    $quotaEmail = $emailCreate.Clone()
    $quotaEmail.subject = "Quota second message"
    $quotaSet = @{
      methodCalls = @(, @(
          "Email/set",
          @{ accountId = $mailAccountId; create = @{ probe2 = $quotaEmail } },
          "q1"
        ))
      using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
    } | ConvertTo-Json -Depth 16 -Compress
    $quotaResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "alice@probe.example.test:$UserPassword" $quotaSet -Tls
    $quotaResult = $quotaResponse.methodResponses[0][1]
    $quotaError = if ($quotaResult.notCreated.probe2.type) { $quotaResult.notCreated.probe2.type } else { "" }
    $quotaOk = $quotaError -eq "overQuota"
  }
  $ftsQuery = @{
    methodCalls = @(, @(
        "Email/query",
        @{ accountId = $mailAccountId; filter = @{ text = "ação" }; limit = 10 },
        "m3"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
  } | ConvertTo-Json -Depth 12 -Compress
  $ftsOk = $false
  $ftsError = ""
  $ftsReady = $false
  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    $ftsResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "alice@probe.example.test:$UserPassword" $ftsQuery -Tls
    $ftsResult = $ftsResponse.methodResponses[0][1]
    if ($ftsResult.ids -and @($ftsResult.ids).Count -gt 0) { $ftsReady = $true; break }
    if ($ftsResult.type) { $ftsError = $ftsResult.type; break }
    Start-Sleep -Milliseconds 500
  }
  $ftsLatenciesMs = @()
  if ($ftsReady) {
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
      $ftsTimer = [System.Diagnostics.Stopwatch]::StartNew()
      $ftsResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "alice@probe.example.test:$UserPassword" $ftsQuery -Tls
      $ftsTimer.Stop()
      $ftsResult = $ftsResponse.methodResponses[0][1]
      if ($ftsResult.ids -and @($ftsResult.ids).Count -gt 0) {
        $ftsLatenciesMs += [double]$ftsTimer.Elapsed.TotalMilliseconds
        $ftsOk = $true
      } elseif ($ftsResult.type) {
        $ftsError = $ftsResult.type
        break
      }
    }
  }
  $ftsElapsedMs = if ($ftsLatenciesMs.Count -gt 0) {
    [math]::Round(($ftsLatenciesMs | Measure-Object -Average).Average, 2)
  } else { 0 }
  $ftsP95Ms = 0
  if ($ftsLatenciesMs.Count -gt 0) {
    $sortedFtsLatencies = @($ftsLatenciesMs | Sort-Object)
    $p95Index = [math]::Max(0, [math]::Ceiling($sortedFtsLatencies.Count * 0.95) - 1)
    $ftsP95Ms = [math]::Round([double]$sortedFtsLatencies[$p95Index], 2)
  }
  $ftsUnaccentOk = $false
  $ftsStemmingOk = $false
  $ftsVariantQueries = @(
    @{ term = "acao"; result = "unaccent" },
    @{ term = "mensagens"; result = "stemming" }
  )
  foreach ($variant in $ftsVariantQueries) {
    $variantQuery = @{
      methodCalls = @(, @(
          "Email/query",
          @{ accountId = $mailAccountId; filter = @{ text = $variant.term }; limit = 10 },
          "variant-$($variant.result)"
        ))
      using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
    } | ConvertTo-Json -Depth 12 -Compress
    $variantResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "alice@probe.example.test:$UserPassword" $variantQuery -Tls
    $variantResult = $variantResponse.methodResponses[0][1]
    $variantFound = $variantResult.ids -and @($variantResult.ids).Count -gt 0
    if ($variant.result -eq "unaccent") { $ftsUnaccentOk = $variantFound }
    if ($variant.result -eq "stemming") { $ftsStemmingOk = $variantFound }
  }
  $bobSession = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/session" "bob@probe.example.test:$UserPassword" "" -Tls -Get
  $bobAccountId = $bobSession.primaryAccounts.'urn:ietf:params:jmap:mail'
  $lmtpDeliveryOk = Invoke-LmtpDeliveryProbe $lmtpPort
  $lmtpMailboxQuery = @{
    methodCalls = @(, @(
        "Email/query",
        @{ accountId = $bobAccountId; filter = @{ subject = "DZ23 LMTP delivery probe" }; limit = 10 },
        "lmtp4"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
  } | ConvertTo-Json -Depth 12 -Compress
  $lmtpMailboxResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "bob@probe.example.test:$UserPassword" $lmtpMailboxQuery -Tls
  $lmtpMailboxResult = $lmtpMailboxResponse.methodResponses[0][1]
  $lmtpMailboxOk = $null -ne $lmtpMailboxResult.ids -and @($lmtpMailboxResult.ids).Count -eq 1
  $crossTenantGet = @{
    methodCalls = @(, @(
        "Mailbox/get",
        @{ accountId = $bobAccountId; ids = $null; properties = @("id", "name", "role") },
        "iso1"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
  } | ConvertTo-Json -Depth 12 -Compress
  $crossTenantResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "alice@probe.example.test:$UserPassword" $crossTenantGet -Tls
  $crossTenantResult = $crossTenantResponse.methodResponses[0][1]
  $crossTenantDenied = $crossTenantResult.type -in @("forbidden", "accountNotFound", "notFound")
  $bobQuery = @{
    methodCalls = @(, @(
        "Email/query",
        @{ accountId = $bobAccountId; filter = @{ text = "ação" }; limit = 10 },
        "iso2"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
  } | ConvertTo-Json -Depth 12 -Compress
  $bobQueryResponse = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/" "bob@probe.example.test:$UserPassword" $bobQuery -Tls
  $bobQueryResult = $bobQueryResponse.methodResponses[0][1]
  $bobCannotSeeAlice = $null -eq $bobQueryResult.ids -or @($bobQueryResult.ids).Count -eq 0
  $isolationOk = $crossTenantDenied -and $bobCannotSeeAlice
  $imapOk = Invoke-ImapProbe "alice@probe.example.test" $UserPassword 19994
  $sieveOk = Invoke-SieveProbe "alice@probe.example.test" $UserPassword 14191

  docker restart $runtimeContainer | Out-Null
  Wait-TcpPort $httpsPort
  $restartSession = $null
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
      $restartSession = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/session" "alice@probe.example.test:$UserPassword" "" -Tls -Get
      break
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  $restartOk = $null -ne $restartSession
  if (-not $restartOk) { throw "Stalwart runtime did not recover after restart" }

  docker stop $runtimeContainer | Out-Null
  docker volume create $restoreDataVolume | Out-Null
  docker volume create $restoreConfigVolume | Out-Null
  $copyDataContainer = "${safeResourcePrefix}-copy-data"
  $copyConfigContainer = "${safeResourcePrefix}-copy-config"
  Copy-DockerVolume -SourceVolume $dataVolume -DestinationVolume $restoreDataVolume -CopyContainer $copyDataContainer
  Copy-DockerVolume -SourceVolume $configVolume -DestinationVolume $restoreConfigVolume -CopyContainer $copyConfigContainer
  $restorePortArgs = @("-p", "${restoreHttpsPort}:443")
  if ($KeepResources) {
    $restorePortArgs += @("-p", "19994:993", "-p", "14191:4190", "-p", "12424:24")
  }
  docker run @platformArgs -d --name $restoreContainer `
    @restorePortArgs `
    --read-only `
    --tmpfs "/tmp" `
    -v "${restoreDataVolume}:/var/lib/stalwart" `
    -v "${restoreConfigVolume}:/etc/stalwart" `
    $Image | Out-Null
  $restoreReadOnly = docker inspect --format '{{.HostConfig.ReadonlyRootfs}}' $restoreContainer
  if ($restoreReadOnly -ne "true") { throw "Stalwart restore runtime is not read-only" }
  Wait-TcpPort $restoreHttpsPort
  $restoreSession = $null
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
      $restoreSession = Invoke-Jmap "https://127.0.0.1:$restoreHttpsPort/jmap/session" "alice@probe.example.test:$UserPassword" "" -Tls -Get
      break
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  $restoreOk = $false
  $restoreError = ""
  if ($restoreSession) {
    $restoreAccountId = $restoreSession.primaryAccounts.'urn:ietf:params:jmap:mail'
    $restoreQuery = @{
      methodCalls = @(, @(
          "Email/query",
          @{ accountId = $restoreAccountId; filter = @{ text = "ação" }; limit = 10 },
          "r1"
        ))
      using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
    } | ConvertTo-Json -Depth 12 -Compress
    $restoreResponse = Invoke-Jmap "https://127.0.0.1:$restoreHttpsPort/jmap/" "alice@probe.example.test:$UserPassword" $restoreQuery -Tls
    $restoreResult = $restoreResponse.methodResponses[0][1]
    $restoreOk = $null -ne $restoreResult.ids -and @($restoreResult.ids).Count -gt 0
    if ($restoreResult.type) { $restoreError = $restoreResult.type }
  } else {
    $restoreError = "session_timeout"
  }

  $sessionOk = $null -ne $session.state
  $domainOk = $null -ne $domainId
  $accountsOk = $null -ne $created.alice.id -and $null -ne $created.bob.id
  $userSessionOk = $null -ne $userSession.state
  $mailboxError = if ($mailboxResponse.methodResponses[0][1].type) { $mailboxResponse.methodResponses[0][1].type } else { "" }
  $sessionKeys = ($session.psobject.Properties.Name -join ",")
  $domainMethod = $domainResponse.methodResponses[0][0]
  $accountMethod = $accountResponse.methodResponses[0][0]
  $domainKeys = ($domainResponse.methodResponses[0][1].psobject.Properties.Name -join ",")
  $accountKeys = ($accountResponse.methodResponses[0][1].psobject.Properties.Name -join ",")
  $domainError = if ($domainResponse.methodResponses[0][1].notCreated) { ($domainResponse.methodResponses[0][1].notCreated.PSObject.Properties | ForEach-Object { $_.Value.type } | Sort-Object -Unique) -join "," } else { "" }
  $accountError = if ($accountResponse.methodResponses[0][1].notCreated) { ($accountResponse.methodResponses[0][1].notCreated.PSObject.Properties | ForEach-Object { $_.Value.type } | Sort-Object -Unique) -join "," } else { "" }
  $crossTenantError = if ($crossTenantResult.type) { $crossTenantResult.type } else { "" }
  Write-Output "search_count=$SearchCount bulk_created=$bulkCreatedCount bulk_elapsed_ms=$bulkElapsedMs fts_elapsed_ms=$ftsElapsedMs fts_p95_ms=$ftsP95Ms fts_samples=$($ftsLatenciesMs.Count) fts_unaccent=$ftsUnaccentOk fts_stemming=$ftsStemmingOk session_https=$sessionOk tls12=$tls12Ok tls13=$tls13Ok user_session_https=$userSessionOk domain_created=$domainOk accounts_created=$accountsOk mailbox_read=$mailboxOk email_created=$emailOk quota_enforced=$quotaOk fts_ptbr=$ftsOk isolation_cross_account=$isolationOk lmtp_listener_created=$lmtpListenerCreated lmtp_auth_configured=$lmtpAuthConfigured lmtp_data_configured=$lmtpDataConfigured lmtp_greeting=$lmtpGreetingOk lmtp_delivery=$lmtpDeliveryOk lmtp_mailbox=$lmtpMailboxOk runtime_read_only=$runtimeReadOnly restart_recovered=$restartOk restore_read_only=$restoreReadOnly restore_user_session_and_fts=$restoreOk imap_tls_login_select=$imapOk managesieve_tls_auth_list=$sieveOk session_keys=$sessionKeys domain_method=$domainMethod domain_result=$domainKeys domain_error=$domainError account_method=$accountMethod account_result=$accountKeys account_error=$accountError mailbox_error=$mailboxError email_error=$emailError quota_error=$quotaError fts_error=$ftsError cross_account_error=$crossTenantError restore_error=$restoreError"
  if (-not ($sessionOk -and $tls12Ok -and $tls13Ok -and $userSessionOk -and $domainOk -and $accountsOk -and $mailboxOk -and $emailOk -and $quotaOk -and $ftsOk -and $isolationOk -and $lmtpGreetingOk -and $lmtpDeliveryOk -and $lmtpMailboxOk -and $runtimeReadOnly -and $restartOk -and $restoreReadOnly -and $restoreOk -and $imapOk -and $sieveOk)) {
    throw "Stalwart provisioning acceptance failed"
  }
} finally {
  if (-not $KeepResources) {
    Remove-ProbeResources
  } else {
    Write-Output "resources_kept=restore:$restoreContainer https_port:$restoreHttpsPort volumes:$restoreDataVolume,$restoreConfigVolume"
  }
}
