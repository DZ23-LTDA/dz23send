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

function Remove-ProbeResources {
  try { docker rm -f $mxContainer $mtaContainer 2>$null | Out-Null } catch { }
  try { docker network rm $mtaNetwork $egressNetwork $webNetwork 2>$null | Out-Null } catch { }
}

try {
  Remove-ProbeResources
  docker network create --internal $mtaNetwork | Out-Null
  docker network create $egressNetwork | Out-Null
  docker network create --internal $webNetwork | Out-Null
  docker run -d --name $mxContainer --network $egressNetwork --network-alias mx $Image sh -c "while true; do nc -lk -p 25; done" | Out-Null
  docker run -d --name $mtaContainer --network $mtaNetwork $Image sh -c "while true; do sleep 60; done" | Out-Null
  docker network connect $egressNetwork $mtaContainer | Out-Null
  Start-Sleep -Seconds 2

  docker exec $mtaContainer sh -c "nc -z -w 2 mx 25" | Out-Null
  $mtaToMxAllowed = $LASTEXITCODE -eq 0

  docker run --rm --network $webNetwork $Image sh -c "nc -z -w 2 mx 25" | Out-Null
  $webToMxBlocked = $LASTEXITCODE -ne 0

  docker run --rm --network $webNetwork $Image sh -c "wget -q -T 2 -O /dev/null http://1.1.1.1/" | Out-Null
  $webToExternalBlocked = $LASTEXITCODE -ne 0

  $mtaInternal = (docker network inspect $mtaNetwork | ConvertFrom-Json)[0].Internal
  $egressInternal = (docker network inspect $egressNetwork | ConvertFrom-Json)[0].Internal
  $webInternal = (docker network inspect $webNetwork | ConvertFrom-Json)[0].Internal
  $policyOk = $mtaToMxAllowed -and $webToMxBlocked -and $webToExternalBlocked -and $mtaInternal -and (-not $egressInternal) -and $webInternal
  Write-Output "mta_to_mx_25_allowed=$mtaToMxAllowed web_to_mx_25_blocked=$webToMxBlocked web_to_external_blocked=$webToExternalBlocked mta_network_internal=$mtaInternal mta_egress_internal=$egressInternal web_network_internal=$webInternal"
  if (-not $policyOk) { throw "Egress policy probe failed" }
} finally {
  Remove-ProbeResources
}
