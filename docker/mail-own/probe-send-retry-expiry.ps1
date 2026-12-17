[CmdletBinding()]
param(
  [string]$MailProject = "dz23-send-retry-expiry",
  [int]$SmtpPort = 11236
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$mailCompose = Join-Path $PSScriptRoot "compose.yml"
$controlledMxCompose = Join-Path $PSScriptRoot "compose.controlled-mx.yml"

function Invoke-ComposeDown {
  $previousPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = "Continue"
    docker compose -p $MailProject -f $mailCompose -f $controlledMxCompose down -v --remove-orphans --timeout 30 2>&1 | Out-Null
  } finally {
    $ErrorActionPreference = $previousPreference
  }
}

function Assert-NoProjectContainers {
  $leftovers = @(docker ps -a --filter "label=com.docker.compose.project=$MailProject" --format "{{.Names}}")
  if ($leftovers.Count -gt 0) { throw "Containers remain for ${MailProject}: $($leftovers -join ', ')" }
}

function Send-SmtpMessage {
  $container = (docker compose -p $MailProject -f $mailCompose -f $controlledMxCompose ps -q postfix).Trim()
  if ([string]::IsNullOrWhiteSpace($container)) { throw "Postfix container ID was not discovered" }
  $script = @'
set -eu
{
  printf 'EHLO retry-probe.fixture\r\n'
  printf 'MAIL FROM:<probe@retry-probe.fixture>\r\n'
  printf 'RCPT TO:<deferred@example.test>\r\n'
  printf 'DATA\r\n'
  printf 'Message-ID: <send005-expiry@retry-probe.fixture>\r\n'
  printf 'From: probe@retry-probe.fixture\r\n'
  printf 'To: deferred@example.test\r\n'
  printf 'Subject: SEND-005 retry expiry probe\r\n'
  printf '\r\n'
  printf 'controlled transient delivery probe\r\n'
  printf '.\r\n'
  printf 'QUIT\r\n'
} | nc -w 10 127.0.0.1 25
'@
  $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($script))
  docker exec $container sh -c "echo $encoded | base64 -d | sh"
  if ($LASTEXITCODE -ne 0) { throw "SMTP submission to the disposable Postfix failed" }
}

function Get-PostfixLog {
  param([string]$Container)
  $log = docker exec $Container sh -c "cat /var/log/dz23-postfix/mail.log 2>/dev/null || true"
  if ($LASTEXITCODE -ne 0) { throw "Postfix log could not be read" }
  return ($log -join "`n")
}

try {
  Push-Location $repoRoot
  Invoke-ComposeDown
  $env:POSTFIX_SMTP_PORT = "$SmtpPort"
  $env:POSTFIX_QUEUE_RUN_DELAY = "1s"
  $env:POSTFIX_MINIMAL_BACKOFF_TIME = "1s"
  $env:POSTFIX_MAXIMAL_BACKOFF_TIME = "2s"
  $env:POSTFIX_MAXIMAL_QUEUE_LIFETIME = "8s"
  $env:POSTFIX_BOUNCE_QUEUE_LIFETIME = "8s"

  docker compose -p $MailProject -f $mailCompose -f $controlledMxCompose up -d --build --wait postfix controlled-mx
  if ($LASTEXITCODE -ne 0) { throw "Retry expiry compose failed" }
  $postfixContainer = (docker compose -p $MailProject -f $mailCompose -f $controlledMxCompose ps -q postfix).Trim()
  if ([string]::IsNullOrWhiteSpace($postfixContainer)) { throw "Postfix container ID was not discovered" }

  $policy = [ordered]@{}
  foreach ($parameter in @("queue_run_delay", "minimal_backoff_time", "maximal_backoff_time", "maximal_queue_lifetime", "bounce_queue_lifetime")) {
    $value = (docker exec $postfixContainer postconf -h $parameter).Trim()
    if ([string]::IsNullOrWhiteSpace($value)) { throw "Empty effective Postfix parameter: $parameter" }
    $policy[$parameter] = $value
  }
  if ($policy.queue_run_delay -ne "1s" -or $policy.minimal_backoff_time -ne "1s" -or $policy.maximal_backoff_time -ne "2s" -or $policy.maximal_queue_lifetime -ne "8s" -or $policy.bounce_queue_lifetime -ne "8s") {
    throw ("Unexpected accelerated policy: " + ($policy | ConvertTo-Json -Compress))
  }

  Send-SmtpMessage
  Start-Sleep -Seconds 2
  $afterSubmit = Get-PostfixLog $postfixContainer
  if ($afterSubmit -notmatch "status=deferred") { throw "No deferred delivery was observed after the controlled 4xx response" }
  $queueAfterDefer = docker exec $postfixContainer postqueue -p
  $queueAfterDeferText = $queueAfterDefer -join "`n"
  if ($queueAfterDeferText -match "Mail queue is empty" -or $queueAfterDeferText -notmatch "Request") {
    throw "Unexpected queue output after defer: $queueAfterDefer"
  }

  $deadline = (Get-Date).AddSeconds(30)
  $finalLog = $afterSubmit
  do {
    Start-Sleep -Seconds 1
    $finalLog = Get-PostfixLog $postfixContainer
  } while ($finalLog -notmatch "status=expired" -and (Get-Date) -lt $deadline)
  if ($finalLog -notmatch "status=expired") { throw "Deferred message did not expire within the accelerated queue lifetime" }

  $attempts = ([regex]::Matches($finalLog, "status=deferred")).Count
  $evidence = [ordered]@{
    status = "PASS"
    productionPolicy = "queue_run_delay=300s; minimal_backoff_time=30m; maximal_backoff_time=4h; maximal_queue_lifetime=5d; bounce_queue_lifetime=5d"
    acceleratedPolicy = $policy
    transientResponse = "controlled MX returned 450 4.2.0"
    observedDeferredEvents = $attempts
    observedExpiration = $true
    externalRelay = $false
  }
  Write-Output ("EVIDENCE_SEND005_RETRY_EXPIRY: " + ($evidence | ConvertTo-Json -Compress -Depth 5))
} finally {
  Pop-Location -ErrorAction SilentlyContinue
  Remove-Item Env:POSTFIX_SMTP_PORT,Env:POSTFIX_QUEUE_RUN_DELAY,Env:POSTFIX_MINIMAL_BACKOFF_TIME,Env:POSTFIX_MAXIMAL_BACKOFF_TIME,Env:POSTFIX_MAXIMAL_QUEUE_LIFETIME,Env:POSTFIX_BOUNCE_QUEUE_LIFETIME -ErrorAction SilentlyContinue
  Invoke-ComposeDown
  Assert-NoProjectContainers
}
