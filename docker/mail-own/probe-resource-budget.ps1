[CmdletBinding()]
param(
  [int]$Samples = 5,
  [int]$SampleSeconds = 1,
  [int]$BudgetGiB = 12
)

$ErrorActionPreference = "Stop"
$composeFile = Join-Path $PSScriptRoot "compose.yml"
$project = "mail-own"
$services = @("postfix", "rspamd", "mail-cache", "stalwart")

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

try {
  Remove-Resources
  docker compose -p $project -f $composeFile up -d --wait | Out-Null
  $maxTotalBytes = [int64]0
  $maxByService = @{}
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

  $volumeRows = @()
  foreach ($volume in @("mail-own_stalwart-data", "mail-own_stalwart-config", "mail-own_rspamd-data", "mail-own_postfix-logs")) {
    $container = docker run --rm -v "${volume}:/data:ro" alpine:3.20 du -sb /data 2>$null
    $bytes = if ($container -match "^(\d+)") { [int64]$Matches[1] } else { [int64]0 }
    $volumeRows += "$volume=$bytes"
  }
  $budgetBytes = [int64]$BudgetGiB * 1GB
  $withinBudget = $maxTotalBytes -lt $budgetBytes
  $serviceText = ($maxByService.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$(Format-GiB $_.Value)GiB" }) -join ","
  Write-Output "samples=$Samples max_total_rss=$(Format-GiB $maxTotalBytes)GiB budget=${BudgetGiB}GiB within_budget=$withinBudget per_service=$serviceText volumes=$($volumeRows -join ',')"
  if (-not $withinBudget) { throw "Mail fixture exceeded resource budget" }
} finally {
  Remove-Resources
}
