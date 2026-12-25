[CmdletBinding()]
param(
  [int]$Samples = 5,
  [int]$SampleSeconds = 1,
  [int]$BudgetGiB = 12,
  [int]$SmtpPort = 11026,
  [int]$SubmissionPort = 11588,
  [ValidateRange(30, 1800)]
  [int]$ComposeTimeoutSeconds = 300
)

$ErrorActionPreference = "Stop"
$composeFile = Join-Path $PSScriptRoot "compose.yml"
$project = "mail-own"
# Persistent services are sampled. The ARC init/key services are one-shot jobs
# and are reported separately by Compose rather than mixed into steady-state RSS.
$services = @("inbound", "postfix", "rspamd", "mail-cache", "stalwart")
$oneShotServices = @("rspamd-arc-init", "rspamd-arc-key")
$volumes = @(
  "mail-own_inbound-spool",
  "mail-own_rspamd-data",
  "mail-own_rspamd-arc",
  "mail-own_stalwart-data",
  "mail-own_stalwart-config",
  "mail-own_postfix-logs",
  "mail-own_postfix-spool"
)

function Convert-MemoryToBytes {
  param([string]$Value)
  if ($Value -match "^(?<number>[0-9.]+)(?<unit>KiB|MiB|GiB|B)") {
    $number = [double]$Matches.number
    switch ($Matches.unit) {
      "GiB" { return [int64]($number * 1GB) }
      "MiB" { return [int64]($number * 1MB) }
      "KiB" { return [int64]($number * 1KB) }
      default { return [int64]$number }
    }
  }
  throw "Unsupported Docker memory value: $Value"
}

function Format-GiB {
  param([int64]$Bytes)
  return [math]::Round($Bytes / 1GB, 3)
}

function Read-CgroupMemoryLimit {
  param([string]$Container)
  $raw = docker exec $Container sh -c 'if [ -r /sys/fs/cgroup/memory.max ]; then printf "v2:"; cat /sys/fs/cgroup/memory.max; elif [ -r /sys/fs/cgroup/memory/memory.limit_in_bytes ]; then printf "v1:"; cat /sys/fs/cgroup/memory/memory.limit_in_bytes; else printf "missing"; fi' 2>&1
  if ($LASTEXITCODE -ne 0) { throw "Resource budget probe could not read cgroup memory limit: $Container output=$raw" }
  $value = (($raw | Select-Object -Last 1) -join "").Trim()
  if ($value -notmatch '^(?<version>v1|v2):(?<limit>\d+)$') {
    throw "Resource budget service has no finite cgroup memory limit: $Container cgroup=$value"
  }
  $limit = [int64]$Matches.limit
  # Linux cgroup v1 represents an unlimited limit with a value near INT64_MAX.
  if ($limit -le 0 -or $limit -ge 9223372036854771712) {
    throw "Resource budget service has an unlimited cgroup memory limit: $Container cgroup=$value"
  }
  return [pscustomobject]@{ Version = $Matches.version; Bytes = $limit }
}

function Remove-Resources {
  $previousPreference = $ErrorActionPreference
  try {
    # Docker emits normal stop/remove progress on stderr in some Compose versions.
    # Cleanup must not turn that diagnostic stream into a false probe failure.
    $ErrorActionPreference = "Continue"
    docker compose -p $project -f $composeFile down -v --remove-orphans 2>&1 | Out-Null
  } finally {
    $ErrorActionPreference = $previousPreference
  }
}

function Start-ComposeWithTimeout {
  param([int]$TimeoutSeconds)

  $stdoutPath = Join-Path ([IO.Path]::GetTempPath()) "dz23-resource-budget-$PID.stdout.log"
  $stderrPath = Join-Path ([IO.Path]::GetTempPath()) "dz23-resource-budget-$PID.stderr.log"
  $process = $null
  try {
    $process = Start-Process -FilePath "docker" -ArgumentList @(
      "compose", "-p", $project, "-f", $composeFile,
      "up", "-d", "--build", "--wait"
    ) -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru

    if ($null -eq $process) {
      throw "Resource budget compose could not start the Docker process"
    }

    if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
      try { $process.Kill($true) } catch { }
      $stdout = if (Test-Path $stdoutPath) { (Get-Content $stdoutPath -Raw).Trim() } else { "" }
      $stderr = if (Test-Path $stderrPath) { (Get-Content $stderrPath -Raw).Trim() } else { "" }
      throw "Resource budget compose timed out after ${TimeoutSeconds}s. stdout=$stdout stderr=$stderr"
    }

    if ($process.ExitCode -ne 0) {
      $stdout = if (Test-Path $stdoutPath) { (Get-Content $stdoutPath -Raw).Trim() } else { "" }
      $stderr = if (Test-Path $stderrPath) { (Get-Content $stderrPath -Raw).Trim() } else { "" }
      throw "Resource budget compose failed with exit=$($process.ExitCode). stdout=$stdout stderr=$stderr"
    }
  } finally {
    if ($null -ne $process -and -not $process.HasExited) {
      try { $process.Kill($true) } catch { }
    }
    Remove-Item $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue
  }
}

