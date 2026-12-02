param(
    [string[]] $CandidateEmails = @(),
    [switch] $Apply,
    [switch] $Revert
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path 'docker-compose.yml') -or -not (Test-Path 'backend/pom.xml')) {
    throw 'Chay tu thu muc goc ai-recruitment-platform tren may dev.'
}
if (-not $Revert -and $CandidateEmails.Count -eq 0) {
    throw 'Truyen -CandidateEmails voi email dang nhap cua cac Candidate demo.'
}
$candidates = @($CandidateEmails | ForEach-Object { $_.Trim().ToLowerInvariant() })
foreach ($email in $candidates) {
    if ($email -notmatch '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$') { throw 'Email Candidate khong hop le.' }
}
$operation = if ($Revert) { 'revert' } else { 'grant' }
$reverting = if ($Revert) { 'on' } else { 'off' }
$applyValue = if ($Apply) { 'on' } else { 'off' }
$sqlPath = Join-Path $PSScriptRoot 'midcv_demo_access.sql'
$compose = @('compose','exec','-T','postgres','psql','-X','-U','postgres','-d','airecruit_db',
    '-v',"candidate_emails=$($candidates -join ',')",'-v',"operation=$operation",'-v',"apply=$applyValue",'-v',"reverting=$reverting")
$previousEncoding = $OutputEncoding
try {
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    Get-Content -Raw -Encoding UTF8 -LiteralPath $sqlPath | docker @compose
    if ($LASTEXITCODE -ne 0) { throw 'Lenh SQL that bai. Xem thong bao PostgreSQL o tren.' }
} finally {
    $OutputEncoding = $previousEncoding
}
if ($Apply) { Write-Host 'Da luu thay doi tren PostgreSQL dev.' }
else { Write-Host 'Chay thu thanh cong. Giao dich da rollback.' }
