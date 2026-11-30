$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$resultDirectory = Join-Path $projectRoot 'Backend/build/test-results/test'
$evidenceDirectory = Join-Path $projectRoot 'documentacion/pruebas/evidencias'
New-Item -ItemType Directory -Force -Path $evidenceDirectory | Out-Null
$cases = @()
$suites = @()
foreach ($file in Get-ChildItem -LiteralPath $resultDirectory -Filter 'TEST-*.xml') {
    [xml]$document = Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8
    $suite = $document.testsuite
    $suites += [pscustomobject]@{ name = $suite.name; tests = [int]$suite.tests; skipped = [int]$suite.skipped; failures = [int]$suite.failures; errors = [int]$suite.errors; seconds = [double]::Parse($suite.time, [cultureinfo]::InvariantCulture); timestamp = $suite.timestamp }
    foreach ($test in $suite.testcase) {
        $state = if ($test.SelectSingleNode('skipped')) { 'OMITIDA' } elseif ($test.SelectSingleNode('failure') -or $test.SelectSingleNode('error')) { 'FALLIDA' } else { 'APROBADA' }
        $cases += [pscustomobject]@{ suite = $suite.name; name = $test.name; state = $state; seconds = $test.time; source = $file.Name }
    }
}
if ($suites.Count -eq 0) { throw 'No existen resultados JUnit del backend.' }
# Se conservan resultados y nombres; no se copian stdout, cabeceras, secretos ni trazas.
$oracleCases = @($cases | Where-Object { $_.suite -match 'Oracle|PracticasApplicationTests' -and $_.state -ne 'OMITIDA' })
$scope = if ($oracleCases.Count -gt 0) { 'Incluye pruebas ejecutadas con Oracle real. Las de flujo usan rollback; las de concurrencia y HTTP limpian únicamente sus fixtures por ID. Las secuencias Oracle avanzan.' } else { 'Pruebas habilitadas sin conexión Oracle; las pruebas Oracle requieren activación explícita.' }
$result = [pscustomobject]@{ collectedAt = (Get-Date).ToUniversalTime().ToString('o'); command = 'gradlew.bat test --rerun-tasks --no-daemon'; scope = $scope; oracleExecuted = $oracleCases.Count; suites = $suites; cases = $cases }
$result | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $evidenceDirectory 'backend-resultados.json') -Encoding UTF8
Write-Output "$($cases.Count) casos de backend recopilados."
