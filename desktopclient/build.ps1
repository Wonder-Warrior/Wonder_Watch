$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptDir
$srcFile = Join-Path $scriptDir "src\Program.cs"
$anime4kSrcFile = Join-Path $scriptDir "src\Anime4kEngine.cs"
$installerSrcFile = Join-Path $scriptDir "src\Installer.cs"
$versionSrcFile = Join-Path $scriptDir "src\VersionInfo.cs"
$versionJsonPath = Join-Path $repoRoot "version.json"
$appVersion = "2.4.1"
if (Test-Path $versionJsonPath) {
    $verData = Get-Content $versionJsonPath -Raw | ConvertFrom-Json
    if ($verData.desktop -and $verData.desktop.version) {
        $parts = $verData.desktop.version.Split('.')
        if ($parts.Length -eq 3) {
            $appVersion = "$($parts[0]).$($parts[1]).$([int]$parts[2] + 1)"
            $verData.desktop.version = $appVersion
            $verData | ConvertTo-Json -Depth 4 | Set-Content -Path $versionJsonPath -Encoding UTF8
        } else {
            $appVersion = $verData.desktop.version
        }
    }
}
Set-Content -Path $versionSrcFile -Value @"
using System.Reflection;
[assembly: AssemblyVersion("$appVersion.0")]
[assembly: AssemblyFileVersion("$appVersion.0")]
"@ -Encoding UTF8
$manifestFile = Join-Path $scriptDir "src\App.manifest"
$iconFile = Join-Path $repoRoot "favicon.ico"
$rpcBadgePath = Join-Path $repoRoot "rpc-badge.png"
try {
    Add-Type -AssemblyName System.Drawing
    $sz = 256
    $bmp = New-Object System.Drawing.Bitmap $sz, $sz
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush (New-Object System.Drawing.Point 0, $sz), (New-Object System.Drawing.Point $sz, 0), ([System.Drawing.Color]::FromArgb(255, 34, 204, 55)), ([System.Drawing.Color]::FromArgb(255, 158, 255, 171))
    $g.FillRectangle($brush, 0, 0, $sz, $sz)
    $pts = [System.Drawing.PointF[]]@(
        (New-Object System.Drawing.PointF ([float]($sz * 0.37), [float]($sz * 0.28))),
        (New-Object System.Drawing.PointF ([float]($sz * 0.72), [float]($sz * 0.50))),
        (New-Object System.Drawing.PointF ([float]($sz * 0.37), [float]($sz * 0.72)))
    )
    $darkBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 8, 10, 12))
    $darkPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 8, 10, 12)), 10
    $darkPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $g.FillPolygon($darkBrush, $pts)
    $g.DrawPolygon($darkPen, $pts)
    $bmp.Save($rpcBadgePath, [System.Drawing.Imaging.ImageFormat]::Png)
    $darkPen.Dispose(); $darkBrush.Dispose(); $brush.Dispose(); $g.Dispose(); $bmp.Dispose()
} catch { Write-Warning "Could not generate rpc-badge.png: $_" }
$libDir = Join-Path $scriptDir "lib"
$a4kBundleFile = Join-Path $libDir "anime4k-webgpu.js"
$outExe = Join-Path $scriptDir "WonderWatch.exe"
$setupOut = Join-Path $scriptDir "WonderWatch-Setup-win-x64.exe"

