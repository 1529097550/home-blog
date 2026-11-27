# ============================================================
#  给所有 HTML 里的 CSS/JS 引用加上版本号，强制浏览器拿新版
#  用法：在项目根目录执行  powershell -File bump.ps1
# ============================================================

$ErrorActionPreference = "Stop"
$v = Get-Date -Format "yyyyMMddHHmmss"
Write-Host "版本号: $v" -ForegroundColor Cyan

$count = 0
Get-ChildItem -Path $PSScriptRoot -Filter "*.html" -File | ForEach-Object {
    $raw = [System.IO.File]::ReadAllText($_.FullName, [System.Text.Encoding]::UTF8)
    $new = $raw -replace '/assets/style\.css(\?v=\d+)?', "/assets/style.css?v=$v"
    $new = $new -replace '/assets/app\.js(\?v=\d+)?',  "/assets/app.js?v=$v"
    if ($new -ne $raw) {
        [System.IO.File]::WriteAllText($_.FullName, $new, (New-Object System.Text.UTF8Encoding($false)))
        Write-Host "  更新 $($_.Name)" -ForegroundColor Green
        $count++
    }
}

Write-Host ""
Write-Host "完成，共处理 $count 个文件。建议接着执行：" -ForegroundColor Cyan
Write-Host "  git add -A; git commit -m 'chore: 更新资源版本号'; git push"
