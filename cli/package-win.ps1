param([ValidatePattern('^v\d+\.\d+\.\d+$')][string]$NodeVersion = 'v24.14.0')
$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne 'Win32NT' -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') { throw 'This packager targets Windows x64 only.' }
$root = Split-Path $PSScriptRoot -Parent
$target = Join-Path $root 'target'
$name = 'chatfolio-cli-win-x64'
$destination = Join-Path $target "$name.zip"
$work = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work | Out-Null
try {
    & node (Join-Path $PSScriptRoot 'build.mjs')
    if ($LASTEXITCODE) { throw 'CLI build failed.' }
    $runtime = "node-$NodeVersion-win-x64"
    $archive = "$runtime.zip"
    $origin = "https://nodejs.org/dist/$NodeVersion"
    Invoke-WebRequest -Uri "$origin/SHASUMS256.txt" -OutFile (Join-Path $work 'SHASUMS256.txt')
    Invoke-WebRequest -Uri "$origin/$archive" -OutFile (Join-Path $work $archive)
    $pattern = '^([a-fA-F0-9]{64})\s+\*?' + [regex]::Escape($archive) + '$'
    $digest = @(Select-String -LiteralPath (Join-Path $work 'SHASUMS256.txt') -Pattern $pattern)
    if ($digest.Count -ne 1 -or (Get-FileHash -LiteralPath (Join-Path $work $archive)).Hash -ne $digest[0].Matches[0].Groups[1].Value) { throw 'Official Node archive SHA-256 mismatch.' }
    Expand-Archive -LiteralPath (Join-Path $work $archive) -DestinationPath $work
    $stage = Join-Path $work $name
    New-Item -ItemType Directory -Path (Join-Path $stage 'runtime') | Out-Null
    $built = Join-Path $target 'chatfolio-cli'
    foreach ($file in 'chatfolio.cjs','LICENSE','README.md','ThirdPartyNotices.txt') { Copy-Item -LiteralPath (Join-Path $built $file) -Destination $stage }
    Copy-Item -LiteralPath (Join-Path $work "$runtime/node.exe") -Destination (Join-Path $stage 'runtime')
    Copy-Item -LiteralPath (Join-Path $work "$runtime/LICENSE") -Destination (Join-Path $stage 'runtime/LICENSE.txt')
    [IO.File]::WriteAllText((Join-Path $stage 'chatfolio.cmd'), "@echo off`r`n`"%~dp0runtime\node.exe`" `"%~dp0chatfolio.cjs`" %*`r`n", [Text.Encoding]::ASCII)
    $candidate = Join-Path $work "$name.zip"
    Compress-Archive -LiteralPath $stage -DestinationPath $candidate -CompressionLevel Optimal
    [IO.File]::Copy($candidate, $destination, $true)
    Get-Item -LiteralPath $destination | Select-Object FullName, Length
    Get-FileHash -LiteralPath $destination
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force
}