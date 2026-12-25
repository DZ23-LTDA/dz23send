[CmdletBinding()]
param(
  [string]$Image = "alpine:3.20"
)

$ErrorActionPreference = "Stop"
$mtaNetwork = "dz23-egress-probe-mta"
$egressNetwork = "dz23-egress-probe-mta-egress"
$webNetwork = "dz23-egress-probe-web"
$mxContainer = "dz23-egress-probe-mx"
$mtaContainer = "dz23-egress-probe-mta"
$webContainer = "dz23-egress-probe-web"

function Invoke-Docker {
  param(
    [Parameter(Mandatory = $true)]
    [string[]]$Arguments,
    [int]$TimeoutSeconds = 60
  )

  $startInfo = [System.Diagnostics.ProcessStartInfo]::new()
  $startInfo.FileName = "docker"
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  foreach ($argument in $Arguments) {
    [void]$startInfo.ArgumentList.Add($argument)
  }

  $process = [System.Diagnostics.Process]::new()
  $process.StartInfo = $startInfo
  try {
    if (-not $process.Start()) {
      throw "Could not start docker"
    }
    if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
      try { $process.Kill($true) } catch { }
      throw "docker command timed out after ${TimeoutSeconds}s: docker $($Arguments -join ' ')"
    }
    $stdout = $process.StandardOutput.ReadToEnd()
    $stderr = $process.StandardError.ReadToEnd()
    [pscustomobject]@{
      ExitCode = $process.ExitCode
      Output   = (($stdout, $stderr | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }) -join "`n").Trim()
    }
  } finally {
    $process.Dispose()
  }
}

function Invoke-DockerMustSucceed {
  param(
    [Parameter(Mandatory = $true)]
    [string[]]$Arguments,
    [int]$TimeoutSeconds = 60
  )

  $result = Invoke-Docker -Arguments $Arguments -TimeoutSeconds $TimeoutSeconds
  if ($result.ExitCode -ne 0) {
    throw "docker command failed (exit $($result.ExitCode)): docker $($Arguments -join ' ')`n$($result.Output)"
  }
  return $result
}

function Format-ProbeOutput {
  param([AllowNull()][string]$Output)

  if ([string]::IsNullOrWhiteSpace($Output)) {
    return "<no diagnostic output>"
  }
  $singleLine = ($Output -replace "\s+", " ").Trim()
  if ($singleLine.Length -gt 240) {
    return $singleLine.Substring(0, 240) + "..."
  }
  return $singleLine
}

function Assert-BlockedPath {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Name,
    [Parameter(Mandatory = $true)]
    [string[]]$Arguments
  )

  $result = Invoke-Docker -Arguments $Arguments -TimeoutSeconds 60
  if ($result.ExitCode -eq 0) {
    throw "Egress policy violation: blocked path '$Name' succeeded"
  }
  if ($result.ExitCode -eq 125) {
    throw "Blocked-path probe '$Name' could not run because a required command is unavailable: $(Format-ProbeOutput $result.Output)"
  }
  if ([string]::IsNullOrWhiteSpace($result.Output)) {
    throw "Blocked-path probe '$Name' failed without diagnostic output; refusing to treat it as proof of blocking"
  }
  if ($result.Output -notmatch "(?i)(bad address|network unreachable|can't connect|connection refused|timed out|no route|name does not resolve|not known)") {
    throw "Blocked-path probe '$Name' returned an unexpected failure; refusing to treat it as proof of blocking: $(Format-ProbeOutput $result.Output)"
  }
  Write-Output "blocked_attempt=$Name exit=$($result.ExitCode) evidence=$(Format-ProbeOutput $result.Output)"
  return $true
}

function Get-NetworkState {
  param([Parameter(Mandatory = $true)][string]$Name)

  $result = Invoke-Docker -Arguments @("network", "inspect", $Name) -TimeoutSeconds 60
  if ($result.ExitCode -ne 0 -or [string]::IsNullOrWhiteSpace($result.Output)) {
    throw "Could not inspect Docker network '$Name': $(Format-ProbeOutput $result.Output)"
  }
  try {
    $parsed = @($result.Output | ConvertFrom-Json)
  } catch {
    throw "Docker network '$Name' returned invalid JSON: $(Format-ProbeOutput $result.Output)"
  }
  if ($parsed.Count -ne 1 -or $null -eq $parsed[0]) {
    throw "Docker network '$Name' did not return exactly one network"
  }
  return $parsed[0]
}

function Get-NetworkMembers {
  param([Parameter(Mandatory = $true)]$NetworkState)

  if ($null -eq $NetworkState.Containers) {
    return @()
  }
  return @($NetworkState.Containers.PSObject.Properties | ForEach-Object { $_.Value.Name })
}

