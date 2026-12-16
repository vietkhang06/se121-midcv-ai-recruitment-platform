param(
    [ValidateSet('A','B','C','C_OCR','D','E','F','EARLY','STABLE','LIVE3','RESCORE')][string]$Group,
    [string]$OutputRoot = (Join-Path $env:TEMP 'midcv-qa'),
    [switch]$FromEnvironment
)

$ErrorActionPreference = 'Stop'
$Project = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if ($FromEnvironment) {
    if ($Group -notin @('STABLE','LIVE3','RESCORE')) { throw 'Use STABLE, LIVE3 or RESCORE' }
    $keys = @('API_URL','HR_A_EMAIL','HR_A_PASSWORD','HR_A_JOB_ID','HR_A_APPLICATION_ID')
    if ($Group -ne 'LIVE3') { $keys += @('CANDIDATE_EMAIL','CANDIDATE_PASSWORD','CV_ID') }
    $keys += 'WEB_URL'
    if ($Group -ne 'RESCORE') { $keys += @('DEMO_EMAIL','DEMO_PASSWORD','GITHUB_APP') }
    if ($Group -eq 'STABLE') { $keys += 'FRESH_JOB_ID' }
    foreach ($key in $keys) {
        if (![Environment]::GetEnvironmentVariable("MIDCV_E2E_$key")) { throw "Missing MIDCV_E2E_$key" }
    }
    foreach ($key in ($keys | Where-Object { $_ -like '*_URL' })) {
        $uri = [uri][Environment]::GetEnvironmentVariable("MIDCV_E2E_$key")
        if (!$uri.IsLoopback) { throw 'Local QA only' }
    }
} else {
$Private = 'D:\Personal\Downloads\SE121_GK_15_TASKS_20261216'
$Pipeline = 'D:\Personal\Downloads\SE121_GK_17_TASKS_RUN_20261216\pipeline_qa_private.json'
foreach ($path in @($Pipeline, "$Private\tenant_b_private.json", "$Private\hr_pagination_private.json",
    "$Project\docs\handoff\gk-h4-provisional\pilot_backend_pair_raw.json")) {
    if (-not (Test-Path -LiteralPath $path)) { throw "Missing QA input: $path" }
}
. "$Project\scripts\Import-MidcvEnv.ps1" -EnvFile "$Project\.env" -PreserveExistingEnvironment | Out-Null
$qa = Get-Content $Pipeline -Raw | ConvertFrom-Json
$tenantB = Get-Content "$Private\tenant_b_private.json" -Raw | ConvertFrom-Json
$pair = Get-Content "$Project\docs\handoff\gk-h4-provisional\pilot_backend_pair_raw.json" -Raw | ConvertFrom-Json
$pagination = Get-Content "$Private\hr_pagination_private.json" -Raw | ConvertFrom-Json

$env:MIDCV_E2E_WEB_URL = 'http://localhost:3000'
$env:MIDCV_E2E_API_URL = 'http://localhost:8080'
if ($env:MIDCV_QA_BACKEND_PORT) { $env:MIDCV_E2E_API_URL = "http://localhost:$env:MIDCV_QA_BACKEND_PORT" }
$env:MIDCV_E2E_HR_A_EMAIL = $qa.hr_email
$env:MIDCV_E2E_HR_A_PASSWORD = $qa.hr_password
$env:MIDCV_E2E_HR_B_EMAIL = $tenantB.hr_email
$env:MIDCV_E2E_HR_B_PASSWORD = $tenantB.hr_password
$env:MIDCV_E2E_CANDIDATE_EMAIL = $qa.candidate_email
$env:MIDCV_E2E_CANDIDATE_PASSWORD = $qa.candidate_password
$env:MIDCV_E2E_CANDIDATE_B_EMAIL = $tenantB.candidate_email
$env:MIDCV_E2E_CANDIDATE_B_PASSWORD = $tenantB.candidate_password
$env:MIDCV_E2E_ADMIN_EMAIL = $env:ADMIN_INITIAL_EMAIL
$env:MIDCV_E2E_ADMIN_PASSWORD = $env:ADMIN_INITIAL_PASSWORD
$env:MIDCV_E2E_CV_ID = $pair.cv_id
$env:MIDCV_E2E_HR_A_APPLICATION_ID = $pair.application_id
$env:MIDCV_E2E_HR_A_JOB_ID = $pair.job_id
$env:MIDCV_E2E_PAGINATION_JOB_ID = $pagination.job_id

if ($Group -in @('C', 'C_OCR')) {
    $env:MIDCV_E2E_CANDIDATE_EMAIL = $tenantB.candidate_email
    $env:MIDCV_E2E_CANDIDATE_PASSWORD = $tenantB.candidate_password
    $env:MIDCV_E2E_CV_PIPELINE = '1'
    $env:MIDCV_E2E_CV_PIPELINE_JOB_ID = $pair.job_id
}
if ($Group -eq 'C_OCR') { $env:MIDCV_E2E_OCR_CORRECTION = '1' }
if ($Group -in @('F','STABLE','EARLY')) {
    $authBody = @{ email = $qa.hr_email; password = $qa.hr_password } | ConvertTo-Json
    $auth = Invoke-RestMethod -Uri "$env:MIDCV_E2E_API_URL/api/v1/auth/login" -Method Post -ContentType 'application/json' -Body $authBody
    $jobs = Invoke-RestMethod -Uri "$env:MIDCV_E2E_API_URL/api/v1/recruiter/jobs?page=0&size=100" -Headers @{ Authorization = "Bearer $($auth.data.accessToken)" }
    $fresh = $jobs.data.content | Where-Object { $_.title -like 'GK UI QA*' -and $_.status -eq 'PUBLISHED' } | Select-Object -First 1
    if (-not $fresh) { throw 'A published GK UI QA job is required for the screen matrix.' }
    $env:MIDCV_E2E_FRESH_JOB_ID = $fresh.id
}

if ($Group -in @('LIVE3','STABLE','EARLY') -and !$env:MIDCV_E2E_DEMO_EMAIL) {
    $demo = Import-Clixml "$Private\demo_hr_private.xml"
    $env:MIDCV_E2E_DEMO_EMAIL = $demo.UserName
    $env:MIDCV_E2E_DEMO_PASSWORD = $demo.GetNetworkCredential().Password
    $env:MIDCV_E2E_GITHUB_APP = '84e02dbb-a09d-4d86-bc77-0ab9db50d7cb'
}
}
$specs = switch ($Group) {
    'A' { @('gk-1113-hr-onboarding-live.spec.ts', 'gk-auth-reset-live.spec.ts', 'gk-oauth-start-cancel-live.spec.ts') }
    'B' { @('gk-1113-job-catalog-live.spec.ts', 'gk-job-edit-filter-live.spec.ts', 'gk-job-negative-live.spec.ts') }
    'C' { @('fullstack-cv-pipeline-live.spec.ts', 'gk-ocr-review-ui-live.spec.ts', 'gk-1113-ui-accessibility.spec.ts') }
    'C_OCR' { @('fullstack-cv-pipeline-live.spec.ts', 'gk-ocr-review-ui-live.spec.ts') }
    'D' { @('gk-failure-recovery-live.spec.ts', 'gk-snapshot-rescore-live.spec.ts', 'multi-browser-data-flow.spec.ts') }
    'E' { @('gk-hr-pagination-live.spec.ts', 'gk-match-inspection-live.spec.ts', 'gk-h4-fe-current-pilot-live.spec.ts', 'gk-1113-hr-decision-live.spec.ts') }
    'F' { @('gk-security-object-live.spec.ts', 'gk-1113-live-screen-matrix.spec.ts') }
    'LIVE3' { @('e2e-stabilization.spec.ts') }
    'RESCORE' { @('gk-snapshot-rescore-live.spec.ts') }
    'STABLE' { @('e2e-stabilization.spec.ts') }
    'EARLY' { @('cv-card-metadata.spec.ts', 'cv-uploaded-review-save.spec.ts', 'cv-upload-error-mapping.spec.ts',
        'cv-versioning.spec.ts', 'application-workflow.spec.ts', 'quick-apply-ai-eligibility.spec.ts',
        'submitted-cv-viewer.spec.ts', 'recruiter-application-detail.spec.ts', 'e2e-stabilization.spec.ts') }
}

