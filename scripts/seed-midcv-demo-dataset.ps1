[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$envFile = Join-Path $repoRoot '.env'

if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
            $idx = $line.IndexOf('=')
            $k = $line.Substring(0, $idx).Trim()
            $v = $line.Substring($idx + 1).Trim().Trim('"').Trim("'")
            if (-not [Environment]::GetEnvironmentVariable($k, 'Process')) {
                [Environment]::SetEnvironmentVariable($k, $v, 'Process')
            }
        }
    }
}

if ([string]::IsNullOrWhiteSpace($env:MIDCV_DEMO_HR_PASSWORD)) {
    $sec = Read-Host 'Nhap mat khau chung cho 5 tai khoan HR demo (MIDCV_DEMO_HR_PASSWORD)' -AsSecureString
    $ptr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try {
        $env:MIDCV_DEMO_HR_PASSWORD = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
}

if ([string]::IsNullOrWhiteSpace($env:MIDCV_DEMO_HR_PASSWORD)) {
    throw 'MIDCV_DEMO_HR_PASSWORD is required.'
}

$pom = Join-Path $repoRoot 'backend\pom.xml'
& mvn -f $pom spring-boot:run '-Dspring-boot.run.arguments=--spring.main.web-application-type=none --midcv.demo-seed.enabled=true --midcv.demo-seed.exit-after=true'
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
