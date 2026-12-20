[CmdletBinding()]
param(
  [string]$TestProject = "dz23-c05-test",
  [string]$MailProject = "dz23-c05-mail",
  [int]$PostgresPort = 54329,
  [int]$RedisPort = 6380,
  [int]$SmtpPort = 11026,
  [int]$SubmissionPort = 11588,
  [string]$OnlyTest = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$testingCompose = Join-Path $repoRoot "docker\testing\compose.yml"
$mailCompose = Join-Path $PSScriptRoot "compose.yml"
$controlledMxCompose = Join-Path $PSScriptRoot "compose.controlled-mx.yml"
$mailComposeFiles = @($mailCompose)
$useControlledMx = $OnlyTest -eq "reconciles accepted, deferred, and bounced real recipients"
if ($useControlledMx) { $mailComposeFiles += $controlledMxCompose }
$postfixContainer = $null

function Invoke-ComposeDown {
  param([string]$Project, [string]$ComposeFile)
  $previousPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = "Continue"
    docker compose -p $Project -f $ComposeFile down -v --remove-orphans 2>&1 | Out-Null
  } finally {
    $ErrorActionPreference = $previousPreference
  }
}

function Invoke-MailComposeDown {
  param([string]$Project, [string[]]$ComposeFiles)
  $previousPreference = $ErrorActionPreference
  try {
    $ErrorActionPreference = "Continue"
    $composeArgs = @("-p", $Project)
    foreach ($file in $ComposeFiles) { $composeArgs += @("-f", $file) }
    $composeArgs += @("down", "-v", "--remove-orphans")
    docker compose @composeArgs 2>&1 | Out-Null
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

try {
  Push-Location $repoRoot

  $env:POSTGRES_HOST_PORT = "$PostgresPort"
  $env:REDIS_HOST_PORT = "$RedisPort"
  $env:POSTFIX_SMTP_PORT = "$SmtpPort"
  $env:POSTFIX_SUBMISSION_PORT = "$SubmissionPort"

  Invoke-ComposeDown $TestProject $testingCompose
  Invoke-MailComposeDown $MailProject $mailComposeFiles

  docker compose -p $TestProject -f $testingCompose up -d --wait
  if ($LASTEXITCODE -ne 0) { throw "Test dependency compose failed" }

  $mailComposeArgs = @("-p", $MailProject)
  foreach ($file in $mailComposeFiles) { $mailComposeArgs += @("-f", $file) }
  $mailComposeArgs += @("up", "-d", "--build", "--wait", "inbound", "rspamd", "postfix")
  if ($useControlledMx) { $mailComposeArgs += "controlled-mx" }
  docker compose @mailComposeArgs
  if ($LASTEXITCODE -ne 0) { throw "Real Postfix compose failed" }

  $mailPsArgs = @("-p", $MailProject)
  foreach ($file in $mailComposeFiles) { $mailPsArgs += @("-f", $file) }
  $mailPsArgs += @("ps", "-q", "postfix")
  $postfixContainer = (docker compose @mailPsArgs).Trim()
  if ([string]::IsNullOrWhiteSpace($postfixContainer)) { throw "Postfix container ID was not discovered" }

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

  $tests = @(
    @{ Pattern = "correlates a recovered outbox email with a real Postfix queue-ID"; Failure = "Recovered outbox probe failed" },
    @{ Pattern = "keeps an externally interrupted SMTP submission ambiguous without replay"; Failure = "External interruption probe failed" },
    @{ Pattern = "recovers one real Postfix DATA interruption across Valkey loss and worker restart"; Failure = "Real Postfix outbox probe failed" },
    @{ Pattern = "reconciles accepted, deferred, and bounced real recipients"; Failure = "Real Postfix recipient state reconciliation probe failed" },
    @{ Pattern = "reconciles multiple real recipients while suppressing before submission"; Failure = "Real Postfix recipient reconciliation probe failed" }
  )
  $executedTests = 0
  foreach ($test in $tests) {
    if (-not [string]::IsNullOrWhiteSpace($OnlyTest) -and $OnlyTest -ne $test.Pattern) { continue }
    $executedTests++
    pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox-real-postfix.integration.test.ts -t $test.Pattern --reporter=verbose
    if ($LASTEXITCODE -ne 0) { throw $test.Failure }
  }
  if (-not [string]::IsNullOrWhiteSpace($OnlyTest) -and $executedTests -eq 0) {
    throw "OnlyTest did not match a registered real Postfix probe: $OnlyTest"
  }

  Write-Output "EVIDENCE: C05/C06 hermetic harness passed; Postgres/Valkey project=${TestProject}, Postfix project=${MailProject}, SMTP=${SmtpPort}; combined outbox chaos and real recipient reconciliation flushed Valkey, restarted a worker, reconciled real queue-IDs, and kept a suppressed recipient out of the MTA submission."
} finally {
  Pop-Location -ErrorAction SilentlyContinue
  Invoke-MailComposeDown $MailProject $mailComposeFiles
  Invoke-ComposeDown $TestProject $testingCompose
  Assert-NoProjectContainers $MailProject
  Assert-NoProjectContainers $TestProject
}
