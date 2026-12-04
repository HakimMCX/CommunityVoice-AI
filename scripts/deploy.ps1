# Deploys CommunityVoice AI: backend (SAM) + website (S3 + CloudFront).
#
# Before running:  aws sso login --profile cendekiawan
# Full deploy:     powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1
# Website only:    powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1 -FrontendOnly
#
# No AWS keys are used or saved. The API key written to config.json is NOT a
# secret (it is visible in the browser anyway) and config.json is git-ignored.
param(
    [string]$Profile = "cendekiawan",
    [string]$Stack = "communityvoice-ai",
    [string]$Region = "ap-southeast-5",
    [switch]$FrontendOnly
)

$ErrorActionPreference = "Continue"
$env:SAM_CLI_TELEMETRY = "0"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root

function Fail($message) {
    Write-Host ""
    Write-Host "DEPLOY FAILED: $message" -ForegroundColor Red
    Pop-Location
    exit 1
}

# 1. Backend -----------------------------------------------------------------
if (-not $FrontendOnly) {
    Write-Host "== 1/4 Building backend =="
    sam build
    if ($LASTEXITCODE -ne 0) { Fail "sam build" }

    Write-Host "== 2/4 Deploying AWS resources (CloudFormation) =="
    sam deploy --stack-name $Stack --region $Region --profile $Profile --resolve-s3 `
        --capabilities CAPABILITY_IAM --no-confirm-changeset --no-fail-on-empty-changeset
    if ($LASTEXITCODE -ne 0) { Fail "sam deploy" }
}

# 2. Read stack outputs ------------------------------------------------------
function Get-Output($key) {
    aws cloudformation describe-stacks --stack-name $Stack --region $Region --profile $Profile `
        --query "Stacks[0].Outputs[?OutputKey=='$key'].OutputValue" --output text
}
$apiUrl = Get-Output "ApiUrl"
$site = Get-Output "WebsiteUrl"
$bucket = Get-Output "BucketName"
$distribution = Get-Output "DistributionId"
$keyId = Get-Output "ApiKeyId"
if (-not $apiUrl -or -not $bucket) { Fail "could not read stack outputs (are you signed in?)" }

$apiKey = aws apigateway get-api-key --api-key $keyId --include-value --region $Region `
    --profile $Profile --query value --output text
if (-not $apiKey) { Fail "could not read the API key value" }

# 3. Write config.json (UTF-8 without BOM) -----------------------------------
Write-Host "== 3/4 Writing frontend/config.json =="
$config = @{ apiUrl = $apiUrl; apiKey = $apiKey } | ConvertTo-Json -Compress
[System.IO.File]::WriteAllText((Join-Path $root "frontend\config.json"), $config,
    (New-Object System.Text.UTF8Encoding($false)))

# 4. Upload website with correct content types, then refresh CloudFront ------
Write-Host "== 4/4 Uploading website =="
$types = [ordered]@{
    "*.html" = "text/html; charset=utf-8"
    "*.css"  = "text/css; charset=utf-8"
    "*.js"   = "application/javascript; charset=utf-8"
    "*.json" = "application/json; charset=utf-8"
    "*.svg"  = "image/svg+xml"
}
foreach ($pattern in $types.Keys) {
    aws s3 sync frontend "s3://$bucket" --delete --exclude "*" --include $pattern `
        --content-type $types[$pattern] --region $Region --profile $Profile --only-show-errors
    if ($LASTEXITCODE -ne 0) { Fail "upload of $pattern" }
}

aws cloudfront create-invalidation --distribution-id $distribution --paths "/*" `
    --profile $Profile --query "Invalidation.Id" --output text | Out-Null
if ($LASTEXITCODE -ne 0) { Fail "CloudFront cache refresh" }

Write-Host ""
Write-Host "DEPLOY OK" -ForegroundColor Green
Write-Host "Website: $site"
Write-Host "API:     $apiUrl"
Write-Host "(CloudFront can take 1-3 minutes to show the newest files.)"
Pop-Location
