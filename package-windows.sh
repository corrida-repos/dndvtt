#!/usr/bin/env bash
# Build the portable Windows release on a Linux build host with Node 24.
set -euo pipefail
cd "$(dirname "$0")"
npm run build
mkdir -p data
stage=$(mktemp -d data/portable-XXXXXX)
dest="$PWD/Waystone-Windows-x64.zip"
cp package.json package-lock.json "$stage/"
cp LIVE-TESTS.md "$stage/Live tests.txt"
npm ci --prefix "$stage" --os=win32 --cpu=x64 --omit=dev --ignore-scripts --no-audit
cp -r game-log.ts dm-kits.ts compendium.ts treasure.ts file-move.ts "Recover backup.cmd" scene-export.ts transfer.ts "Export campaigns.cmd" "Start transferred.cmd" "Check storage.cmd" "Waystone Beyond" dist scenery.ts combat.ts server.ts host.ts probe.ts shared.ts backups.ts "Start Waystone.cmd" "Start with chosen profile.cmd" "Read me.txt" "$stage/"
cd "$stage"
curl -fsSL https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip -o node.zip
curl -fsSL https://github.com/cloudflare/cloudflared/releases/download/2026.12.1/cloudflared-windows-amd64.exe -o cloudflared.exe
curl -fsSL https://raw.githubusercontent.com/cloudflare/cloudflared/2026.12.1/LICENSE -o cloudflared-LICENSE.txt
echo '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc  node.zip
a2d069c637a199e208a83fc38247ae7cccd128d90d2335ed74f31224cb83db3b  cloudflared.exe' | sha256sum -c
unzip -p node.zip node-v24.24.0-win-x64/node.exe > node.exe
unzip -p node.zip node-v24.24.0-win-x64/LICENSE > node-LICENSE.txt
test -s node_modules/better-sqlite3/prebuilds/win32-x64.node
test -s node_modules/@img/sharp-win32-x64/lib/libvips-42.dll
test -s node_modules/argon2/prebuilds/win32-x64/argon2.glibc.node
# Include only runtime dependencies, preserving bundled font licenses.
mkdir -p licenses
cp node_modules/@fontsource/cinzel/LICENSE licenses/Cinzel.txt
cp node_modules/@fontsource/inter/LICENSE licenses/Inter.txt
cp node_modules/pixi.js/LICENSE licenses/Pixi.txt
cp node_modules/lucide-react/LICENSE licenses/Lucide.txt
cp node_modules/react/LICENSE licenses/React.txt
cp node_modules/react-dom/LICENSE licenses/ReactDOM.txt
zip -qr portable.zip "Waystone Beyond" dist *.ts *.txt *.exe *.cmd package.json licenses node_modules -x \
 'node_modules/pixi.js/*' 'node_modules/lucide-react/*' 'node_modules/@fontsource/*' \
 'node_modules/react/*' 'node_modules/react-dom/*' 'node_modules/tsx/*' \
 'node_modules/@esbuild/*' 'node_modules/esbuild/*' 'node_modules/.bin/*' \
 'node_modules/better-sqlite3/deps/*' '*/prebuilds/linux*' '*/prebuilds/darwin*' '*/prebuilds/freebsd*'
unzip -tq portable.zip
mv portable.zip "$dest"
sha256sum "$dest"
