$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$staging = Join-Path ([System.IO.Path]::GetTempPath()) ("waystone-build-" + [guid]::NewGuid().ToString("N"))
$runtime = Join-Path $staging "waystone"
$app = Join-Path $staging "app"
$nodeArchive = Join-Path $staging "node.zip"
$nodeExtract = Join-Path $staging "node-extract"

New-Item -ItemType Directory -Path $runtime -Force | Out-Null
New-Item -ItemType Directory -Path $app -Force | Out-Null

function Get-Sha256($filePath) {
  $algorithm = [System.Security.Cryptography.SHA256]::Create()
  try {
    $stream = [System.IO.File]::OpenRead($filePath)
    try {
      $hash = [System.BitConverter]::ToString($algorithm.ComputeHash($stream))
      return $hash.Replace("-", "").ToLowerInvariant()
    } finally {
      $stream.Dispose()
    }
  } finally {
    $algorithm.Dispose()
  }
}

try {
  Copy-Item (Join-Path $root "*.ts") -Destination $runtime
  Copy-Item (Join-Path $root "package.json") -Destination $runtime
  Copy-Item (Join-Path $root "package-lock.json") -Destination $runtime
  Copy-Item (Join-Path $root "dist") -Destination $runtime -Recurse
  New-Item -ItemType Directory -Force -Path (Join-Path $runtime "Waystone Beyond") | Out-Null
  Copy-Item (Join-Path $root "Waystone Beyond\reader.js") -Destination (Join-Path $runtime "Waystone Beyond\reader.js")

  Invoke-WebRequest "https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip" -OutFile $nodeArchive
  if ((Get-Sha256 $nodeArchive) -ne "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc") {
    throw "Unexpected Node.js archive checksum."
  }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [System.IO.Compression.ZipFile]::ExtractToDirectory($nodeArchive, $nodeExtract)
  $nodeFolder = Join-Path $nodeExtract "node-v24.24.0-win-x64"
  Copy-Item (Join-Path $nodeFolder "node.exe") -Destination $runtime
  Copy-Item (Join-Path $nodeFolder "LICENSE") -Destination (Join-Path $runtime "node-LICENSE.txt")

  $cloudflared = Join-Path $runtime "cloudflared.exe"
  Invoke-WebRequest "https://github.com/cloudflare/cloudflared/releases/download/2026.12.1/cloudflared-windows-amd64.exe" -OutFile $cloudflared
  if ((Get-Sha256 $cloudflared) -ne "a2d069c637a199e208a83fc38247ae7cccd128d90d2335ed74f31224cb83db3b") {
    throw "Unexpected cloudflared checksum."
  }
  Invoke-WebRequest "https://raw.githubusercontent.com/cloudflare/cloudflared/2026.12.1/LICENSE" -OutFile (Join-Path $runtime "cloudflared-LICENSE.txt")

  Copy-Item (Join-Path $root "desktop\main.cjs") -Destination $app
  Copy-Item (Join-Path $root "desktop\beyond-preload.cjs") -Destination $app
  Copy-Item (Join-Path $root "desktop\extension-manager.cjs") -Destination $app
  Copy-Item (Join-Path $root "desktop\splash.html") -Destination $app
  $rootPackage = Get-Content (Join-Path $root "package.json") | ConvertFrom-Json
  $appPackage = [ordered]@{
    name = "waystone-desktop"
    version = $rootPackage.version
    main = "main.cjs"
    dependencies = @{
      "electron-updater" = $rootPackage.dependencies."electron-updater"
      "extract-zip" = $rootPackage.dependencies."extract-zip"
    }
    devDependencies = @{
      electron = $rootPackage.devDependencies.electron
    }
  } | ConvertTo-Json -Depth 10
  $utf8 = [System.Text.UTF8Encoding]::new($false)
  [System.IO.File]::WriteAllText(
    (Join-Path $app "package.json"),
    $appPackage,
    $utf8
  )

  Push-Location $runtime
  try {
    npm.cmd ci --omit=dev --ignore-scripts --no-audit
    if ($LASTEXITCODE -ne 0) {
      throw "Could not install the packaged Waystone server dependencies."
    }
  } finally {
    Pop-Location
  }
  if (!(Test-Path (Join-Path $runtime "node_modules\better-sqlite3\prebuilds\win32-x64.node")) -or
      !(Test-Path (Join-Path $runtime "node_modules\@img\sharp-win32-x64\lib\libvips-42.dll")) -or
      !(Test-Path (Join-Path $runtime "node_modules\argon2\prebuilds\win32-x64\argon2.glibc.node"))) {
    throw "A required Windows native dependency is missing from the package."
  }

  Push-Location $app
  try {
    npm.cmd install --omit=dev --ignore-scripts --no-audit
    if ($LASTEXITCODE -ne 0) {
      throw "Could not install the desktop auto-updater."
    }
  } finally {
    Pop-Location
  }

  $env:WAYSTONE_RUNTIME_DIR = $runtime
  $env:WAYSTONE_DESKTOP_APP_DIR = $app
  Push-Location $root
  try {
    npx.cmd electron-builder --config desktop/electron-builder.cjs --win nsis --x64 --publish never
    if ($LASTEXITCODE -ne 0) {
      throw "Could not package the Waystone desktop application."
    }
  } finally {
    Pop-Location
  }
} finally {
  Remove-Item -LiteralPath $staging -Recurse -Force
}