try {
  Remove-Resources
  $env:POSTFIX_SMTP_PORT = "$SmtpPort"
  $env:POSTFIX_SUBMISSION_PORT = "$SubmissionPort"
  # Build the local inbound/Postfix images so the measurement cannot reuse a
  # stale image from a previous checkout or an older hardening revision.
  Start-ComposeWithTimeout -TimeoutSeconds $ComposeTimeoutSeconds
  $maxTotalBytes = [int64]0
  $maxByService = @{}
  $limitByService = @{}
  $cgroupLimitByService = @{}
  foreach ($service in $services + $oneShotServices) {
    $container = docker compose -p $project -f $composeFile ps -aq $service
    if (-not $container) { throw "Resource budget probe did not find service for memory limit: $service" }
    $limit = docker inspect $container --format '{{.HostConfig.Memory}}'
    if ($LASTEXITCODE -ne 0 -or $limit -notmatch '^\d+$' -or [int64]$limit -le 0) {
      throw "Resource budget service has no finite memory limit: $service limit=$limit"
    }
    $limitByService[$service] = [int64]$limit
    if ($service -in $services) {
      $cgroup = Read-CgroupMemoryLimit $container
      if ($cgroup.Bytes -ne [int64]$limit) {
        throw "Resource budget cgroup limit differs from configured limit: $service configured=$limit cgroup=$($cgroup.Bytes)"
      }
      $cgroupLimitByService[$service] = $cgroup.Bytes
    }
  }
  for ($sample = 0; $sample -lt $Samples; $sample++) {
    $rows = docker stats --no-stream --format '{{.Name}}|{{.MemUsage}}'
    $totalBytes = [int64]0
    foreach ($row in $rows) {
      if ($row -notmatch "^mail-own-(?<service>[^|]+)\|(?<usage>[^/]+)") { continue }
      $service = $Matches.service -replace "-1$", ""
      if ($service -notin $services) { continue }
      $bytes = Convert-MemoryToBytes $Matches.usage.Trim()
      $totalBytes += $bytes
      if (-not $maxByService.ContainsKey($service) -or $bytes -gt $maxByService[$service]) { $maxByService[$service] = $bytes }
    }
    if ($totalBytes -gt $maxTotalBytes) { $maxTotalBytes = $totalBytes }
    if ($sample -lt ($Samples - 1)) { Start-Sleep -Seconds $SampleSeconds }
  }
  $missingServices = @($services | Where-Object { -not $maxByService.ContainsKey($_) })
  if ($missingServices.Count -gt 0) {
    throw "Resource budget probe did not observe services: $($missingServices -join ', ')"
  }

  $oneShotRows = @()
  foreach ($service in $oneShotServices) {
    $container = docker compose -p $project -f $composeFile ps -aq $service
    if (-not $container) { throw "Resource budget probe did not find one-shot service: $service" }
    $exitCode = docker inspect $container --format '{{.State.ExitCode}}'
    if ($LASTEXITCODE -ne 0 -or $exitCode -ne "0") { throw "Resource budget one-shot failed: $service exit=$exitCode" }
    $oneShotRows += "$service`_exit=$exitCode"
  }
  $volumeRows = @()
  foreach ($volume in $volumes) {
    $container = docker run --rm -v "${volume}:/data:ro" alpine:3.20@sha256:d9e853e87e55526f6b2917df91a2115c36dd7c696a35be12163d44e6e2a4b6bc du -sb /data 2>&1
    $volumeUsage = @($container | Select-Object -Last 1) -join ""
    if ($LASTEXITCODE -ne 0 -or $volumeUsage -notmatch "(\d+)\s+/data$") {
      throw "Resource budget volume measurement failed: $volume output=$container"
    }
    $bytes = [int64]$Matches[1]
    $volumeRows += "$volume=$bytes"
  }
  $budgetBytes = [int64]$BudgetGiB * 1GB
  $withinBudget = $maxTotalBytes -lt $budgetBytes
  # Do not rely on Measure-Object returning a non-null Sum for a hashtable
  # value collection under every PowerShell host. An explicit Int64 accumulator
  # keeps the budget gate deterministic and fails closed on malformed values.
  $configuredLimitBytes = [int64]0
  foreach ($value in $limitByService.Values) {
    if ($null -eq $value) { throw "Resource budget service has a null memory limit" }
    $configuredLimitBytes += [int64]$value
  }
  $withinConfiguredBudget = $configuredLimitBytes -le $budgetBytes
  $serviceText = ($maxByService.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$(Format-GiB $_.Value)GiB" }) -join ","
  $limitText = ($limitByService.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$(Format-GiB $_.Value)GiB" }) -join ","
  $cgroupText = ($cgroupLimitByService.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$(Format-GiB $_.Value)GiB" }) -join ","
  Write-Output "samples=$Samples max_total_rss=$(Format-GiB $maxTotalBytes)GiB budget=${BudgetGiB}GiB within_budget=$withinBudget configured_limit=$(Format-GiB $configuredLimitBytes)GiB within_configured_budget=$withinConfiguredBudget per_service=$serviceText limits=$limitText cgroup_limits=$cgroupText one_shot=$($oneShotRows -join ',') volumes=$($volumeRows -join ',')"
  if (-not $withinBudget) { throw "Mail fixture exceeded measured resource budget" }
  if (-not $withinConfiguredBudget) { throw "Mail fixture configured memory limits exceed resource budget" }
} finally {
  Remove-Resources
  Remove-Item Env:POSTFIX_SMTP_PORT -ErrorAction SilentlyContinue
  Remove-Item Env:POSTFIX_SUBMISSION_PORT -ErrorAction SilentlyContinue
}
