$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding $false

$html = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'index.html'), $utf8)
$css  = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'style.css'), $utf8).Trim()

$modules = @('js/math.js', 'js/format.js', 'js/parser.js', 'js/data.js', 'js/app.js')
$jsParts = foreach ($file in $modules) {
    $code = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot $file), $utf8)
    $code = [regex]::Replace($code, '(?m)^[''"]use strict[''"];?\r?\n?', '')
    $code = [regex]::Replace($code, '(?ms)^import\s+[\s\S]*?\s+from\s+[''"][^''"]+[''"];?\r?\n?', '')
    $code = [regex]::Replace($code, '(?m)^export\s+(?=(?:const|let|var|function|async\s+function|class)\b)', '')
    $code = [regex]::Replace($code, '(?ms)^export\s*\{[\s\S]*?\};?\r?\n?', '')
    $code.Trim()
}
$bundleJs = "'use strict';`n`n" + ($jsParts -join "`n`n")

$html = [regex]::Replace($html, '<link\b[^>]*href=["'']style\.css["''][^>]*>', {
    param($m)
    "<style>`n$css`n</style>"
})

$hasConstTag = $html -match 'id=["'']saved-constants["'']'
$html = [regex]::Replace($html, '<script\b[^>]*src=["'']js/app\.js["''][^>]*>\s*</script>', {
    param($m)
    $out = "<script>`n$bundleJs`n</script>"
    if (-not $hasConstTag) {
        $out += "`n<script type=`"application/json`" id=`"saved-constants`">{`"updatedAt`":0,`"items`":[]}</script>"
    }
    $out
})

$outPath = Join-Path $PSScriptRoot 'calc.html'
[System.IO.File]::WriteAllText($outPath, $html, $utf8)
Write-Host "Built $outPath"