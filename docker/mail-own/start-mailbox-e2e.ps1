[CmdletBinding()]
param(
  [string]$BootstrapPassword = $env:DZ23_STALWART_BOOTSTRAP_PASSWORD,
  [string]$UserPassword = $env:DZ23_STALWART_USER_PASSWORD,
  [int]$WebPort = 3001,
  [int]$SmtpPort = 25,
  [int]$PostgresHostPort = 54329,
  [int]$RedisHostPort = 6380,
  [string]$ComposeProjectName = "unsend-test",
  [switch]$SkipStalwart,
  [string]$WebLogPath = (Join-Path ([System.IO.Path]::GetTempPath()) "dz23-mailbox-e2e-web-$WebPort.log")
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$composeFile = Join-Path $repoRoot "docker\testing\compose.yml"
$databaseUrl = "postgresql://usesend:password@127.0.0.1:$PostgresHostPort/usesend_test"
$redisUrl = "redis://127.0.0.1:$RedisHostPort"

if ($PostgresHostPort -lt 1024 -or $RedisHostPort -lt 1024) {
  throw "PostgresHostPort and RedisHostPort must be unprivileged ports (>= 1024)."
}
if ($PostgresHostPort -eq $RedisHostPort) {
  throw "PostgresHostPort and RedisHostPort must be different."
}

if (-not $SkipStalwart -and ([string]::IsNullOrWhiteSpace($BootstrapPassword) -or [string]::IsNullOrWhiteSpace($UserPassword))) {
  throw "Set DZ23_STALWART_BOOTSTRAP_PASSWORD and DZ23_STALWART_USER_PASSWORD in the process environment."
}

function Remove-MailboxE2eResources {
  docker rm -f dz23-stalwart-probe-bootstrap dz23-stalwart-probe-runtime dz23-stalwart-probe-restore 2>$null | Out-Null
  docker volume rm dz23-stalwart-probe-data dz23-stalwart-probe-config dz23-stalwart-probe-restore-data dz23-stalwart-probe-restore-config 2>$null | Out-Null
  docker compose -p $ComposeProjectName -f $composeFile down -v 2>$null | Out-Null
}

try {
  $webProcess = $null
  $env:POSTGRES_HOST_PORT = "$PostgresHostPort"
  $env:REDIS_HOST_PORT = "$RedisHostPort"
  docker compose -p $ComposeProjectName -f $composeFile up -d --wait | Out-Null

  $env:DATABASE_URL = $databaseUrl
  $env:NEXTAUTH_SECRET = "local-stalwart-e2e-secret"
  $env:NEXTAUTH_URL = "http://127.0.0.1:$WebPort"
  # This harness uses an ephemeral self-signed Stalwart certificate. Keep the
  # explicit test environment so production validation never accepts insecure
  # TLS merely because STALWART_INSECURE_TLS is present.
  $env:NODE_ENV = "test"
  $env:REDIS_URL = $redisUrl
  $env:NEXT_PUBLIC_IS_CLOUD = "false"
  $env:FROM_EMAIL = "no-reply@fixture.invalid"
  $env:DZ23_MAIL_TRANSPORT = "smtp"
  $env:DZ23_MAILBOX_STORE = "postgres"
  $env:AWS_DEFAULT_REGION = "us-east-1"

  & pnpm --filter web exec prisma migrate deploy | Out-Null
  & node (Join-Path $repoRoot "apps\web\scripts\mailbox-e2e-seed.mjs") | Out-Null

  if (-not $SkipStalwart) {
    $env:DZ23_STALWART_BOOTSTRAP_PASSWORD = $BootstrapPassword
    $env:DZ23_STALWART_USER_PASSWORD = $UserPassword
    . (Join-Path $PSScriptRoot "probe-stalwart-provision.ps1") -SearchCount 1 -KeepResources | Out-Null
    if (-not $adminCredential) {
      throw "Stalwart admin credential was not retained in dot-sourced scope"
    }

    $adminParts = $adminCredential.Split(":", 2)
    $env:STALWART_URL = "https://127.0.0.1:18445"
    $env:STALWART_ADMIN_USER = $adminParts[0]
    $env:STALWART_ADMIN_PASSWORD = $adminParts[1]
    $env:STALWART_DEFAULT_DOMAIN = "probe.example.test"
    $env:STALWART_INSECURE_TLS = "true"
    $env:E2E_STALWART_MAILBOX_ADDRESS = "alice@probe.example.test"
    & node (Join-Path $repoRoot "apps\web\scripts\stalwart-e2e-bind-mailbox.mjs") | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw "Could not bind the seeded mailbox to the provisioned Stalwart account"
    }
    $env:DZ23_MAILBOX_STORE = "stalwart"
  } else {
    Remove-Item Env:STALWART_URL,Env:STALWART_ADMIN_USER,Env:STALWART_ADMIN_PASSWORD,Env:STALWART_DEFAULT_DOMAIN,Env:STALWART_INSECURE_TLS -ErrorAction SilentlyContinue
    $env:DZ23_MAILBOX_STORE = "postgres"
  }
  $env:SMTP_HOST = "127.0.0.1"
  $env:SMTP_PORT = "$SmtpPort"
  $env:SMTP_SECURE = "false"
  $env:SMTP_IGNORE_TLS = "true"

  $psi = [System.Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = "cmd.exe"
  $quotedWebLogPath = '"' + $WebLogPath.Replace('"', '\"') + '"'
  $psi.Arguments = "/c pnpm --filter web exec next start -p $WebPort > $quotedWebLogPath 2>&1"
  $psi.WorkingDirectory = $repoRoot
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  foreach ($item in Get-ChildItem Env:) {
    $psi.Environment[$item.Name] = $item.Value
  }
  # Set the transport variables explicitly after cloning the environment. This
  # keeps cmd/pnpm launchers from falling back to the default SMTP port.
  $psi.Environment["SMTP_HOST"] = "127.0.0.1"
  $psi.Environment["SMTP_PORT"] = "$SmtpPort"
  $psi.Environment["SMTP_SECURE"] = "false"
  $psi.Environment["SMTP_IGNORE_TLS"] = "true"
  $psi.Environment["DZ23_MAIL_TRANSPORT"] = "smtp"
  $psi.Environment["NODE_ENV"] = "test"
  # `next start` forces NODE_ENV=production. This is a disposable fixture with
  # a self-signed certificate, so bypass only env-schema validation in this
  # child process; production deployments never use this harness.
  $psi.Environment["SKIP_ENV_VALIDATION"] = "true"
  $webProcess = [System.Diagnostics.Process]::Start($psi)

  $ready = $false
  $deadline = [DateTime]::UtcNow.AddSeconds(120)
  while (-not $ready -and [DateTime]::UtcNow -lt $deadline) {
    if ($webProcess.HasExited) {
      throw "Web process exited during startup. See $WebLogPath"
    }

    try {
      $response = Invoke-WebRequest "http://127.0.0.1:$WebPort/login" -UseBasicParsing -TimeoutSec 2
      $ready = $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
    } catch {
      Start-Sleep -Milliseconds 500
    }
  }

  if (-not $ready) {
    $tail = if (Test-Path -LiteralPath $WebLogPath) {
      (Get-Content -LiteralPath $WebLogPath -Tail 40) -join "`n"
    } else {
      "log file was not created"
    }
    throw "Web process did not become ready at /login within 120 seconds. See $WebLogPath`n$tail"
  }

  Write-Output "web_pid=$($webProcess.Id) stalwart_https_port=18445 web_log=$WebLogPath"
} catch {
  if ($webProcess -and -not $webProcess.HasExited) {
    $webProcess.Kill($true)
    $webProcess.WaitForExit(5000)
  }
  Remove-MailboxE2eResources
  throw
} finally {
  Remove-Item Env:DZ23_STALWART_BOOTSTRAP_PASSWORD,Env:DZ23_STALWART_USER_PASSWORD,Env:POSTGRES_HOST_PORT,Env:REDIS_HOST_PORT -ErrorAction SilentlyContinue
}
