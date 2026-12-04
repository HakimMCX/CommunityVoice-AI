# Deploys CommunityVoice AI: backend (SAM) + website (S3 + CloudFront).
#
# From your computer (SSO):
#   aws sso login --profile cendekiawan
#   powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1                # backend + website
#   powershell -ExecutionPolicy Bypass -File scripts\deploy.ps1 -FrontendOnly  # website only
#
# From GitHub Actions (.github/workflows/deploy.yml), with no profile:
#   ./scripts/deploy.ps1 -Profile "" -S3Bucket <bucket> -ApiKey <value>
#
# No AWS keys are used or saved. The API key written to config.json is NOT a
# secret (it is visible in the browser anyway) and config.json is git-ignored.
param(
    [string]$Profile = "cendekiawan",   # "" = use the credentials already signed in (GitHub)
    [string]$Stack = "communityvoice-ai",
    [string]$Region = "ap-southeast-5",
    [string]$S3Bucket = "",             # "" = let SAM pick its own bucket
    [string]$ApiKey = "",               # "" = read the key value from API Gateway
    [switch]$FrontendOnly
)

$ErrorActionPreference = "Continue"
$env:SAM_CLI_TELEMETRY = "0"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root

# Options added to every aws / sam command.
$common = @("--region", $Region)
if ($Profile) { $common += @("--profile", $Profile) }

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
    # @(...) keeps this a list even with one item (PowerShell would otherwise turn it into a string).
    $bucketArgs = @(if ($S3Bucket) { "--s3-bucket"; $S3Bucket } else { "--resolve-s3" })
    sam deploy --stack-name $Stack @common @bucketArgs `
        --capabilities CAPABILITY_IAM --no-confirm-changeset --no-fail-on-empty-changeset
    if ($LASTEXITCODE -ne 0) { Fail "sam deploy" }
}

# 2. Read stack outputs ------------------------------------------------------
function Get-Output($key) {
    aws cloudformation describe-stacks --stack-name $Stack @common `
        --query "Stacks[0].Outputs[?OutputKey=='$key'].OutputValue" --output text
}
$apiUrl = Get-Output "ApiUrl"
$site = Get-Output "WebsiteUrl"
$bucket = Get-Output "BucketName"
$distribution = Get-Output "DistributionId"
if (-not $apiUrl -or -not $bucket) { Fail "could not read stack outputs (are you signed in?)" }

if (-not $ApiKey) {
    $keyId = Get-Output "ApiKeyId"
    $ApiKey = aws apigateway get-api-key --api-key $keyId --include-value @common --query value --output text
}
if (-not $ApiKey) { Fail "could not read the API key value" }

# 3. Write config.json (UTF-8 without BOM) -----------------------------------
Write-Host "== 3/4 Writing frontend/config.json =="
$config = @{ apiUrl = $apiUrl; apiKey = $ApiKey } | ConvertTo-Json -Compress
$configPath = Join-Path (Join-Path $root "frontend") "config.json"
[System.IO.File]::WriteAllText($configPath, $config, (New-Object System.Text.UTF8Encoding($false)))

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
        --content-type $types[$pattern] @common --only-show-errors
    if ($LASTEXITCODE -ne 0) { Fail "upload of $pattern" }
}

aws cloudfront create-invalidation --distribution-id $distribution --paths "/*" `
    @common --query "Invalidation.Id" --output text | Out-Null
if ($LASTEXITCODE -ne 0) { Fail "CloudFront cache refresh" }

Write-Host ""
Write-Host "DEPLOY OK" -ForegroundColor Green
Write-Host "Website: $site"
Write-Host "API:     $apiUrl"
Write-Host "(CloudFront can take 1-3 minutes to show the newest files.)"
Pop-Location
