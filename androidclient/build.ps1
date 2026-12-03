param(
    [string]$JdkPath = "",
    [switch]$NoBump
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $scriptDir
$versionJsonPath = Join-Path $repoRoot "version.json"
$buildGradlePath = Join-Path $scriptDir "app\build.gradle"

# Locate a compatible JDK (17-25) BEFORE bumping version numbers
$javaHome = $null
$javaCandidates = New-Object System.Collections.Generic.List[string]
if ($JdkPath) { $javaCandidates.Add($JdkPath) }
if ($env:JAVA_HOME) { $javaCandidates.Add($env:JAVA_HOME) }
$javaCandidates.Add("C:\Program Files\Android\Android Studio\jbr")

$javacCmd = Get-Command javac -ErrorAction SilentlyContinue
if ($javacCmd -and $javacCmd.Source) {
    $javaCandidates.Add((Split-Path (Split-Path $javacCmd.Source -Parent) -Parent))
}

$parentProjects = Split-Path -Parent $repoRoot
$jdkSearchRoots = @(
    (Join-Path $parentProjects "ASSETS"),
    $parentProjects,
    $repoRoot,
    (Join-Path $env:USERPROFILE ".jdks"),
    (Join-Path $env:USERPROFILE "Downloads"),
    (Join-Path $env:USERPROFILE "Desktop"),
    (Join-Path $env:LOCALAPPDATA "Programs"),
    "C:\Program Files\Eclipse Adoptium",
    "C:\Program Files\Java",
    "C:\Program Files\Microsoft",
    "C:\Program Files\OpenJDK",
    "C:\Program Files\Zulu",
    "C:\Program Files\BellSoft",
    "C:\Program Files\Amazon Corretto",
    "C:\"
)
foreach ($root in $jdkSearchRoots) {
    if ($root -and (Test-Path $root -ErrorAction SilentlyContinue)) {
        $dirs = Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
        foreach ($d in $dirs) {
            if (Test-Path (Join-Path $d.FullName "bin\javac.exe") -ErrorAction SilentlyContinue) {
                $javaCandidates.Add($d.FullName)
            } elseif ($d.Name -match "jdk|java|temurin|zulu|corretto|adoptium|jbr|android") {
                $subDirs = Get-ChildItem -Path $d.FullName -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
                foreach ($sd in $subDirs) {
                    if (Test-Path (Join-Path $sd.FullName "bin\javac.exe") -ErrorAction SilentlyContinue) {
                        $javaCandidates.Add($sd.FullName)
                    }
                }
            }
        }
    }
}

# Prefer JDK 21 / 17 LTS (avoid JDK 26+ incompatible with Gradle 9.6)
$fallbackJava = $null
foreach ($cand in ($javaCandidates | Select-Object -Unique)) {
    if ($cand -and (Test-Path (Join-Path $cand "bin\javac.exe") -ErrorAction SilentlyContinue)) {
        $major = 0
        $relFile = Join-Path $cand "release"
        if (Test-Path $relFile) {
            $relTxt = Get-Content $relFile -Raw -ErrorAction SilentlyContinue
            if ($relTxt -match 'JAVA_VERSION="(\d+)') {
                $major = [int]$Matches[1]
            }
        }
        if ($major -ge 17 -and $major -le 25) {
            $javaHome = $cand
            break
        }
        if (-not $fallbackJava) { $fallbackJava = $cand }
    }
}
if (-not $javaHome) { $javaHome = $fallbackJava }
if (-not $javaHome) {
    throw "JDK not found. Install OpenJDK 21 LTS (or pass -JdkPath 'C:\path\to\jdk') and retry."
}
Write-Host "Using JDK: $javaHome"
$sdkDir = Join-Path $env:LOCALAPPDATA "Android\Sdk"

$gradleBat = Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists\gradle-9.6.0-bin" -Recurse -Filter "gradle.bat" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
if (-not $gradleBat) {
    $gradleBat = Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists" -Recurse -Filter "gradle.bat" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $gradleBat) {
    throw "Gradle binary not found in ~/.gradle/wrapper/dists"
}

if (-not $NoBump -and (Test-Path $versionJsonPath)) {
    $verData = Get-Content $versionJsonPath -Raw | ConvertFrom-Json
    if ($verData.android -and $verData.android.version) {
        $parts = $verData.android.version.Split('.')
        if ($parts.Length -eq 3) {
            $newVer = "$($parts[0]).$($parts[1]).$([int]$parts[2] + 1)"
            $verData.android.version = $newVer
            $utf8NoBom = New-Object System.Text.UTF8Encoding $false
            [System.IO.File]::WriteAllText($versionJsonPath, ($verData | ConvertTo-Json -Depth 4), $utf8NoBom)
            $vCode = ([int]$parts[0] * 10000) + ([int]$parts[1] * 100) + ([int]$parts[2] + 1)
            if (Test-Path $buildGradlePath) {
                $gradleTxt = [System.IO.File]::ReadAllText($buildGradlePath).TrimStart([char]0xFEFF)
                $gradleTxt = $gradleTxt -replace 'versionCode\s+\d+', "versionCode $vCode"
                $gradleTxt = $gradleTxt -replace 'versionName\s+"[^"]+"', "versionName `"$newVer`""
                [System.IO.File]::WriteAllText($buildGradlePath, $gradleTxt, $utf8NoBom)
            }
            Write-Host "Android version auto-incremented to v$newVer (code $vCode)"
        }
    }
}

$env:JAVA_HOME = $javaHome
$env:ANDROID_HOME = $sdkDir
$env:ANDROID_SDK_ROOT = $sdkDir

# Ensure bundled anime4k-webgpu.js exists in app/src/main/assets so player iframes never hit CSP/CDN blocks
$desktopA4kBundle = Join-Path $repoRoot "desktopclient\lib\anime4k-webgpu.js"
$assetsDir = Join-Path $scriptDir "app\src\main\assets"
$androidA4kBundle = Join-Path $assetsDir "anime4k-webgpu.js"
New-Item -ItemType Directory -Force -Path $assetsDir | Out-Null
if ((Test-Path $desktopA4kBundle) -and (Get-Item $desktopA4kBundle).Length -gt 10000) {
    Copy-Item $desktopA4kBundle $androidA4kBundle -Force
    Write-Host "Copied bundled anime4k-webgpu.js to Android assets."
} elseif (-not (Test-Path $androidA4kBundle) -or (Get-Item $androidA4kBundle).Length -lt 10000) {
    Write-Host "Fetching official anime4k-webgpu CNN bundle for Android..."
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $bundleUrls = @(
        "https://cdn.jsdelivr.net/npm/anime4k-webgpu/+esm",
        "https://esm.sh/anime4k-webgpu?bundle&target=es2022"
    )
    $converted = $null
    foreach ($u in $bundleUrls) {
        try {
            $resp = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 30
            $raw = ([string]$resp.Content) -replace '(?m)^\s*//#\s*sourceMappingURL=.*$', ''
            $raw = $raw.Trim()
            $m = [regex]::Match($raw, 'export\s*\{([^}]+)\}\s*;?\s*$')
            if ($m.Success) {
                $body = $raw.Substring(0, $m.Index)
                if ($body -notmatch '\bexport\s+(class|function|const|let|var|default)\b') {
                    $pairs = @()
                    foreach ($item in ($m.Groups[1].Value -split ',')) {
                        $t = $item.Trim()
                        if (-not $t) { continue }
                        if ($t -match '^([^\s]+)\s+as\s+([^\s]+)$') {
                            $pairs += ('"' + $Matches[2] + '":' + $Matches[1])
                        } else {
                            $pairs += ('"' + $t + '":' + $t)
                        }
                    }
                    $candidate = "(function(){if(window.__WW_A4K_LIB__)return;" + $body + ";window.__WW_A4K_LIB__={" + ($pairs -join ",") + "};})();"
                    if ($candidate -match '"ModeA"' -and $candidate -match '"ModeAA"') {
                        $converted = $candidate
                        break
                    }
                }
            }
        } catch {
            Write-Warning "Failed to fetch anime4k-webgpu from $u : $_"
        }
    }
    if (-not $converted) {
        throw "Could not download/bundle anime4k-webgpu for Android."
    }
    $utf8NoBom2 = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($androidA4kBundle, $converted, $utf8NoBom2)
}

# Ensure local.properties matches this machine's Android SDK path
$escapedSdk = $sdkDir -replace '\\', '\\' -replace ':', '\:'
Set-Content -Path (Join-Path $scriptDir "local.properties") -Value "sdk.dir=$escapedSdk" -Encoding ASCII

Push-Location $scriptDir
try {
    & $gradleBat assembleRelease --no-daemon --offline
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Offline Gradle build failed, retrying with network resolution..."
        & $gradleBat assembleRelease --no-daemon
        if ($LASTEXITCODE -ne 0) {
            throw "Gradle build failed with exit code $LASTEXITCODE"
        }
    }
}
finally {
    Pop-Location
}

$apkSrc = Join-Path $scriptDir "app\build\outputs\apk\release\app-release.apk"
if (-not (Test-Path $apkSrc)) {
    throw "Built APK not found at $apkSrc"
}

$apkOut = Join-Path $scriptDir "WonderWatch-Android.apk"
Copy-Item $apkSrc $apkOut -Force

$sizeMB = [Math]::Round((Get-Item $apkOut).Length / 1MB, 2)
Write-Host "Build complete: $apkOut ($sizeMB MB)"