# Download & bundle official anime4k-webgpu (ModeA / ModeAA CNN) locally so player iframe CSP never blocks it
if (-not (Test-Path $a4kBundleFile) -or (Get-Item $a4kBundleFile).Length -lt 10000) {
    Write-Host "Fetching official anime4k-webgpu CNN bundle..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $converted = $null

    function Convert-A4kSource([string]$raw, [string]$srcUrl) {
        if (-not $raw -or $raw.Length -lt 5000) { return $null }
        $clean = ($raw -replace '(?m)^\s*//#\s*sourceMappingURL=.*$', '' -replace '/\*# sourceMappingURL=.*?\*/', '').Trim()
        # Case A: CommonJS bundle (no top-level ESM export)
        if ($clean -notmatch '(?m)^\s*export\b' -and $clean -notmatch 'export\s*\{') {
            return "(function(){if(window.__WW_A4K_LIB__)return;var module={exports:{}};var exports=module.exports;`n" + $clean + "`n;window.__WW_A4K_LIB__=module.exports;})();"
        }
        # Case B: ESM bundle ending with export{...}
        $m = [regex]::Match($clean, 'export\s*\{([^}]+)\}\s*;?\s*$')
        if ($m.Success) {
            $body = $clean.Substring(0, $m.Index)
            $pairs = @()
            foreach ($item in ($m.Groups[1].Value -split ',')) {
                $t = $item.Trim()
                if (-not $t) { continue }
                if ($t -match '^([^\s]+)\s+as\s+([^\s]+)$') { $pairs += ('"' + $Matches[2] + '":' + $Matches[1]) }
                else { $pairs += ('"' + $t + '":' + $t) }
            }
            return "(function(){if(window.__WW_A4K_LIB__)return;" + $body + ";window.__WW_A4K_LIB__={" + ($pairs -join ",") + "};})();"
        }
        # Case C: Inline `export class/function/const/var` declarations
        $names = New-Object System.Collections.Generic.List[string]
        $rewritten = [regex]::Replace($clean, '(?m)^\s*export\s+(?:async\s+)?(class|function|const|let|var)\s+([A-Za-z0-9_$]+)', {
            param($match)
            $names.Add($match.Groups[2].Value)
            return $match.Value -replace '^\s*export\s+', ''
        })
        if ($names.Count -gt 0 -and $rewritten -notmatch '(?m)^\s*export\b') {
            $pairs = @()
            foreach ($n in ($names | Select-Object -Unique)) { $pairs += ('"' + $n + '":' + $n) }
            return "(function(){if(window.__WW_A4K_LIB__)return;" + $rewritten + ";window.__WW_A4K_LIB__={" + ($pairs -join ",") + "};})();"
        }
        $tail = $clean.Substring([Math]::Max(0, $clean.Length - 180))
        Write-Warning "Unrecognized JS format from $srcUrl (len=$($clean.Length), tail=$tail)"
        return $null
    }

    # 1) Query package.json on jsDelivr to get exact published entry points
    $candidateUrls = New-Object System.Collections.Generic.List[string]
    try {
        $wc = New-Object System.Net.WebClient
        $wc.Encoding = [System.Text.Encoding]::UTF8
        $wc.Headers.Add("User-Agent", "WonderWatchBuilder/2.4")
        $pkgJson = $wc.DownloadString("https://cdn.jsdelivr.net/npm/anime4k-webgpu/package.json") | ConvertFrom-Json
        $wc.Dispose()
        if ($pkgJson.main) { $candidateUrls.Add("https://cdn.jsdelivr.net/npm/anime4k-webgpu/" + ($pkgJson.main.TrimStart('./'))) }
        if ($pkgJson.module) { $candidateUrls.Add("https://cdn.jsdelivr.net/npm/anime4k-webgpu/" + ($pkgJson.module.TrimStart('./'))) }
        if ($pkgJson.browser -and ($pkgJson.browser -is [string])) { $candidateUrls.Add("https://cdn.jsdelivr.net/npm/anime4k-webgpu/" + ($pkgJson.browser.TrimStart('./'))) }
    } catch {
        Write-Warning "Could not read anime4k-webgpu package.json: $($_.Exception.Message)"
    }
    $candidateUrls.Add("https://esm.sh/anime4k-webgpu?bundle&target=es2022")
    $candidateUrls.Add("https://cdn.jsdelivr.net/npm/anime4k-webgpu/+esm")

    foreach ($u in ($candidateUrls | Select-Object -Unique)) {
        try {
            $curUrl = $u
            $raw = $null
            for ($hop = 0; $hop -lt 4; $hop++) {
                $wc = New-Object System.Net.WebClient
                $wc.Encoding = [System.Text.Encoding]::UTF8
                $wc.Headers.Add("User-Agent", "WonderWatchBuilder/2.4")
                $raw = $wc.DownloadString($curUrl)
                $wc.Dispose()
                if ($raw.Length -lt 2500 -and $raw -match 'export\s*\*\s*from\s*["'']([^"'']+)["'']') {
                    $curUrl = ([System.Uri]::new([System.Uri]$curUrl, $Matches[1])).AbsoluteUri
                    continue
                }
                break
            }
            $cand = Convert-A4kSource $raw $curUrl
            if ($cand -and $cand -match 'ModeA') {
                $converted = $cand
                Write-Host "Bundled anime4k-webgpu from $curUrl"
                break
            }
        } catch {
            Write-Warning "Fetch failed ($u): $($_.Exception.Message)"
        }
    }

    if (-not $converted) {
        throw "Could not download/bundle anime4k-webgpu from CDN. Check internet connection and retry."
    }
    $utf8NoBom = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($a4kBundleFile, $converted, $utf8NoBom)
    Write-Host "Saved anime4k-webgpu ($([Math]::Round((Get-Item $a4kBundleFile).Length / 1KB, 1)) KB)"
}

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    throw "C# compiler not found at $csc"
}

