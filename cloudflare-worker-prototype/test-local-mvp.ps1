$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$node = (Get-Command node).Source
$wrangler = Join-Path $PSScriptRoot "node_modules/wrangler/bin/wrangler.js"
$configName = if ($env:WORKER_TEST_CONFIG) { $env:WORKER_TEST_CONFIG } else { "wrangler.jsonc" }
$config = Join-Path $PSScriptRoot $configName
$dbName = if ($env:WORKER_TEST_DATABASE) { $env:WORKER_TEST_DATABASE } else { "anathel-mvp-local" }
$stateName = if ($env:WORKER_TEST_STATE) { $env:WORKER_TEST_STATE } else { ".wrangler/phase1c-state" }
$state = Join-Path $PSScriptRoot $stateName
$configStateName = if ($env:WORKER_TEST_WRANGLER_HOME) { $env:WORKER_TEST_WRANGLER_HOME } else { ".wrangler/phase1c-config" }
$env:XDG_CONFIG_HOME = Join-Path $PSScriptRoot $configStateName
$dataName = if ($env:WORKER_TEST_DATA) { $env:WORKER_TEST_DATA } else { ".wrangler/phase1c-test-data" }
$dataDir = Join-Path $PSScriptRoot $dataName
$devVarsName = if ($env:WORKER_TEST_DEV_VARS) { $env:WORKER_TEST_DEV_VARS } else { ".dev.vars" }
$devVars = Join-Path $PSScriptRoot $devVarsName
$logPrefix = if ($env:WORKER_TEST_LOG_PREFIX) { $env:WORKER_TEST_LOG_PREFIX } else { ".wrangler/phase1c-worker" }
$stdout = Join-Path $PSScriptRoot "$logPrefix.stdout.log"
$stderr = Join-Path $PSScriptRoot "$logPrefix.stderr.log"
$worker = $null
$priorWorkerLogs = @()
$workerTestUrl = if ($env:WORKER_TEST_URL) { $env:WORKER_TEST_URL } else { "http://127.0.0.1:8787" }

function New-LocalSecret {
  $randomBytes = New-Object byte[] 32
  $randomGenerator = [Security.Cryptography.RandomNumberGenerator]::Create()
  $randomGenerator.GetBytes($randomBytes)
  $randomGenerator.Dispose()
  return [Convert]::ToBase64String($randomBytes)
}

function Invoke-WranglerLocal {
  param([string[]]$Arguments)
  & $node $wrangler @Arguments
  if ($LASTEXITCODE -ne 0) { throw "Wrangler local command failed with exit code $LASTEXITCODE." }
}

function Stop-LocalWorker {
  if ($script:worker -and -not $script:worker.HasExited) {
    & taskkill.exe /PID $script:worker.Id /T /F | Out-Null
    $script:worker.WaitForExit(10000) | Out-Null
    $script:worker = $null
  }
}

function Start-LocalWorker {
  $script:worker = Start-Process -FilePath $node `
    -ArgumentList @($wrangler, "dev", "--local", "--ip", "127.0.0.1", "--port", "8787", "--config", $config, "--persist-to", $state, "--env-file", $devVars) `
    -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $stdout -RedirectStandardError $stderr

  for ($attempt = 0; $attempt -lt 45; $attempt++) {
    if ($script:worker.HasExited) {
      $workerError = if (Test-Path -LiteralPath $stderr) { Get-Content -LiteralPath $stderr -Raw } else { "" }
      throw "Local Worker exited during startup. $workerError"
    }
    try {
      $health = Invoke-RestMethod -Uri "$workerTestUrl/health" -TimeoutSec 2
      if ($health.persistence -eq "d1+r2") { return }
    } catch {}
    Start-Sleep -Milliseconds 500
  }
  throw "Local Worker did not become healthy. Check the local Wrangler logs under .wrangler/."
}

