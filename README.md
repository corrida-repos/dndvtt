# Waystone · DnDVTT

A personal virtual tabletop for one DM and invited players. The server persists rooms, scene state and artwork in a local data directory. Players connect over WebSockets and need no account.

## Run locally

Use Node 24, npm, and a current browser. From the repository directory run these commands once.

```sh
npm ci
npm run build
node -e "require('fs').writeFileSync('.env','DM_PASSWORD='+require('crypto').randomBytes(24).toString('hex')+'\n',{flag:'wx',mode:0o600})"
npm start
```

Open http://localhost:3000 and use the password in `.env`. Keep that file private. Rebuild after frontend changes. Override PORT or DATA_DIR as needed. Local HTTP is intended for testing. Use HTTPS for remote sessions.

## Play

1. Create a room. Open **Maps**, select whether to start covered and upload PNG, JPEG or WebP artwork. Each upload opens a private scene. Click an existing map to reuse it. **Scenes** lets you revisit prepared encounters.
2. Select **Align** (sliders). Click two grid intersections on the same row or column several squares apart. Enter the number of intervals between them, click **Calculate**, adjust size and offsets in image pixels, then **Save grid**. On a gridless image use the image width divided by your desired number of squares. A grid square always represents 5 feet. Align before placing pieces. Changing alignment resets partial fog to fully covered.
3. **Fog** edits whole cells. Choose the brush, drag a rectangle or tap polygon vertices and finish. The mode button toggles Reveal and Conceal. **Show to party** makes the preview live. Players receive server-masked tiles and visible token placements. Re-covering cannot revoke previous downloads. Drawings and pings are public, so keep secrets out of them.
4. **Invite** copies the guest link. Test with a separate browser profile to keep the DM session. Guests choose a name. The dashboard can rotate the link and disconnect guests. Removing an individual ends their session but they can use a valid invitation again.
5. Upload tokens and tap a square, or drag an asset from the library. Select a piece for name, size in squares, rotation, duplicate and delete controls. The DM can lock any piece. Players can move unlocked pieces and manage their own. Guest ownership is tied to the browser session, which expires after seven days.
6. Use the wheel or pinch to zoom, drag empty space to pan, or drag with the right mouse button while using a tool. Fit recenters the board. The grid and magnet controls independently toggle visibility and snapping. Measure counts diagonals as five feet. Enable waypoints to extend a measurement. Escape returns to selection.

## Persistent hosting

Use a Linux VPS with Docker Compose v2. Point a DNS record at the server and allow inbound TCP ports 80 and 443. Set DOMAIN to a bare hostname in the private `.env` file alongside a unique DM_PASSWORD of at least 12 characters. Avoid reusing test credentials.

```sh
docker compose up -d --build
docker compose ps
docker compose logs -f tabletop
```

Caddy terminates HTTPS. Check `https://<domain>/health`. Keep the app behind the proxy. Use one app process and persistent local volumes. SQLite and the in-memory room state are designed for a small group. Upload limits are 25 MiB, 50 megapixels and 2048 MiB total by default (STORAGE_MB). Maps are resized to at most 6400 pixels per side, tokens to 512. Deleting a room leaves original files on disk. Monitor disk usage and reserve space for backups. Never run compose down with the volume deletion flag unless discarding the campaign.

Production checks hourly for a UTC daily snapshot, retaining seven dates in the backups volume. For local snapshots set BACKUP_DIR. Save off-server copies regularly. To restore, stop the app, keep an independent copy of the current data and copy a dated snapshot into a fresh data directory. For example, on the host run the following with a real snapshot date.

```sh
docker compose stop tabletop
docker compose cp tabletop:/app/data ./before-restore
docker compose run --rm --no-deps --entrypoint sh tabletop -ec '
  src=/app/backups/2026-01-01
  test -s "$src/table.db"
  mkdir /app/data/restored
  cp -a "$src/." /app/data/restored/
'
```

Set DATA_DIR to /app/data/restored under the tabletop environment in compose.yaml and run `docker compose up -d`. Check the health endpoint and room list, then sign in again. Snapshots exclude login sessions.

## Verification

Run `npm test` for coordinate, visibility and backup tests. Run `npm run build && npm run e2e` with Chromium installed at /usr/bin/chromium or CHROMIUM set to its executable. The integration suite uses a disposable data folder, port 3719, two browser contexts and direct socket clients. It tests uploads, private scene preparation, masked downloads, stale tile denial, token locking, conflicting moves and persistence across restarts.
