[CmdletBinding()]
param(
  [string]$BootstrapPassword = $env:DZ23_STALWART_BOOTSTRAP_PASSWORD,
  [string]$UserPassword = $env:DZ23_STALWART_USER_PASSWORD,
  [string]$ProjectName = "dz23-dual-route-e2e",
  [switch]$NoBuild,
  [switch]$ChaosMailboxFailure,
  [switch]$TwoAliasLoop,
  [switch]$KeepResources,
  [ValidateRange(30, 3600)]
  [int]$ComposeTimeoutSeconds = 900
)

$ErrorActionPreference = "Stop"
$preserveResources = [bool]$KeepResources
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$composeBase = Join-Path $PSScriptRoot "compose.yml"
$composeForwarding = Join-Path $PSScriptRoot "compose.forwarding.yml"
$composeArgs = @("-p", $ProjectName, "-f", $composeBase, "-f", $composeForwarding)
$safeProjectName = ($ProjectName -replace '[^a-zA-Z0-9_.-]', '-')
$stalwartResourcePrefix = "dz23-stalwart-probe-$safeProjectName"
$stalwartBootstrapContainer = "${stalwartResourcePrefix}-bootstrap"
$stalwartRuntimeContainer = "${stalwartResourcePrefix}-runtime"
$stalwartRestoreContainer = "${stalwartResourcePrefix}-restore"
$stalwartDataVolume = "${stalwartResourcePrefix}-data"
$stalwartConfigVolume = "${stalwartResourcePrefix}-config"
$stalwartRestoreDataVolume = "${stalwartResourcePrefix}-restore-data"
$stalwartRestoreConfigVolume = "${stalwartResourcePrefix}-restore-config"

if ([string]::IsNullOrWhiteSpace($BootstrapPassword) -or [string]::IsNullOrWhiteSpace($UserPassword)) {
  throw "Set DZ23_STALWART_BOOTSTRAP_PASSWORD and DZ23_STALWART_USER_PASSWORD in the process environment."
}

function Invoke-Compose {
  param([string[]]$Arguments)

  $startInfo = [System.Diagnostics.ProcessStartInfo]::new()
  $startInfo.FileName = "docker"
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  foreach ($argument in @("compose") + $composeArgs + $Arguments) {
    [void]$startInfo.ArgumentList.Add([string]$argument)
  }

  $process = [System.Diagnostics.Process]::new()
  $process.StartInfo = $startInfo
  try {
    if (-not $process.Start()) {
      throw "could not start docker compose"
    }

    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    $timeoutMilliseconds = $ComposeTimeoutSeconds * 1000
    if (-not $process.WaitForExit($timeoutMilliseconds)) {
      try { $process.Kill($true) } catch { }
      $process.WaitForExit()
      throw "docker compose timed out after ${ComposeTimeoutSeconds}s: $($Arguments -join ' ')"
    }

    $stdout = $stdoutTask.GetAwaiter().GetResult()
    $stderr = $stderrTask.GetAwaiter().GetResult()
    if ($process.ExitCode -ne 0) {
      $diagnostic = (($stderr -split "`r?`n" | Where-Object { $_ } | Select-Object -Last 20) -join "`n")
      if ([string]::IsNullOrWhiteSpace($diagnostic)) {
        $diagnostic = (($stdout -split "`r?`n" | Where-Object { $_ } | Select-Object -Last 20) -join "`n")
      }
      throw "docker compose failed (exit $($process.ExitCode)): $($Arguments -join ' ')`n$diagnostic"
    }

    if (-not [string]::IsNullOrWhiteSpace($stdout)) {
      $stdout -split "`r?`n" | Where-Object { $_ }
    }
  } finally {
    $process.Dispose()
  }
}

