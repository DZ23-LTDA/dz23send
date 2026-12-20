[CmdletBinding()]
param(
  [string]$BootstrapPassword = $env:DZ23_STALWART_BOOTSTRAP_PASSWORD,
  [string]$UserPassword = $env:DZ23_STALWART_USER_PASSWORD,
  [string]$ProjectName = "dz23-postfix-lmtp-stalwart-e2e",
  [int]$SmtpPort = 11097,
  [switch]$NoBuild
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$composeBase = Join-Path $PSScriptRoot "compose.yml"
$composeOverlay = Join-Path $PSScriptRoot "compose.lmtp-e2e.yml"
$composeFiles = @("-f", $composeBase, "-f", $composeOverlay)
$restoreContainer = "dz23-stalwart-probe-restore"
$mailNetwork = "${ProjectName}_mail"
$subject = "DZ23 Postfix LMTP E2E $([Guid]::NewGuid().ToString('N'))"

if ([string]::IsNullOrWhiteSpace($BootstrapPassword) -or [string]::IsNullOrWhiteSpace($UserPassword)) {
  throw "Set DZ23_STALWART_BOOTSTRAP_PASSWORD and DZ23_STALWART_USER_PASSWORD in the process environment."
}

function Invoke-Compose {
  param([string[]]$Arguments)
  & docker compose -p $ProjectName @composeFiles @Arguments
  if ($LASTEXITCODE -ne 0) { throw "docker compose failed: $($Arguments -join ' ')" }
}

function Remove-Resources {
  $previous = $ErrorActionPreference
  $ErrorActionPreference = "SilentlyContinue"
  try {
    & docker compose -p $ProjectName @composeFiles down -v --remove-orphans --timeout 30 2>$null | Out-Null
    & docker rm -f dz23-stalwart-probe-bootstrap dz23-stalwart-probe-runtime $restoreContainer 2>$null | Out-Null
    & docker volume rm -f dz23-stalwart-probe-data dz23-stalwart-probe-config dz23-stalwart-probe-restore-data dz23-stalwart-probe-restore-config 2>$null | Out-Null
  } finally {
    $ErrorActionPreference = $previous
  }
}

function Read-SmtpResponse {
  param([System.IO.StreamReader]$Reader)
  $lines = [System.Collections.Generic.List[string]]::new()
  while ($true) {
    $line = $Reader.ReadLine()
    if ($null -eq $line) { throw "SMTP peer closed before response" }
    $lines.Add($line)
    if ($line.Length -ge 4 -and $line[3] -eq ' ') { return ($lines -join "`n") }
  }
}

function Send-SmtpMessage {
  param([int]$Port, [string]$MailSubject)
  $tcp = [System.Net.Sockets.TcpClient]::new("127.0.0.1", $Port)
  try {
    $stream = $tcp.GetStream()
    $stream.ReadTimeout = 30000
    $stream.WriteTimeout = 10000
    $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
    $writer = [System.IO.StreamWriter]::new($stream, [System.Text.Encoding]::ASCII, 4096, $true)
    $writer.NewLine = "`r`n"
    $writer.AutoFlush = $true
    $greeting = Read-SmtpResponse $reader
    if ($greeting -notmatch '^220') { throw "SMTP greeting rejected: $greeting" }
    $commands = @(
      "EHLO probe.example.test",
      "MAIL FROM:<sender@external.test>",
      "RCPT TO:<alice@probe.example.test>",
      "DATA"
    )
    foreach ($command in $commands) {
      $writer.WriteLine($command)
      $response = Read-SmtpResponse $reader
      if (($command -eq "DATA" -and $response -notmatch '^354') -or ($command -ne "DATA" -and $response -notmatch '^250')) {
        throw "SMTP command '$command' rejected: $response"
      }
    }
    $writer.Write("From: sender@external.test`r`nTo: alice@probe.example.test`r`nSubject: $MailSubject`r`nMessage-ID: <$([Guid]::NewGuid())@external.test>`r`nDate: Mon, 01 Jan 2024 00:00:00 +0000`r`nMIME-Version: 1.0`r`nContent-Type: text/plain; charset=utf-8`r`n`r`nPostfix to Stalwart LMTP integration probe.`r`n.`r`n")
    $dataResponse = Read-SmtpResponse $reader
    if ($dataResponse -notmatch '^250') { throw "SMTP DATA rejected: $dataResponse" }
    $writer.WriteLine("QUIT")
    $quitResponse = Read-SmtpResponse $reader
    if ($quitResponse -notmatch '^221') { throw "SMTP QUIT rejected: $quitResponse" }
    return $dataResponse
  } finally {
    if ($tcp) { $tcp.Dispose() }
  }
}

try {
  Remove-Resources
  Push-Location $repoRoot
  $env:DZ23_STALWART_BOOTSTRAP_PASSWORD = $BootstrapPassword
  $env:DZ23_STALWART_USER_PASSWORD = $UserPassword
  $env:POSTFIX_SMTP_PORT = "$SmtpPort"
  $env:POSTFIX_SUBMISSION_PORT = "$(($SmtpPort + 1000))"

  $buildArgs = if ($NoBuild) { @() } else { @("--build") }
  Invoke-Compose (@("up", "-d") + $buildArgs + @("--wait", "inbound", "rspamd"))
  . (Join-Path $PSScriptRoot "probe-stalwart-provision.ps1") -SearchCount 1 -KeepResources | Out-Null
  if ([string]::IsNullOrWhiteSpace($adminCredential)) { throw "Stalwart admin credential was not retained" }

  & docker network connect --alias stalwart $mailNetwork $restoreContainer
  if ($LASTEXITCODE -ne 0) { throw "Could not connect Stalwart restore to $mailNetwork" }
  $networkFormat = "{{(index .NetworkSettings.Networks `"$mailNetwork`").IPAddress}}"
  $stalwartHost = (docker inspect $restoreContainer --format $networkFormat).Trim()
  if ([string]::IsNullOrWhiteSpace($stalwartHost)) { throw "Stalwart project-network IP was not discovered" }
  $env:POSTFIX_MAILBOX_TRANSPORT_HOST = $stalwartHost
  Invoke-Compose (@("up", "-d") + $buildArgs + @("--wait", "postfix"))

  $postfixId = (docker compose -p $ProjectName @composeFiles ps -q postfix).Trim()
  if ([string]::IsNullOrWhiteSpace($postfixId)) { throw "Postfix container was not discovered" }
  $transportMap = @(docker exec $postfixId sh -c "cat /run/postfix/transport")
  $transportText = $transportMap -join "`n"
  Write-Output "transport_map=$($transportMap -join ' | ')"
  if ($transportText -notmatch [regex]::Escape("alice@probe.example.test lmtp:[$stalwartHost]:24")) {
    throw "Effective Postfix transport map does not contain the exact LMTP mailbox route: $($transportMap -join ' | ')"
  }
  $lmtpConnectivity = docker exec $postfixId sh -c "nc -zvw 5 stalwart 24 2>&1"
  if ($LASTEXITCODE -ne 0) { throw "Postfix cannot connect to Stalwart LMTP: $($lmtpConnectivity -join ' | ')" }
  $milterConfig = docker exec $postfixId postconf -c /run/postfix smtpd_milters
  if ($milterConfig -notmatch "rspamd:11332") { throw "Postfix Rspamd milter is not enabled" }

  $userSession = Invoke-Jmap "https://127.0.0.1:$restoreHttpsPort/jmap/session" "alice@probe.example.test:$UserPassword" "" -Tls -Get
  $accountId = $userSession.primaryAccounts.'urn:ietf:params:jmap:mail'
  $clearQuery = @{
    methodCalls = @(, @(
        "Email/query",
        @{ accountId = $accountId; limit = 100 },
        "postfix-lmtp-e2e-clear-query"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
  } | ConvertTo-Json -Depth 12 -Compress
  $clearResponse = Invoke-Jmap "https://127.0.0.1:$restoreHttpsPort/jmap/" "alice@probe.example.test:$UserPassword" $clearQuery -Tls
  $clearResult = $clearResponse.methodResponses[0][1]
  $clearIds = if ($null -ne $clearResult.ids) { @($clearResult.ids) } else { @() }
  if ($clearIds.Count -gt 0) {
    $destroyList = [System.Collections.Generic.List[string]]::new()
    foreach ($id in $clearIds) { [void]$destroyList.Add([string]$id) }
    $destroyBody = @{
      methodCalls = @(, @(
          "Email/set",
          @{ accountId = $accountId; destroy = $destroyList },
          "postfix-lmtp-e2e-clear-destroy"
        ))
      using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
    } | ConvertTo-Json -Depth 12 -Compress
    $destroyResponse = Invoke-Jmap "https://127.0.0.1:$restoreHttpsPort/jmap/" "alice@probe.example.test:$UserPassword" $destroyBody -Tls
    if ($destroyResponse.methodResponses[0][1].type) { throw "Could not clear Alice mailbox fixture: $($destroyResponse.methodResponses[0][1].type)" }
  }

  $smtpResult = Send-SmtpMessage -Port $SmtpPort -MailSubject $subject
  docker exec $postfixId postqueue -f | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Postfix queue flush failed after SMTP acceptance" }
  $query = @{
    methodCalls = @(, @(
        "Email/query",
        @{ accountId = $accountId; filter = @{ subject = $subject }; limit = 10 },
        "postfix-lmtp-e2e"
      ))
    using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
  } | ConvertTo-Json -Depth 12 -Compress
  $found = $null
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    $response = Invoke-Jmap "https://127.0.0.1:$restoreHttpsPort/jmap/" "alice@probe.example.test:$UserPassword" $query -Tls
    $result = $response.methodResponses[0][1]
    if ($null -ne $result.ids -and @($result.ids).Count -eq 1) { $found = @($result.ids)[0]; break }
    Start-Sleep -Seconds 1
  }
  if ([string]::IsNullOrWhiteSpace($found)) {
    $queueState = docker exec $postfixId postqueue -p 2>&1
    $postfixLogs = docker logs --tail 80 $postfixId 2>&1
    $stalwartLogs = docker logs --tail 80 $restoreContainer 2>&1
    $restorePorts = docker port $restoreContainer 2>&1
    $allQuery = @{
      methodCalls = @(, @(
          "Email/query",
          @{ accountId = $accountId; limit = 10 },
          "postfix-lmtp-e2e-diagnostic"
        ))
      using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
    } | ConvertTo-Json -Depth 12 -Compress
    $allResponse = Invoke-Jmap "https://127.0.0.1:$restoreHttpsPort/jmap/" "alice@probe.example.test:$UserPassword" $allQuery -Tls
    $allResult = $allResponse.methodResponses[0][1]
    $allIds = if ($null -ne $allResult.ids) { @($allResult.ids) } else { @() }
    $allSubjects = ""
    if ($allIds.Count -gt 0) {
      $idsList = [System.Collections.Generic.List[string]]::new()
      foreach ($id in $allIds) { [void]$idsList.Add([string]$id) }
      $getQuery = @{
        methodCalls = @(, @(
            "Email/get",
            @{ accountId = $accountId; ids = $idsList; properties = @("subject", "mailboxIds", "receivedAt") },
            "postfix-lmtp-e2e-diagnostic-get"
          ))
        using = @("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail")
      } | ConvertTo-Json -Depth 12 -Compress
      $getResponse = Invoke-Jmap "https://127.0.0.1:$restoreHttpsPort/jmap/" "alice@probe.example.test:$UserPassword" $getQuery -Tls
      $allSubjects = ($getResponse.methodResponses[0][1].list | ForEach-Object { $_.id + ":" + $_.subject + ":" + ($_.mailboxIds.PSObject.Properties.Name -join ",") }) -join " | "
      Write-Output "diagnostic_jmap_get=$($getResponse | ConvertTo-Json -Depth 10 -Compress)"
    }
    Write-Output "diagnostic_lmtp_connectivity=$($lmtpConnectivity -join ' | ')"
    Write-Output "diagnostic_restore_ports=$($restorePorts -join ' | ')"
    Write-Output "diagnostic_postqueue=$($queueState -join ' | ')"
    Write-Output "diagnostic_postfix_logs=$($postfixLogs -join ' | ')"
    Write-Output "diagnostic_stalwart_logs=$($stalwartLogs -join ' | ')"
    Write-Output "diagnostic_jmap_ids=$($allIds -join ',')"
    Write-Output "diagnostic_jmap_messages=$allSubjects"
    throw "JMAP did not find exactly one delivered message"
  }
  Write-Output "EVIDENCE: SMTP accepted by Postfix; Rspamd milter configured; exact mailbox route=$($transportMap -join ' | '); JMAP found exactly one subject=$subject messageId=$found; smtp_data=$smtpResult"
} finally {
  Pop-Location -ErrorAction SilentlyContinue
  Remove-Resources
  Write-Output "cleanup_containers=$(@(docker ps -aq --filter "label=com.docker.compose.project=$ProjectName").Count)"
}
