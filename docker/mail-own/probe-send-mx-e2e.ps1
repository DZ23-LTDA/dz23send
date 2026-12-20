[CmdletBinding()]
param(
  [string]$TestProject = "dz23-send-mx-test",
  [string]$MailProject = "dz23-send-mx-mail",
  [int]$PostgresPort = 15439,
  [int]$RedisPort = 6390,
  [int]$SmtpPort = 11225,
  [int]$SubmissionPort = 11599
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$testingCompose = Join-Path $repoRoot "docker\testing\compose.yml"
$mailCompose = Join-Path $PSScriptRoot "compose.yml"
$controlledMxCompose = Join-Path $PSScriptRoot "compose.controlled-mx.yml"
$controlledMxOutput = "/var/lib/dz23-controlled-mx/messages.jsonl"

function Invoke-ComposeDown {
  param([string]$Project)
  $previousPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = "Continue"
    docker compose -p $Project -f $mailCompose -f $controlledMxCompose down -v --remove-orphans --timeout 30 2>&1 | Out-Null
    docker compose -p $Project -f $testingCompose down -v --remove-orphans --timeout 30 2>&1 | Out-Null
  } finally {
    $ErrorActionPreference = $previousPreference
  }
}

function Assert-NoProjectContainers {
  param([string]$Project)
  $leftovers = @(docker ps -a --filter "label=com.docker.compose.project=$Project" --format "{{.Names}}")
  if ($leftovers.Count -gt 0) {
    throw "Containers remain for project ${Project}: $($leftovers -join ', ')"
  }
}

function Read-ControlledMxMessages {
  $raw = docker compose -p $MailProject -f $mailCompose -f $controlledMxCompose exec -T controlled-mx cat $controlledMxOutput
  if ($LASTEXITCODE -ne 0) { throw "controlled MX output could not be read" }
  @($raw -split "\r?\n" | Where-Object { $_.Trim() } | ForEach-Object { $_ | ConvertFrom-Json })
}

function Wait-TcpPort {
  param([int]$Port, [string]$Name)
  $deadline = (Get-Date).AddSeconds(30)
  do {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
      $connect = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
      if ($connect.AsyncWaitHandle.WaitOne(1000) -and $client.Connected) { return }
    } finally {
      $client.Dispose()
    }
    Start-Sleep -Milliseconds 250
  } while ((Get-Date) -lt $deadline)
  throw "Timed out waiting for ${Name} on TCP ${Port}"
}

$env:POSTGRES_HOST_PORT = "$PostgresPort"
$env:REDIS_HOST_PORT = "$RedisPort"
$env:POSTFIX_SMTP_PORT = "$SmtpPort"
$env:POSTFIX_SUBMISSION_PORT = "$SubmissionPort"