function Assert-NoBuildImages {
  $configOutput = & docker compose @composeArgs config --images 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "could not resolve Compose images for -NoBuild: $($configOutput -join "`n")"
  }

  $images = @(
    $configOutput |
      ForEach-Object { ([string]$_).Trim() } |
      Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
  )
  $missing = @()
  foreach ($image in $images) {
    & docker image inspect $image *> $null
    if ($LASTEXITCODE -ne 0) { $missing += $image }
  }
  if ($missing.Count -gt 0) {
    throw "-NoBuild preflight failed before creating Compose resources; missing image(s): $($missing -join ', ')"
  }
}

function Remove-Resources {
  $previousErrorAction = $ErrorActionPreference
  $ErrorActionPreference = "SilentlyContinue"
  try {
    # The provisioned restore container is attached to the Compose mail
    # network for the real SMTP hop. Disconnect it before Compose removes the
    # network, otherwise cleanup reports a false leftover-resource failure.
    & docker network disconnect -f "${ProjectName}_mail" $stalwartRestoreContainer 2>$null | Out-Null
    & docker compose @composeArgs down -v --remove-orphans --timeout 30 2>$null | Out-Null
    $containerIds = @(docker ps -aq --filter "label=com.docker.compose.project=$ProjectName")
    if ($containerIds.Count -gt 0) { & docker rm -f $containerIds 2>$null | Out-Null }
    $volumeNames = @(docker volume ls -q --filter "label=com.docker.compose.project=$ProjectName")
    if ($volumeNames.Count -gt 0) { & docker volume rm -f $volumeNames 2>$null | Out-Null }
    $remainingContainers = @(docker ps -aq --filter "label=com.docker.compose.project=$ProjectName")
    $remainingVolumes = @(docker volume ls -q --filter "label=com.docker.compose.project=$ProjectName")
    $remainingNetworks = @(docker network ls -q --filter "label=com.docker.compose.project=$ProjectName")
    if ($remainingContainers.Count -gt 0 -or $remainingVolumes.Count -gt 0 -or $remainingNetworks.Count -gt 0) {
      throw "fixture cleanup left resources for project $ProjectName"
    }
    & docker rm -f $stalwartBootstrapContainer $stalwartRuntimeContainer $stalwartRestoreContainer 2>$null | Out-Null
    & docker volume rm -f $stalwartDataVolume $stalwartConfigVolume $stalwartRestoreDataVolume $stalwartRestoreConfigVolume 2>$null | Out-Null
  } finally {
    $ErrorActionPreference = $previousErrorAction
  }
}

try {
  $env:DZ23_STALWART_BOOTSTRAP_PASSWORD = $BootstrapPassword
  $env:DZ23_STALWART_USER_PASSWORD = $UserPassword
  # Keep the dot-sourced invocation unredirected: PowerShell can create a child
  # scope when the invocation is piped or redirected, losing the provisioner
  # state needed below (adminCredential, restoreContainer and ports).
  . (Join-Path $PSScriptRoot "probe-stalwart-provision.ps1") -SearchCount 1 -ResourcePrefix $stalwartResourcePrefix -DynamicPorts -KeepResources
  if ([string]::IsNullOrWhiteSpace([string]$adminCredential)) {
    throw "Stalwart admin credential was not retained in dot-sourced scope"
  }
  if ([string]::IsNullOrWhiteSpace([string]$restoreContainer) -or $restoreHttpsPort -le 0) {
    throw "Stalwart restore connection details were not retained in dot-sourced scope"
  }
  Wait-TcpPort -Port $restoreHttpsPort
  $adminParts = $adminCredential.Split(":", 2)

  $env:FORWARDING_DB_USER = "usesend"
  $env:FORWARDING_DB_PASSWORD = "e2e-forwarding-password"
  $env:FORWARDING_DB_NAME = "usesend"
  $env:FORWARDING_NEXTAUTH_SECRET = "dual-route-e2e-secret"
  $env:FORWARDING_SYNC_TOKEN = "dual-route-e2e-sync-token-20261213-0123456789"
  # Attach the provisioned read-only store to the private Compose network. This
  # avoids a flaky Docker Desktop host-gateway hop while keeping the same real
  # Stalwart runtime and its externally provisioned data/config volumes.
  $env:FORWARDING_STALWART_URL = "https://$restoreContainer"
  $env:FORWARDING_STALWART_ADMIN_USER = $adminParts[0]
  $env:FORWARDING_STALWART_ADMIN_PASSWORD = $adminParts[1]
  # The loop fixture uses the internal example.test domain so the route proof
  # is carried through the real SMTP second hop. Normal forwarding keeps the
  # external forward.test domain.
  $env:FORWARDING_DOMAIN = if ($TwoAliasLoop) { "example.test" } else { "forward.test" }
  $env:FORWARDING_LOOP_FIXTURE = if ($TwoAliasLoop) { "true" } else { "false" }

  if ($NoBuild) {
    # Compose still builds an image declared with `build:` when it is absent
    # unless --no-build is explicit. Keep the probe's NoBuild contract real so
    # missing local artifacts fail fast instead of hanging in a Docker build.
    Assert-NoBuildImages
    $upArguments = @("up", "-d", "--no-build", "--wait")
  } else {
    $upArguments = @("up", "-d", "--build", "--wait")
  }
  Invoke-Compose $upArguments | Out-Null
  & docker network connect "${ProjectName}_mail" $restoreContainer | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "could not attach the provisioned Stalwart to the Compose mail network" }
  $fixtureOutput = Invoke-Compose @("run", "--rm", "mail-web", "node", "/app/apps/web/scripts/seed-forwarding-fixture.mjs") | Select-Object -Last 1
  $fixture = $fixtureOutput | ConvertFrom-Json
  if (-not $fixture.teamId) { throw "forwarding fixture did not return a teamId" }
  $fixtureTeamId = [string]$fixture.teamId
  $fixtureDestinationId = [string]$fixture.destinationId
  $fixtureMailboxId = [string]$fixture.mailboxId
  $fixtureDestinationAId = [string]$fixture.destinationAId
  $fixtureDestinationBId = [string]$fixture.destinationBId
  if (-not $TwoAliasLoop -and [string]::IsNullOrWhiteSpace($fixtureDestinationId)) { throw "forwarding fixture did not return a destinationId" }
  if (-not $TwoAliasLoop -and [string]::IsNullOrWhiteSpace($fixtureMailboxId)) { throw "forwarding fixture did not return a mailboxId" }
  if ($TwoAliasLoop -and ([string]::IsNullOrWhiteSpace($fixtureDestinationAId) -or [string]::IsNullOrWhiteSpace($fixtureDestinationBId))) { throw "loop forwarding fixture did not return both destination IDs" }
  # The inbound service starts before the fixture creates its routes. Restart it
  # after seeding so its initial signed snapshot is the fixture snapshot; the
  # bounded route check below then verifies the control-plane view as well.
  Invoke-Compose @("restart", "inbound") | Out-Null
  Invoke-Compose @("up", "-d", "--wait", "inbound") | Out-Null
  $routeReady = $false
  $routeLast = $null
  for ($attempt = 0; $attempt -lt 60; $attempt++) {
    $routeLast = Invoke-Compose @("exec", "-T", "inbound", "node", "-e", "fetch('http://mail-web:3000/api/internal/inbound/routes',{headers:{Authorization:'Bearer '+process.env.DZ23_INBOUND_SYNC_TOKEN}}).then(async r=>console.log(JSON.stringify({status:r.status,body:await r.text()}))).catch(error=>console.log(JSON.stringify({status:0,error:String(error)})))") | Select-Object -Last 1
    $routeReady = if ($TwoAliasLoop) {
      $routeLast -match [regex]::Escape($fixtureDestinationAId) -and $routeLast -match [regex]::Escape($fixtureDestinationBId)
    } else {
      $routeLast -match [regex]::Escape($fixtureDestinationId) -and $routeLast -match [regex]::Escape($fixtureMailboxId)
    }
    if ($routeReady) {
      $routeReady = $true
      break
    }
    Start-Sleep -Seconds 1
  }
  if (-not $routeReady) { throw "inbound route snapshot did not expose forwarding and mailbox IDs within bounded wait: $routeLast" }
  Wait-TcpPort -Port 11025
  Start-Sleep -Seconds 3

  if ($TwoAliasLoop) {
    $loopMessageId = "<dz23-forwarding-loop@fixture.test>"
    $loopProbe = & pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "probe-forwarding-e2e.ps1") -HostName "127.0.0.1" -Port 11025 -Recipient "inbox@example.test" -MessageId $loopMessageId | ConvertTo-Json -Compress
    if ($LASTEXITCODE -ne 0) { throw "two-alias loop SMTP probe failed" }
    $inboundContainer = "$ProjectName-inbound-1"
    $loopSpoolAfterFirstHop = $null
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
      $spoolJson = & docker exec $inboundContainer sh -c "if [ -f /var/lib/dz23/inbound-spool.json ]; then cat /var/lib/dz23/inbound-spool.json; else printf '[]'; fi" | Select-Object -Last 1
      try { $candidate = $spoolJson | ConvertFrom-Json } catch { $candidate = @() }
      $loopSpoolAfterFirstHop = @($candidate)
      $observedSecondHop = @($loopSpoolAfterFirstHop | Where-Object {
          $_.recipient -eq "next@example.test" -and
          -not [string]::IsNullOrWhiteSpace([string]$_.routeToken)
      })
      $originalHopRemaining = @($loopSpoolAfterFirstHop | Where-Object {
          $_.recipient -eq "inbox@example.test"
      })
      if ($observedSecondHop.Count -eq 1 -and $originalHopRemaining.Count -eq 0) { break }
      Start-Sleep -Seconds 1
    }
    $secondHop = @($loopSpoolAfterFirstHop | Where-Object {
        $_.recipient -eq "next@example.test" -and
        -not [string]::IsNullOrWhiteSpace([string]$_.routeToken)
    })
    if ($secondHop.Count -ne 1) { throw "two-alias loop did not create exactly one durable second-hop record with a route token: $($loopSpoolAfterFirstHop | ConvertTo-Json -Compress)" }
    $originalHopRemaining = @($loopSpoolAfterFirstHop | Where-Object { $_.recipient -eq "inbox@example.test" })
    if ($originalHopRemaining.Count -ne 0) { throw "two-alias loop restarted before the original hop was durably completed: $($loopSpoolAfterFirstHop | ConvertTo-Json -Compress)" }

    $inboundStartedBefore = docker inspect --format '{{.State.StartedAt}}' $inboundContainer
    Invoke-Compose @("restart", "inbound") | Out-Null
    Invoke-Compose @("up", "-d", "--wait", "inbound") | Out-Null
    $inboundStartedAfter = docker inspect --format '{{.State.StartedAt}}' $inboundContainer
    if ([string]::IsNullOrWhiteSpace($inboundStartedBefore) -or $inboundStartedBefore -eq $inboundStartedAfter) {
      throw "two-alias loop did not observe a real inbound process restart"
    }
    $finalLoopSpool = @()
    for ($attempt = 0; $attempt -lt 120; $attempt++) {
      $finalSpoolJson = & docker exec $inboundContainer sh -c "if [ -f /var/lib/dz23/inbound-spool.json ]; then cat /var/lib/dz23/inbound-spool.json; else printf '[]'; fi" | Select-Object -Last 1
      try { $parsedFinalSpool = $finalSpoolJson | ConvertFrom-Json } catch { $parsedFinalSpool = @() }
      $finalLoopSpool = if ($null -eq $parsedFinalSpool) { @() } else { @($parsedFinalSpool) }
      if ($finalLoopSpool.Count -eq 0) { break }
      Start-Sleep -Seconds 1
    }
    if ($finalLoopSpool.Count -ne 0) { throw "two-alias loop spool was not drained after process restart: $($finalLoopSpool | ConvertTo-Json -Compress)" }
    [pscustomobject]@{
      status = "PASS"
      twoAliasLoop = $true
      smtpProbe = $loopProbe
      spoolAfterFirstHop = $loopSpoolAfterFirstHop
      finalSpool = [pscustomobject]@{ remaining = $finalLoopSpool.Count }
      processRestarted = $true
      processStartedAtBefore = $inboundStartedBefore
      processStartedAtAfter = $inboundStartedAfter
    } | ConvertTo-Json -Depth 8 -Compress
    return
  }

  if ($ChaosMailboxFailure) {
    $chaosMessageId = "<dz23-forwarding-chaos@fixture.test>"
    # mail-web talks to the provisioned runtime on the private Compose network,
    # not to the compose Stalwart service used by the base fixture.
    $stalwartContainer = $restoreContainer
    $inboundContainer = "$ProjectName-inbound-1"
    $sinkContainer = "$ProjectName-forwarding-sink-1"
    $mailWebContainer = "$ProjectName-mail-web-1"
    & docker pause $stalwartContainer | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "chaos could not pause only the Stalwart container" }
    $chaosProbe = & pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "probe-forwarding-e2e.ps1") -HostName "127.0.0.1" -Port 11025 -Recipient "inbox@example.test" -MessageId $chaosMessageId | ConvertTo-Json -Compress
    if ($LASTEXITCODE -ne 0) { throw "chaos forwarding SMTP probe failed" }

    $spoolState = $null
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
      $spoolJson = & docker exec $inboundContainer sh -c "if [ -f /var/lib/dz23/inbound-spool.json ]; then cat /var/lib/dz23/inbound-spool.json; else printf '[]'; fi" | Select-Object -Last 1
      try { $candidate = $spoolJson | ConvertFrom-Json } catch { $candidate = @() }
      $spoolState = @($candidate)
      $partial = @($spoolState | Where-Object { $_.id -and (@($_.deliveredDestinationIds) -contains $fixtureDestinationId) })
      if ($partial.Count -eq 1) { break }
      Start-Sleep -Seconds 1
    }
    $partial = @($spoolState | Where-Object { $_.id -and (@($_.deliveredDestinationIds) -contains $fixtureDestinationId) })
    if ($partial.Count -ne 1) { throw "chaos probe did not persist exactly one spool record after forwarding success: $($spoolState | ConvertTo-Json -Compress)" }

    $chaosSinkCount = & docker exec $sinkContainer sh -c "grep -i -c 'message-id: <dz23-forwarding-chaos@fixture.test>' /var/lib/dz23-sink/messages.jsonl 2>/dev/null || true" | Select-Object -Last 1
    $chaosSink = [pscustomobject]@{ matchingRows = [int]$chaosSinkCount; exactlyOneMatchingRow = ([int]$chaosSinkCount -eq 1) }
    if (-not $chaosSink.exactlyOneMatchingRow) { throw "chaos forwarding was not delivered exactly once before mailbox recovery: $($chaosSink | ConvertTo-Json -Compress)" }

    & docker unpause $stalwartContainer | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "chaos could not unpause the Stalwart container" }
    $stalwartReady = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
      $state = docker inspect --format '{{.State.Status}}' $stalwartContainer 2>$null
      if ($state -eq "running") {
        try { Wait-TcpPort -Port $restoreHttpsPort; $stalwartReady = $true; break } catch { }
      }
      Start-Sleep -Seconds 1
    }
    if (-not $stalwartReady) { throw "Stalwart did not become healthy after chaos recovery" }
    $chaosMailbox = $null
    $chaosMailboxLastError = $null
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
      try {
        $mailboxOutput = & docker exec -e "E2E_MESSAGE_ID=$chaosMessageId" $mailWebContainer node /app/apps/web/scripts/verify-forwarding-mailbox-e2e.mjs | Select-Object -Last 1
        if ($LASTEXITCODE -ne 0) { throw "mailbox verification command failed" }
        $candidate = $mailboxOutput | ConvertFrom-Json
        if ($candidate.matchingMessages -gt 1) { throw "chaos mailbox contained duplicate matching messages: $($candidate | ConvertTo-Json -Compress)" }
        if ($candidate.exactlyOneMatchingMessage) { $chaosMailbox = $candidate; break }
        $chaosMailboxLastError = "chaos mailbox not populated yet: $($candidate | ConvertTo-Json -Compress)"
      } catch { $chaosMailboxLastError = $_.Exception.Message }
      Start-Sleep -Seconds 1
    }
    if (-not $chaosMailbox) { throw "chaos mailbox did not recover with exactly one message: $chaosMailboxLastError" }

    $finalSpoolRows = @()
    for ($attempt = 0; $attempt -lt 120; $attempt++) {
      $finalSpoolJson = & docker exec $inboundContainer sh -c "if [ -f /var/lib/dz23/inbound-spool.json ]; then cat /var/lib/dz23/inbound-spool.json; else printf '[]'; fi" | Select-Object -Last 1
      $parsedFinalSpool = $finalSpoolJson | ConvertFrom-Json
      $finalSpoolRows = if ($null -eq $parsedFinalSpool) { @() } else { @($parsedFinalSpool) }
      if ($finalSpoolRows.Count -eq 0) { break }
      Start-Sleep -Seconds 1
    }
    $finalSpool = [pscustomobject]@{ remaining = $finalSpoolRows.Count }
    if ($finalSpool.remaining -ne 0) { throw "chaos spool was not drained after mailbox recovery: $($finalSpool | ConvertTo-Json -Compress)" }

    [pscustomobject]@{
      status = "PASS"
      chaosMailboxFailure = $true
      smtpProbe = $chaosProbe
      spoolAfterForward = $spoolState
      forwarding = $chaosSink
      mailbox = $chaosMailbox
      finalSpool = $finalSpool
    } | ConvertTo-Json -Depth 8 -Compress
    return
  }

  $first = & pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "probe-forwarding-e2e.ps1") -HostName "127.0.0.1" -Port 11025 -Recipient "inbox@example.test" -IncludeSignedHeaders | ConvertTo-Json -Compress
  if ($LASTEXITCODE -ne 0) { throw "first forwarding SMTP probe failed" }
  $second = & pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "probe-forwarding-e2e.ps1") -HostName "127.0.0.1" -Port 11025 -Recipient "inbox@example.test" -MessageId "<dz23-forwarding-retry@fixture.test>" | ConvertTo-Json -Compress
  if ($LASTEXITCODE -ne 0) { throw "retry forwarding SMTP probe failed" }
  $invalidRecipient = & pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "probe-forwarding-e2e.ps1") -HostName "127.0.0.1" -Port 11025 -Recipient "missing@example.test" -ExpectRecipientRejected | ConvertTo-Json -Compress
  if ($LASTEXITCODE -ne 0 -or $invalidRecipient -notmatch "550|5\.1\.1") { throw "invalid forwarding recipient was not rejected: $invalidRecipient" }

  $sink = $null
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    $sinkJson = Invoke-Compose @("exec", "-T", "forwarding-sink", "node", "-e", "const fs=require('fs'); const p='/var/lib/dz23-sink/messages.jsonl'; const rows=fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split(/\n/).filter(Boolean).map(JSON.parse):[]; const matching=rows.filter(r=>/message-id:\s*<dz23-forwarding-e2e@fixture.test>/i.test(r.message)); const tenantId='$fixtureTeamId'; const pattern=new RegExp('^SRS0='+tenantId+'=\\d+=fixture-current=[A-Za-z0-9_-]+=[A-Za-z0-9_-]+(?:=[A-Za-z0-9_-]+)?@forward\\.test$','i'); const srs=matching.filter(r=>pattern.test(r.mailFrom||'')); const raw=matching[0]?.message||''; const preserved={from:/^from:\s*sender@origin\.test$/im.test(raw),replyTo:/^reply-to:\s*replies@origin\.test$/im.test(raw),dkim:/^dkim-signature:\s*v=1; d=origin\.test; s=fixture; bh=fixture-body$/im.test(raw),body:/fixture forwarding body/.test(raw)}; const arc={seal:/^arc-seal:/im.test(raw),messageSignature:/^arc-message-signature:/im.test(raw),authenticationResults:/^arc-authentication-results:/im.test(raw)}; console.log(JSON.stringify({capturedBytes:fs.existsSync(p)?fs.statSync(p).size:0,matchingRows:matching.length,exactlyOneMatchingRow:matching.length===1,srsEnvelopeRows:srs.length,exactlyOneSrsEnvelope:srs.length===1,mailFrom:matching[0]?.mailFrom||null,preserved,allSignedContentPreserved:Object.values(preserved).every(Boolean),arc,arcChainPresent:Object.values(arc).every(Boolean)}));") | Select-Object -Last 1
    $sink = $sinkJson | ConvertFrom-Json
    if ($sink.matchingRows -ge 1) { break }
    Start-Sleep -Seconds 1
  }
  if (-not $sink.exactlyOneMatchingRow) { throw "forwarding sink did not contain exactly one matching message: $($sink | ConvertTo-Json -Compress)" }
  if (-not $sink.exactlyOneSrsEnvelope) { throw "forwarding sink did not contain exactly one tenant-bound SRS envelope: $($sink | ConvertTo-Json -Compress)" }
  if (-not $sink.allSignedContentPreserved) { throw "forwarding sink did not preserve From, Reply-To, DKIM-Signature and body: $($sink | ConvertTo-Json -Compress)" }
  if (-not $sink.arcChainPresent) { throw "forwarding sink did not contain a complete ARC chain: $($sink | ConvertTo-Json -Compress)" }

  $revokeScript = "const {PrismaClient}=require('@prisma/client'); const db=new PrismaClient(); (async()=>{const before={alias:await db.alias.findFirst({where:{teamId:$fixtureTeamId,address:'inbox@example.test'},select:{address:true,enabled:true,destinations:{select:{destinationId:true}}}}),mailbox:await db.mailbox.findFirst({where:{teamId:$fixtureTeamId,address:'inbox@example.test'},select:{id:true,address:true,enabled:true}}),destination:await db.forwardingDestination.findUnique({where:{id:'$fixtureDestinationId'},select:{id:true,email:true,verifiedAt:true}})}; await db.forwardingDestination.delete({where:{id:'$fixtureDestinationId'}}); const after={destinationExists:Boolean(await db.forwardingDestination.findUnique({where:{id:'$fixtureDestinationId'},select:{id:true}})),aliasDestinationCount:await db.aliasDestination.count({where:{destinationId:'$fixtureDestinationId'}})}; console.log(JSON.stringify({revokedDestinationId:'$fixtureDestinationId',before,after}));})().finally(()=>db.`$disconnect());"
  $revokeOutput = Invoke-Compose @("run", "--rm", "mail-web", "node", "-e", $revokeScript) | Select-Object -Last 1
  $revoked = $revokeOutput | ConvertFrom-Json
  if ($revoked.revokedDestinationId -ne $fixtureDestinationId) { throw "forwarding destination revocation did not complete" }
  Start-Sleep -Seconds 3
  $revokedMessageId = "<dz23-forwarding-revoked@fixture.test>"
  $revokedProbe = & pwsh -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "probe-forwarding-e2e.ps1") -HostName "127.0.0.1" -Port 11025 -Recipient "inbox@example.test" -MessageId $revokedMessageId | ConvertTo-Json -Compress
  if ($LASTEXITCODE -ne 0) { throw "revoked forwarding SMTP probe failed" }
  $revokedSinkJson = Invoke-Compose @("exec", "-T", "forwarding-sink", "node", "-e", "const fs=require('fs'); const p='/var/lib/dz23-sink/messages.jsonl'; const rows=fs.existsSync(p)?fs.readFileSync(p,'utf8').trim().split(/\n/).filter(Boolean).map(JSON.parse):[]; const matching=rows.filter(r=>/message-id:\s*<dz23-forwarding-revoked@fixture.test>/i.test(r.message)); console.log(JSON.stringify({matchingRows:matching.length,noDeliveryAfterRevocation:matching.length===0}));") | Select-Object -Last 1
  $revokedSink = $revokedSinkJson | ConvertFrom-Json
  if (-not $revokedSink.noDeliveryAfterRevocation) { throw "revoked forwarding destination still received a message: $($revokedSink | ConvertTo-Json -Compress)" }

  $mailbox = $null
  $mailboxLastError = $null
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
      $mailboxOutput = Invoke-Compose @("run", "--rm", "mail-web", "node", "/app/apps/web/scripts/verify-forwarding-mailbox-e2e.mjs") | Select-Object -Last 1
      $candidate = $mailboxOutput | ConvertFrom-Json
      if ($candidate.matchingMessages -gt 1) {
        throw "Stalwart INBOX contained duplicate matching messages: $($candidate | ConvertTo-Json -Compress)"
      }
      if ($candidate.exactlyOneMatchingMessage) {
        $mailbox = $candidate
        break
      }
      $mailboxLastError = "mailbox not populated yet: $($candidate | ConvertTo-Json -Compress)"
    } catch {
      $mailboxLastError = $_.Exception.Message
    }
    Start-Sleep -Seconds 1
  }
  if (-not $mailbox) { throw "Stalwart INBOX did not contain exactly one matching message within the bounded wait: $mailboxLastError" }

  [pscustomobject]@{
    status = "PASS"
    smtpFirstProbe = $first
    smtpRetryProbe = $second
    invalidRecipientProbe = $invalidRecipient
    revocationProbe = $revokedProbe
    revocation = $revokedSink
    routeDb = $revoked
    forwarding = $sink
    mailbox = $mailbox
  } | ConvertTo-Json -Depth 8 -Compress
} finally {
  if (-not $preserveResources) { Remove-Resources }
  Remove-Item Env:DZ23_STALWART_BOOTSTRAP_PASSWORD,Env:DZ23_STALWART_USER_PASSWORD,Env:FORWARDING_STALWART_ADMIN_PASSWORD,Env:FORWARDING_LOOP_FIXTURE -ErrorAction SilentlyContinue
}