if ($Group -eq 'STABLE' -and -not $PSBoundParameters.ContainsKey('OutputRoot')) {
    $OutputRoot = Join-Path $OutputRoot 'retest'
}
$groupDir = Join-Path $OutputRoot "group_$Group"
New-Item -ItemType Directory -Path $groupDir -Force | Out-Null
$env:PLAYWRIGHT_JSON_OUTPUT_FILE = Join-Path $groupDir 'results.json'
$env:MIDCV_E2E_SCREENSHOT_DIR = Join-Path $groupDir 'screens'
Set-Location "$Project\frontend"
$arguments = @('playwright', 'test') + ($specs | ForEach-Object { "e2e/$_" }) + @('--reporter=list,json', '--output', (Join-Path $groupDir 'artifacts'))
if ($Group -eq 'C_OCR') { $arguments += @('--grep', 'W3-AI-01|GK-E2E-03') }
if ($Group -eq 'STABLE') { $arguments += @('--workers=1','--timeout=60000','--trace=off') }
if ($Group -eq 'RESCORE') { $arguments += '--trace=off' }
if ($Group -eq 'LIVE3') { $arguments += @('--grep','(03|16|17):','--trace=off','--timeout=60000') }
Remove-Item Env:FORCE_COLOR -ErrorAction SilentlyContinue
$ErrorActionPreference = 'Continue'
& npx @arguments 2>&1 | Tee-Object -FilePath (Join-Path $groupDir 'run.log')
$exit = $LASTEXITCODE
Write-Output "GROUP_$Group EXIT=$exit JSON=$env:PLAYWRIGHT_JSON_OUTPUT_FILE"
exit $exit