function Assert-NetworkMembers {
  param(
    [Parameter(Mandatory = $true)]$NetworkState,
    [Parameter(Mandatory = $true)][string]$NetworkName,
    [Parameter(Mandatory = $true)][string[]]$ExpectedMembers
  )

  $members = @(Get-NetworkMembers $NetworkState)
  foreach ($expected in $ExpectedMembers) {
    if ($members -notcontains $expected) {
      throw "Docker network '$NetworkName' is missing expected member '$expected' (members: $($members -join ', '))"
    }
  }
}

function Remove-ProbeResources {
  try { [void](Invoke-Docker -Arguments @("rm", "-f", $mxContainer, $mtaContainer, $webContainer) -TimeoutSeconds 15) } catch { }
  try { [void](Invoke-Docker -Arguments @("network", "rm", $mtaNetwork, $egressNetwork, $webNetwork) -TimeoutSeconds 15) } catch { }
}

try {
  Remove-ProbeResources
  [void](Invoke-DockerMustSucceed -Arguments @("network", "create", "--internal", $mtaNetwork))
  [void](Invoke-DockerMustSucceed -Arguments @("network", "create", $egressNetwork))
  [void](Invoke-DockerMustSucceed -Arguments @("network", "create", "--internal", $webNetwork))
  [void](Invoke-DockerMustSucceed -Arguments @("run", "-d", "--name", $mxContainer, "--network", $egressNetwork, "--network-alias", "mx", $Image, "sh", "-c", "while true; do nc -lk -p 25; done") -TimeoutSeconds 90)
  [void](Invoke-DockerMustSucceed -Arguments @("run", "-d", "--name", $mtaContainer, "--network", $mtaNetwork, $Image, "sh", "-c", "while true; do sleep 60; done") -TimeoutSeconds 90)
  [void](Invoke-DockerMustSucceed -Arguments @("run", "-d", "--name", $webContainer, "--network", $webNetwork, $Image, "sh", "-c", "while true; do sleep 60; done") -TimeoutSeconds 90)
  [void](Invoke-DockerMustSucceed -Arguments @("network", "connect", $egressNetwork, $mtaContainer))
  Start-Sleep -Seconds 2

  $mtaToMx = Invoke-Docker -Arguments @("exec", $mtaContainer, "sh", "-c", "command -v nc >/dev/null 2>&1 || exit 125; nc -z -w 2 mx 25") -TimeoutSeconds 15
  if ($mtaToMx.ExitCode -eq 125) {
    throw "Allowed-path probe could not run because nc is unavailable in '$Image'"
  }
  if ($mtaToMx.ExitCode -ne 0) {
    throw "Allowed path MTA -> controlled MX TCP/25 failed: $(Format-ProbeOutput $mtaToMx.Output)"
  }
  $mtaToMxAllowed = $true
  Write-Output "allowed_attempt=mta_to_mx_25 exit=0 evidence=tcp connection established"

  [void](Assert-BlockedPath -Name "web_to_mx_25" -Arguments @("exec", $webContainer, "sh", "-c", "command -v nc >/dev/null 2>&1 || exit 125; nc -z -w 2 mx 25"))
  $webToMxBlocked = $true
  [void](Assert-BlockedPath -Name "web_to_external" -Arguments @("exec", $webContainer, "sh", "-c", "command -v wget >/dev/null 2>&1 || exit 125; wget -T 2 -O /dev/null http://1.1.1.1/"))
  $webToExternalBlocked = $true

  $mtaState = Get-NetworkState $mtaNetwork
  $egressState = Get-NetworkState $egressNetwork
  $webState = Get-NetworkState $webNetwork
  Assert-NetworkMembers -NetworkState $mtaState -NetworkName $mtaNetwork -ExpectedMembers @($mtaContainer)
  Assert-NetworkMembers -NetworkState $egressState -NetworkName $egressNetwork -ExpectedMembers @($mxContainer, $mtaContainer)
  Assert-NetworkMembers -NetworkState $webState -NetworkName $webNetwork -ExpectedMembers @($webContainer)

  $mtaMembers = @(Get-NetworkMembers $mtaState)
  $egressMembers = @(Get-NetworkMembers $egressState)
  $webMembers = @(Get-NetworkMembers $webState)
  if ($mtaMembers -contains $webContainer -or $egressMembers -contains $webContainer -or $webMembers -contains $mtaContainer -or $webMembers -contains $mxContainer) {
    throw "Docker egress topology unexpectedly crosses the web boundary"
  }

  $mtaInternal = [bool]$mtaState.Internal
  $egressInternal = [bool]$egressState.Internal
  $webInternal = [bool]$webState.Internal
  $policyOk = $mtaToMxAllowed -and $webToMxBlocked -and $webToExternalBlocked -and $mtaInternal -and (-not $egressInternal) -and $webInternal
  Write-Output "mta_to_mx_25_allowed=$mtaToMxAllowed web_to_mx_25_blocked=$webToMxBlocked web_to_external_blocked=$webToExternalBlocked mta_network_internal=$mtaInternal mta_egress_internal=$egressInternal web_network_internal=$webInternal"
  if (-not $policyOk) { throw "Egress policy probe failed" }
} finally {
  Remove-ProbeResources
}
