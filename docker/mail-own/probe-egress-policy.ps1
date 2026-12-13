[CmdletBinding()]
param(
  [string]$Image = "alpine:3.20"
)

$ErrorActionPreference = "Stop"
$mtaNetwork = "dz23-egress-probe-mta"
$webNetwork = "dz23-egress-probe-web"
$mxContainer = "dz23-egress-probe-mx"

function Remove-ProbeResources {
  try { docker rm -f $mxContainer 2>$null | Out-Null } catch { }
  try { docker network rm $mtaNetwork $webNetwork 2>$null | Out-Null } catch { }
}

try {
  Remove-ProbeResources
  docker network create --internal $mtaNetwork | Out-Null
  docker network create --internal $webNetwork | Out-Null
  docker run -d --name $mxContainer --network $mtaNetwork --network-alias mx $Image sh -c "while true; do nc -lk -p 25; done" | Out-Null
  Start-Sleep -Seconds 2

  docker run --rm --network $mtaNetwork $Image sh -c "nc -z -w 2 mx 25" | Out-Null
  $mtaToMxAllowed = $LASTEXITCODE -eq 0

  docker run --rm --network $webNetwork $Image sh -c "nc -z -w 2 mx 25" | Out-Null
  $webToMxBlocked = $LASTEXITCODE -ne 0

  docker run --rm --network $webNetwork $Image sh -c "wget -q -T 2 -O /dev/null http://1.1.1.1/" | Out-Null
  $webToExternalBlocked = $LASTEXITCODE -ne 0

  $mtaInternal = (docker network inspect $mtaNetwork | ConvertFrom-Json)[0].Internal
  $webInternal = (docker network inspect $webNetwork | ConvertFrom-Json)[0].Internal
  $policyOk = $mtaToMxAllowed -and $webToMxBlocked -and $webToExternalBlocked -and $mtaInternal -and $webInternal
  Write-Output "mta_to_mx_25_allowed=$mtaToMxAllowed web_to_mx_25_blocked=$webToMxBlocked web_to_external_blocked=$webToExternalBlocked mta_network_internal=$mtaInternal web_network_internal=$webInternal"
  if (-not $policyOk) { throw "Egress policy probe failed" }
} finally {
  Remove-ProbeResources
}
