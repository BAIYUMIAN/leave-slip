# 从 assets 目录生成导出用的内联图片数据（js/assets-inline.js）
# 用法：pwsh -File tools/build-assets.ps1
#   更换 assets 里的头像或图标后必须重跑一次，否则导出的图片里图片位置会空白。
param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot)
)

$assetsDir = Join-Path $Root 'assets'
$outFile = Join-Path $Root 'js\assets-inline.js'

if (-not (Test-Path -LiteralPath $assetsDir)) {
  throw "找不到 assets 目录：$assetsDir"
}

$entries = @()
Get-ChildItem -LiteralPath $assetsDir -File |
  Where-Object { $_.Extension -match '^\.(png|jpe?g|gif)$' } |
  Sort-Object Name |
  ForEach-Object {
    $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($_.FullName))
    $mime = switch -Regex ($_.Extension) {
      '^\.png$' { 'image/png' }
      '^\.jpe?g$' { 'image/jpeg' }
      '^\.gif$' { 'image/gif' }
    }
    $entries += "  '$($_.Name)': 'data:$mime;base64,$b64'"
  }

if (-not $entries) {
  throw "assets 目录里没有可用的图片文件"
}

$body = @"
/* 导出用的内联图片数据（由 tools/build-assets.ps1 生成，请勿手改）
   file:// 协议下导出成图时，画布会拒绝读取外部图片文件（安全限制），
   所以把 assets 里的小图预置成 data URI，导出时按文件名替换。
   更换头像或图标后重跑：pwsh -File tools/build-assets.ps1 */
window.ASSET_DATA = {
$($entries -join ",`n")
};
"@

[IO.File]::WriteAllText($outFile, $body, [Text.UTF8Encoding]::new($false))
Write-Host "已生成 $outFile（$($entries.Count) 个图片）"