Write-Host "Copying WebView2 runtime libraries..."
Copy-Item (Join-Path $libDir "Microsoft.Web.WebView2.Core.dll") $scriptDir -Force
Copy-Item (Join-Path $libDir "Microsoft.Web.WebView2.WinForms.dll") $scriptDir -Force
Copy-Item (Join-Path $libDir "WebView2Loader.dll") $scriptDir -Force

Write-Host "Compiling WonderWatch.exe (v$appVersion)..."
$cscArgs = @(
    "/nologo",
    "/optimize+",
    "/platform:x64",
    "/target:winexe",
    "/out:$outExe",
    "/win32manifest:$manifestFile",
    "/resource:$a4kBundleFile,Anime4kWebGpu.js",
    "/r:$(Join-Path $scriptDir 'Microsoft.Web.WebView2.Core.dll')",
    "/r:$(Join-Path $scriptDir 'Microsoft.Web.WebView2.WinForms.dll')",
    "/r:System.Windows.Forms.dll",
    "/r:System.Drawing.dll"
)
if (Test-Path $iconFile) {
    $cscArgs += "/win32icon:$iconFile"
}
$cscArgs += $srcFile
$cscArgs += $anime4kSrcFile
$cscArgs += $versionSrcFile

& $csc @cscArgs
if ($LASTEXITCODE -ne 0) {
    throw "Compilation failed with exit code $LASTEXITCODE"
}

Write-Host "Packaging WonderWatch-Setup-win-x64.exe installer..."
if (Test-Path $setupOut) {
    Remove-Item $setupOut -Force
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$stageDir = Join-Path $env:TEMP ("ww_stage_" + [Guid]::NewGuid().ToString("N"))
$appRoot = Join-Path $stageDir "WonderWatch-Desktop"
$payloadZip = Join-Path $stageDir "WonderWatchPayload.zip"
New-Item -ItemType Directory -Force -Path $appRoot | Out-Null

Copy-Item $outExe $appRoot -Force
Copy-Item (Join-Path $scriptDir "Microsoft.Web.WebView2.Core.dll") $appRoot -Force
Copy-Item (Join-Path $scriptDir "Microsoft.Web.WebView2.WinForms.dll") $appRoot -Force
Copy-Item (Join-Path $scriptDir "WebView2Loader.dll") $appRoot -Force
Copy-Item (Join-Path $scriptDir "README.md") $appRoot -Force
if (Test-Path (Join-Path $repoRoot "LICENSE")) {
    Copy-Item (Join-Path $repoRoot "LICENSE") $appRoot -Force
}
if (Test-Path (Join-Path $repoRoot "THIRD_PARTY_LICENSES.md")) {
    Copy-Item (Join-Path $repoRoot "THIRD_PARTY_LICENSES.md") $appRoot -Force
}
if (Test-Path (Join-Path $scriptDir "extensions")) {
    Copy-Item (Join-Path $scriptDir "extensions") $appRoot -Recurse -Force
}

[System.IO.Compression.ZipFile]::CreateFromDirectory(
    $appRoot,
    $payloadZip,
    [System.IO.Compression.CompressionLevel]::Optimal,
    $false
)

$setupArgs = @(
    "/nologo",
    "/optimize+",
    "/platform:x64",
    "/target:winexe",
    "/out:$setupOut",
    "/win32manifest:$manifestFile",
    "/resource:$payloadZip,WonderWatchPayload.zip",
    "/r:System.Windows.Forms.dll",
    "/r:System.Drawing.dll",
    "/r:System.IO.Compression.dll",
    "/r:System.IO.Compression.FileSystem.dll"
)
if (Test-Path $iconFile) {
    $setupArgs += "/win32icon:$iconFile"
}
$setupArgs += $installerSrcFile
$setupArgs += $versionSrcFile

& $csc @setupArgs
if ($LASTEXITCODE -ne 0) {
    Remove-Item $stageDir -Recurse -Force
    throw "Installer compilation failed with exit code $LASTEXITCODE"
}

Remove-Item $stageDir -Recurse -Force

$setupSizeMB = [Math]::Round((Get-Item $setupOut).Length / 1MB, 2)
Write-Host "Build complete: $outExe"
Write-Host "Installer ready: $setupOut ($setupSizeMB MB)"
