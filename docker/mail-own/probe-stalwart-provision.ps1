[CmdletBinding()]
param(
  [string]$Image = "stalwartlabs/stalwart:v1.2.4",
  [string]$BootstrapPassword = $env:DZ23_STALWART_BOOTSTRAP_PASSWORD
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($BootstrapPassword)) {
  throw "Set DZ23_STALWART_BOOTSTRAP_PASSWORD in the process environment."
}

$bootstrapContainer = "dz23-stalwart-probe-bootstrap"
$runtimeContainer = "dz23-stalwart-probe-runtime"
$dataVolume = "dz23-stalwart-probe-data"
$configVolume = "dz23-stalwart-probe-config"
$bootstrapPort = 18082
$httpsPort = 18444

function Invoke-Jmap {
  param(
    [string]$Url,
    [string]$Credential,
    [string]$Body,
    [switch]$Tls,
    [switch]$Get
  )

  $curlArgs = @("-sS", "-u", $Credential)
  if (-not $Get) { $curlArgs += @("-H", "Content-Type: application/json", "-d", $Body) }
  if ($Tls) { $curlArgs = @("-k") + $curlArgs }
  $response = & curl.exe @curlArgs $Url
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($response)) {
    throw "JMAP request failed: $Url"
  }
  return ($response | ConvertFrom-Json)
}

function Wait-TcpPort {
  param([int]$Port)
  for ($attempt = 0; $attempt -lt 45; $attempt++) {
    if ((Test-NetConnection 127.0.0.1 -Port $Port -WarningAction SilentlyContinue).TcpTestSucceeded) {
      return
    }
    Start-Sleep -Seconds 1
  }
  throw "Timed out waiting for TCP port $Port"
}

function Remove-ProbeResources {
  docker rm -f $bootstrapContainer $runtimeContainer 2>$null | Out-Null
  docker volume rm $dataVolume $configVolume 2>$null | Out-Null
}

try {
  Remove-ProbeResources
  docker volume create $dataVolume | Out-Null
  docker volume create $configVolume | Out-Null

  $bootstrapCredential = "admin:$BootstrapPassword"
  docker run -d --name $bootstrapContainer `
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
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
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
  docker run -d --name $runtimeContainer `
    -p "${httpsPort}:443" `
    -p "19994:993" `
    -p "14191:4190" `
    -v "${dataVolume}:/var/lib/stalwart" `
    -v "${configVolume}:/etc/stalwart" `
    $Image | Out-Null

  Wait-TcpPort $httpsPort
  $session = $null
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
      $session = Invoke-Jmap "https://127.0.0.1:$httpsPort/jmap/session" $adminCredential "" -Tls -Get
      break
    } catch {
      Start-Sleep -Seconds 1
    }
  }
  if ($null -eq $session) { throw "Timed out waiting for Stalwart runtime JMAP session" }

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

  $accountTemplate = @{
    "@type" = "User"
    aliases = @{}
    credentials = @{}
    domainId = $domainId
    encryptionAtRest = @{ "@type" = "Disabled" }
    memberGroupIds = @{}
    permissions = @{ "@type" = "Inherit" }
    quotas = @{}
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

  $sessionOk = $null -ne $session.state
  $domainOk = $null -ne $domainId
  $accountsOk = $null -ne $created.alice.id -and $null -ne $created.bob.id
  $sessionKeys = ($session.psobject.Properties.Name -join ",")
  $domainMethod = $domainResponse.methodResponses[0][0]
  $accountMethod = $accountResponse.methodResponses[0][0]
  $domainKeys = ($domainResponse.methodResponses[0][1].psobject.Properties.Name -join ",")
  $accountKeys = ($accountResponse.methodResponses[0][1].psobject.Properties.Name -join ",")
  $domainError = if ($domainResponse.methodResponses[0][1].notCreated) { ($domainResponse.methodResponses[0][1].notCreated.PSObject.Properties | ForEach-Object { $_.Value.type } | Sort-Object -Unique) -join "," } else { "" }
  $accountError = if ($accountResponse.methodResponses[0][1].notCreated) { ($accountResponse.methodResponses[0][1].notCreated.PSObject.Properties | ForEach-Object { $_.Value.type } | Sort-Object -Unique) -join "," } else { "" }
  Write-Output "session_https=$sessionOk domain_created=$domainOk accounts_created=$accountsOk session_keys=$sessionKeys domain_method=$domainMethod domain_result=$domainKeys domain_error=$domainError account_method=$accountMethod account_result=$accountKeys account_error=$accountError"
  if (-not ($sessionOk -and $domainOk -and $accountsOk)) {
    throw "Stalwart provisioning acceptance failed"
  }
} finally {
  Remove-ProbeResources
}
