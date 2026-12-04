# Quick check that the live website serves every file (after a deploy).
# Usage: powershell -ExecutionPolicy Bypass -File scripts\check-live.ps1
param([string]$Site = "https://dq30yxg691hi1.cloudfront.net")

$paths = "/", "/builder.html", "/examples.html", "/how-it-works.html", "/css/styles.css",
         "/js/theme.js", "/js/i18n.js", "/js/api.js", "/js/builder.js", "/config.json"
foreach ($p in $paths) {
    & curl.exe -s -o NUL -w "$p  HTTP %{http_code}  %{content_type}`n" "$Site$p"
}

Write-Host ""
Write-Host "Theme switch on Report Builder page:"
(& curl.exe -s "$Site/builder.html") | Select-String -SimpleMatch "data-set-theme", "js/theme.js"
Write-Host ""
Write-Host "Description box example text (EN first, then BM):"
(& curl.exe -s "$Site/js/i18n.js") | Select-String -SimpleMatch "descPlaceholder"