try {
  if (-not (Test-Path -LiteralPath $devVars)) {
    @(
      "JWT_SECRET=$(New-LocalSecret)"
      "JWT_REFRESH_SECRET=$(New-LocalSecret)"
      "ASSET_URL_SECRET=$(New-LocalSecret)"
      "RATE_LIMIT_SECRET=$(New-LocalSecret)"
      "AUTH_RATE_LIMIT=100"
    ) | Set-Content -LiteralPath $devVars -Encoding utf8
  }

  $secretNames = Get-Content -LiteralPath $devVars | Where-Object { $_ -match '^\s*[A-Za-z_][A-Za-z0-9_]*\s*=' } | ForEach-Object { ($_ -split '=', 2)[0].Trim() }
  foreach ($required in @("JWT_SECRET", "JWT_REFRESH_SECRET", "ASSET_URL_SECRET", "RATE_LIMIT_SECRET")) {
    if ($required -notin $secretNames) { throw "Local .dev.vars is missing $required; add a local test-only value and rerun." }
  }

  $portOwner = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
  if ($portOwner) { throw "Port 8787 is already in use; stop that local process before running the isolated persistence test." }

  if ($env:WORKER_TEST_APPLY_SQL_FILES -eq "true") {
    Invoke-WranglerLocal @("d1", "execute", $dbName, "--local", "--config", $config, "--persist-to", $state, "--command", "DROP TABLE IF EXISTS d1_migrations")
    $migrationFiles = Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot "migrations") -Filter "*.sql" | Sort-Object Name
    foreach ($migration in $migrationFiles) {
      Invoke-WranglerLocal @("d1", "execute", $dbName, "--local", "--config", $config, "--persist-to", $state, "--file", $migration.FullName)
    }
  } else {
    Invoke-WranglerLocal @("d1", "migrations", "apply", $dbName, "--local", "--config", $config, "--persist-to", $state)
  }
  Start-LocalWorker

  $env:WORKER_TEST_URL = $workerTestUrl
  $env:WORKER_TEST_DATA_DIR = $dataDir
  & $node (Join-Path $PSScriptRoot "test-local.mjs")
  if ($LASTEXITCODE -ne 0) { throw "Local D1/R2 integration phase failed with exit code $LASTEXITCODE." }

  Stop-LocalWorker
  $priorWorkerLogs = @($stdout, $stderr) | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { Get-Content -LiteralPath $_ -Raw }
  if ($env:WORKER_TEST_CLEAR_RATE_LIMITS -eq "true") {
    Invoke-WranglerLocal @("d1", "execute", $dbName, "--local", "--config", $config, "--persist-to", $state, "--command", "DELETE FROM auth_rate_limits")
  }
  Start-LocalWorker

  & $node (Join-Path $PSScriptRoot "test-persistence-after-restart.mjs")
  if ($LASTEXITCODE -ne 0) { throw "Persistence-after-restart phase failed with exit code $LASTEXITCODE." }
  Stop-LocalWorker

  $workerLogs = @($priorWorkerLogs) + @(@($stdout, $stderr) | Where-Object { Test-Path -LiteralPath $_ } | ForEach-Object { Get-Content -LiteralPath $_ -Raw })
  $workerLogText = $workerLogs -join "`n"
  $localSecrets = Get-Content -LiteralPath $devVars | ForEach-Object {
    if ($_ -match '^(?:JWT_SECRET|JWT_REFRESH_SECRET|ASSET_URL_SECRET|RATE_LIMIT_SECRET)=(.+)$') { $Matches[1] }
  } | Where-Object { $_ }
  foreach ($secret in $localSecrets) {
    if ($workerLogText.Contains($secret)) { throw "A configured local signing secret appeared in the Worker test logs." }
  }
  if ($workerLogText -match 'Local-Worker-\d{5}|Bearer\s+[A-Za-z0-9._-]{24,}') {
    throw "A synthetic password or bearer token appeared in the Worker test logs."
  }
  foreach ($event in @("security_event", "auth.login", "authorization.denied", "request.rate_limited")) {
    if (-not $workerLogText.Contains($event)) { throw "Expected structured security event '$event' was not written by the Worker." }
  }
  Write-Output "Security log scan passed: test passwords, bearer tokens and signing secrets were absent from Worker logs."
  Write-Output "Structured security events passed: login, authorization denial and rate limiting were recorded without request data."

  $manifestPath = Join-Path $dataDir "manifest.json"
  $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  foreach ($userId in @($manifest.owner.id, $manifest.other.id)) {
    if ($userId -notmatch '^[0-9a-fA-F-]{36}$') { throw "Refusing cleanup for unexpected synthetic user ID." }
  }
  $guestOrderIds = @($manifest.guestOrderIds | Where-Object { $_ })
  foreach ($guestOrderId in $guestOrderIds) { if ($guestOrderId -notmatch '^[0-9a-fA-F-]{36}$') { throw "Refusing cleanup for unexpected synthetic guest order ID." } }
  $cleanupSqlPath = Join-Path $dataDir "cleanup.sql"
  $cleanupSql = @("DELETE FROM orders WHERE user_id IN ('$($manifest.owner.id)', '$($manifest.other.id)');")
  if ($guestOrderIds.Count -gt 0) { $cleanupSql += "DELETE FROM orders WHERE id IN ('$($guestOrderIds -join "','")');" }
  $cleanupSql += "DELETE FROM users WHERE id IN ('$($manifest.owner.id)', '$($manifest.other.id)');"
  if ($env:WORKER_TEST_CLEAR_RATE_LIMITS -eq "true") { $cleanupSql += "DELETE FROM auth_rate_limits;" }
  $cleanupSql | Set-Content -LiteralPath $cleanupSqlPath -Encoding utf8
  Invoke-WranglerLocal @("d1", "execute", $dbName, "--local", "--config", $config, "--persist-to", $state, "--file", $cleanupSqlPath)
  Remove-Item -LiteralPath $manifestPath -Force
  Remove-Item -LiteralPath $cleanupSqlPath -Force

  Write-Output "RESULT: local Wrangler/workerd + D1 + R2 account/preferences/password, avatar, order, simulated payment, project/asset/design CRUD, isolation and restart persistence all passed. Synthetic test rows and R2 files were cleaned from the dedicated local state."
} catch {
  $testFailure = $_
  $manifestPath = Join-Path $dataDir "manifest.json"
  if (Test-Path -LiteralPath $manifestPath) {
    try {
      if ($env:WORKER_TEST_APPLY_SQL_FILES -eq "true") {
        Stop-LocalWorker
        Invoke-WranglerLocal @("d1", "execute", $dbName, "--local", "--config", $config, "--persist-to", $state, "--command", "DELETE FROM auth_rate_limits")
      }
      if (-not $script:worker -or $script:worker.HasExited) { Start-LocalWorker }
      $env:WORKER_TEST_URL = $workerTestUrl
      $env:WORKER_TEST_DATA_DIR = $dataDir
      & $node (Join-Path $PSScriptRoot "cleanup-local-test.mjs")
      if ($LASTEXITCODE -ne 0) { throw "Synthetic R2 record cleanup script failed." }
    } catch {
      Write-Warning "API cleanup could not complete: $($_.Exception.Message)"
    } finally {
      Stop-LocalWorker
    }

    try {
      $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
      $ids = @($manifest.owner.id, $manifest.other.id)
      foreach ($id in $ids) {
        if ($id -notmatch '^[0-9a-fA-F-]{36}$') { throw "Refusing cleanup for unexpected synthetic user ID." }
      }
      $failureCleanupSql = Join-Path $dataDir "failure-cleanup.sql"
      $guestOrderIds = @($manifest.guestOrderIds | Where-Object { $_ })
      foreach ($guestOrderId in $guestOrderIds) { if ($guestOrderId -notmatch '^[0-9a-fA-F-]{36}$') { throw "Refusing cleanup for unexpected synthetic guest order ID." } }
      $failureSql = @("DELETE FROM orders WHERE user_id IN ('$($ids[0])', '$($ids[1])');")
      if ($guestOrderIds.Count -gt 0) { $failureSql += "DELETE FROM orders WHERE id IN ('$($guestOrderIds -join "','")');" }
      $failureSql += "DELETE FROM users WHERE id IN ('$($ids[0])', '$($ids[1])');"
      $failureSql | Set-Content -LiteralPath $failureCleanupSql -Encoding utf8
      Invoke-WranglerLocal @("d1", "execute", $dbName, "--local", "--config", $config, "--persist-to", $state, "--file", $failureCleanupSql)
      Remove-Item -LiteralPath $failureCleanupSql -Force
      Remove-Item -LiteralPath $manifestPath -Force
    } catch {
      Write-Warning "Synthetic D1 cleanup could not complete: $($_.Exception.Message)"
    }
  }
  throw $testFailure
} finally {
  Stop-LocalWorker
  Remove-Item Env:WORKER_TEST_URL -ErrorAction SilentlyContinue
  Remove-Item Env:WORKER_TEST_DATA_DIR -ErrorAction SilentlyContinue
}