try {
  Push-Location $repoRoot
  Invoke-ComposeDown $MailProject
  Invoke-ComposeDown $TestProject

  docker compose -p $TestProject -f $testingCompose up -d --wait
  if ($LASTEXITCODE -ne 0) { throw "Test dependency compose failed" }
  Wait-TcpPort $PostgresPort "Postgres"
  Wait-TcpPort $RedisPort "Valkey"

  docker compose -p $MailProject -f $mailCompose -f $controlledMxCompose up -d --build --wait inbound rspamd postfix controlled-mx
  if ($LASTEXITCODE -ne 0) { throw "DZ23 MTA and controlled MX compose failed" }

  $postfixContainer = (docker compose -p $MailProject -f $mailCompose -f $controlledMxCompose ps -q postfix).Trim()
  if ([string]::IsNullOrWhiteSpace($postfixContainer)) { throw "Postfix container ID was not discovered" }

  $retryPolicy = @{}
  foreach ($parameter in @(
      "queue_run_delay",
      "minimal_backoff_time",
      "maximal_backoff_time",
      "maximal_queue_lifetime",
      "bounce_queue_lifetime"
    )) {
    # The entrypoint writes the fixture configuration to /run/postfix.  Query
    # that same configuration explicitly; the image's /etc/postfix contains
    # Debian defaults and would make this probe validate the wrong policy.
    $value = (docker exec $postfixContainer postconf -c /run/postfix -h $parameter).Trim()
    if ([string]::IsNullOrWhiteSpace($value)) { throw "Postfix retry policy parameter is empty: $parameter" }
    $retryPolicy[$parameter] = $value
  }
  if ($retryPolicy["queue_run_delay"] -ne "300s" -or
      $retryPolicy["minimal_backoff_time"] -ne "30m" -or
      $retryPolicy["maximal_backoff_time"] -ne "4h" -or
      $retryPolicy["maximal_queue_lifetime"] -ne "5d" -or
      $retryPolicy["bounce_queue_lifetime"] -ne "5d") {
    throw ("Unexpected Postfix retry policy: " + ($retryPolicy | ConvertTo-Json -Compress))
  }
  Write-Output ("EVIDENCE_SEND005_POLICY: " + ($retryPolicy | ConvertTo-Json -Compress))

  $env:DATABASE_URL = "postgresql://usesend:password@127.0.0.1:${PostgresPort}/usesend_test"
  $env:REDIS_URL = "redis://127.0.0.1:${RedisPort}/15"
  $env:RUN_INTEGRATION = "true"
  $env:RUN_REAL_MTA = "true"
  $env:RUN_REAL_MTA_EXTERNAL_WORKER = "true"
  $env:DZ23_POSTFIX_CONTAINER = $postfixContainer
  $env:DZ23_POSTFIX_SMTP_PORT = "$SmtpPort"
  $env:SMTP_HOST = "127.0.0.1"
  $env:SMTP_PORT = "$SmtpPort"
  $env:SMTP_SECURE = "false"
  $env:SMTP_IGNORE_TLS = "true"
  $env:DZ23_MAIL_TRANSPORT = "smtp"

  pnpm --filter web test:integration:prepare
  if ($LASTEXITCODE -ne 0) { throw "Integration migration prepare failed" }

  pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox-real-postfix.integration.test.ts -t "reconciles accepted, deferred, and bounced real recipients" --reporter=verbose
  if ($LASTEXITCODE -ne 0) { throw "SEND-004 outbox worker test failed" }

  $messages = @(Read-ControlledMxMessages)
  if ($messages.Count -lt 1) { throw "controlled MX did not capture an accepted transaction" }
  $captured = $messages[-1]
  $recipients = @($captured.envelope.rcptTo)
  if ($captured.result -ne "accepted") { throw "controlled MX result was not accepted" }
  if ($captured.envelope.mailFrom -notmatch "@") { throw "controlled MX did not capture an envelope sender" }
  if (-not ($recipients -contains "accepted@example.test") -or $recipients.Count -ne 1) {
    throw "controlled MX did not capture only the accepted submitted recipient"
  }

  $evidence = [ordered]@{
    status = "PASS"
    flow = "outbox -> worker -> DZ23 Postfix MTA -> controlled MX TCP25"
    envelope = $captured.envelope
    message = [ordered]@{
      bytes = $captured.message.bytes
      sha256 = $captured.message.sha256
      messageId = $captured.message.messageId
    }
    capturedTransactions = $messages.Count
    expectedRejectedAtRcpt = @{
      deferred = "deferred@example.test"
      bounced = "bounced@example.test"
    }
    controlledMx = "no external relay; Docker mta-egress only"
  }
  Write-Output ("EVIDENCE: " + ($evidence | ConvertTo-Json -Compress -Depth 6))
} finally {
  Pop-Location -ErrorAction SilentlyContinue
  Invoke-ComposeDown $MailProject
  Invoke-ComposeDown $TestProject
  Assert-NoProjectContainers $MailProject
  Assert-NoProjectContainers $TestProject
}
