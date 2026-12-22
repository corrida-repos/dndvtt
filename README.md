# Waystone · DnDVTT

A personal virtual tabletop for one DM and invited players. The server persists rooms, scene state and artwork in a local data directory. Players connect over WebSockets and need no account.

[Development roadmap](ROADMAP.md)

## Default setup for this project

Waystone is for one DM who always hosts on their own computer. Keep DM controls local, store campaigns on that computer and support remote guests by invitation. The default Windows release uses a free Cloudflare Quick Tunnel. The developer server and VPS setup below are optional.

### Waystone desktop app

The Electron shell reuses the existing React dashboard and Node host. For development on Windows, install Node 24, run `npm run desktop:install`, then `npm run desktop`. The install command uses the shipped native prebuilds and downloads Electron without requiring Visual Studio C++ tools. Close any other Waystone host first; the desktop app uses port 3377 and the existing `%LOCALAPPDATA%\Waystone` data and backup folders.

Run `npm run desktop:package` to create a standalone Windows installer. It bundles Node 24 and cloudflared, so players and DMs do not need to install either. Automatic desktop update downloads are enabled by default. Toggle **Waystone → Automatically download updates**, or use **Check for updates…** for a manual check. Desktop and extension updates are published in [corrida-repos/dndvtt Releases](https://github.com/corrida-repos/dndvtt/releases). If you installed v0.15.3 or earlier from the desktop fork, install the first desktop release from the main repository once to switch update channels. The installer is not code-signed. The app installs Waystone Beyond into `%LOCALAPPDATA%\Waystone\Beyond` and guides you through loading it in Chrome. Use **Waystone → Open dashboard in browser (Beyond extension)** to pair with the extension. The desktop window itself does not load browser extensions.

### Portable Windows launcher

Extract the entire release ZIP, then double-click **Start Waystone.cmd**. No separate Node, Cloudflare account or domain is needed. The launcher opens the browser using a private, one-use link. If you have multiple profiles, use **Start with chosen profile.cmd** instead. It prints a link for you to paste into the profile with Waystone Beyond and skips automatic browser launch. Press Enter in the launcher to sign in again. Anyone with access to that launcher can act as DM. Protect your Windows account.

When the terminal reports **Player tunnel online**, click **Invite** in the room. Send only the full room invitation. Anyone with that link can join. A new hostname is allocated on each start. Rotate an invitation to revoke the existing room secret. Type Q and Enter to shut down. Keep the computer awake for guests. You can work locally if the tunnel fails. [Cloudflare Quick Tunnels](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/) are intended for testing and have no uptime guarantee.

The dashboard listens on 127.0.0.1 port 3377. A second loopback port receives traffic from cloudflared and rejects DM sessions. Player traffic passes through Cloudflare. The private dashboard uses a local session cookie. The player browser receives a secure cookie for the current tunnel hostname.

Data and backups live under `%LOCALAPPDATA%\Waystone` across upgrades. Stop the launcher before copying data. Preserve existing files before restoring a snapshot. Replace the data directory with a copy of a dated backup folder and relaunch. Keep an off-device copy. Each daily backup contains copies of all referenced assets. See the upload limits below.

### Waystone Beyond extension updates

The extension remains free. The desktop installer includes a copy and places it in the extension folder, then checks GitHub Releases for newer versions. **Automatically check for Waystone Beyond updates** is enabled by default. Use **Check for Waystone Beyond updates…** to check immediately. When the app reports that an update is ready, open `chrome://extensions` and click **Reload** beside Waystone Beyond. Chrome does not allow desktop apps to reload unpacked extensions automatically. To publish a desktop or extension release, run the corresponding publish workflow from `main` or push a version-matched `vX.Y.Z` or `extension-vX.Y.Z` tag. The workflows test the build and attach the release assets. Extension releases leave the latest desktop release selected.

### D&D Beyond campaign setup (optional)

1. On the hosting PC, sign in to D&D Beyond as the campaign DM in Chrome or Edge. In Chrome, open `chrome://extensions`, enable Developer mode, select **Load unpacked**, and choose `%LOCALAPPDATA%\Waystone\Beyond`. The desktop app can open this folder from **Waystone → Set up Waystone Beyond in Chrome…**. Repeat on each computer that hosts games.
2. Reload the local Waystone dashboard in that browser profile. Open a room, choose Party and paste the campaign page URL (for example https://www.dndbeyond.com/campaigns/123). Click Link campaign. Linking ends existing guest sessions.
3. Keep the campaign and character tabs open. Reload any tabs that were open before installation. Wait for Roster connected and check the names, portraits and stats before sharing the Waystone invite. Use Reconnect campaign after restarting Waystone. Each browser profile syncs one room at a time.
4. Players choose any free campaign character or paste its sheet URL and tap Join room. In Character, choose Place token and tap the map. On phones open Library first. Players need no extension or DM approval. Only invite trusted people. Anyone with the invitation can see the roster and claim an available character. Waystone does not verify ownership.

This experimental extension reads rendered pages and sends the roster, stats and portraits to the local host. It never writes to Beyond. If another player changes a sheet, refresh the DM's copy if the change is missing. Refresh the campaign page after membership changes. Beyond layout changes or missing access can interrupt sync. Unlinked rooms still accept guests by display name.

### Build a Windows release

On Linux with Node 24, npm, curl, zip and unzip installed, run `npm ci`, then `bash package-windows.sh`. This builds the client, assembles Windows x64 dependencies and verifies the pinned Node and cloudflared downloads against SHA-256 checksums. The resulting ZIP excludes campaign data and credentials. Build staging folders are under data/portable-*. The Windows command file requires the packaged files to be present.

## Isolated development and testing

Use Node 24 and run `npm ci`. Start `npm run dev` and open http://127.0.0.1:3378 with the temporary password printed in the terminal. The development process keeps rooms in `data/dev/rooms`, rebuilds the client in `data/dev/client` and restarts the server after backend edits. Reload the page after frontend changes. It does not start a tunnel or load the host's .env. To exercise the installed extension manually, stop any other host and start with `DEV_PORT=3377 npm run dev` in Bash. Stop that instance before running campaign tests.

For browser tests use system Chromium at /usr/bin/chromium, set CHROMIUM to the browser executable or run `npx playwright install chromium`. Run `npm run verify` for the build, unit and host tests, campaign integration and multiplayer checks. Browser tests use loopback ports 3377 and 3719 and unique data directories. The campaign test uses synthetic Beyond pages in Chromium and simulates Chrome extension messaging, storage and tabs. It checks two players joining by sheet link and portrait, duplicate and outsider rejection, token placement, HP updates and access removal. It does not require a Beyond account or verify live Beyond markup or extension installation.

On Windows, `npm run desktop:test` exercises extension downloads and desktop host shutdown. After `npm run desktop:package`, run `npm run desktop:package:test` to launch the packaged app and verify its bundled host and extension installation.

## Run locally

Use Node 24, npm, and a current browser. From the repository directory run these commands once.

```sh
npm ci
npm run build
node -e "require('fs').writeFileSync('.env','DM_PASSWORD='+require('crypto').randomBytes(24).toString('hex')+'\n',{flag:'wx',mode:0o600})"
npm start
```

Open http://localhost:3000 and use the password in `.env`. Keep that file private. Rebuild after frontend changes. Override PORT or DATA_DIR as needed. Local HTTP is intended for testing. Use HTTPS for remote sessions.

## Players on laptops, tablets and phones

Everyone opens the same full HTTPS invitation in a current browser, allows cookies and chooses a campaign character or enters a display name in an unlinked room. No app, account or local network is required for players. Use the mouse wheel or pinch to zoom, drag empty space to pan and drag unlocked tokens to move them. The top-right library button opens the token picker on smaller screens. After uploading or choosing a token, tap the map to place it. On a phone, turn sideways for a wider map. The DM must keep the launcher running.

Players can use **Feedback** in the app to open the public GitHub feedback form. Submitting requires a GitHub account. Reports are public, so never include room invitations, passwords, or private campaign or player details.

## Play

1. Create a room. Open **Maps**, select whether to start covered and upload PNG, JPEG or WebP artwork. Each upload opens a private scene. Click an existing map to reuse it. **Scenes** lets you revisit prepared encounters.
2. Select **Align** (sliders). Click two grid intersections on the same row or column several squares apart. Enter the number of intervals between them, click **Calculate**, adjust size and offsets in image pixels, then **Save grid**. On a gridless image use the image width divided by your desired number of squares. A grid square always represents 5 feet. Align before placing pieces. Changing alignment resets partial fog to fully covered.
3. **Fog** edits whole cells. Choose the brush, drag a rectangle or tap polygon vertices and finish. The mode button toggles Reveal and Conceal. **Show to party** makes the preview live. Players receive server-masked tiles and visible token placements. Re-covering cannot revoke previous downloads. Drawings and pings are public, so keep secrets out of them.
4. **Invite** copies the guest link. Test with a separate browser profile to keep the DM session. Guests choose a character or a name. The dashboard can rotate the link and disconnect guests. Removing an individual ends their session but they can use a valid invitation again.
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

## Session checks and tabletop controls

On the Windows dashboard, **Test connection** opens three guest sessions through the current Quick Tunnel in a temporary room. They exchange a ping, check that a covered token stays private, move a test token and reconnect one guest to confirm its position. The test removes the room and its sessions afterwards. It does not send campaign files or a DM session through Cloudflare. Results measure the host's route through the tunnel. A remote player's network may behave differently. Before a game, have a guest off your Wi-Fi join, drag an unlocked token and reload to check persistence.

- Shift-click pieces or use **Multi-select** and **Done**. Drag any selected piece to move the group. Ctrl/Cmd+C remembers the selected IDs within this scene. Ctrl/Cmd+V duplicates the current pieces with an offset. Right-click or long-press to paste at a chosen point.
- The DM can undo or redo the last 25 map edits per scene, including player moves, with the arrows or Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z. History resets on server restart. Fog, drawings, layers and token changes share this history.
- **All players** is the default movement setting. A single guest can be assigned by browser session. A lock blocks every guest. Anyone joining again with a fresh session needs reassignment. **Label** toggles the name under a piece.
- **Player view** is a read-only fog preview for the selected scene. Exit with Escape. **Center party on my view** and **Gather here** recenter the live scene while preserving each player's zoom. Colored cursors fade automatically.
- Use the library search box or folder menu to narrow the list. The folder icon on each asset moves it by name. Clear the name to unfile it.
- V selects, H pans, R measures, D draws, E erases, P pings, G toggles the grid, F fits the map and Escape clears selection.

## Running a manual encounter

**Combat** lists placed units. Click a row for its card. The DM can exclude scenery, hide a unit or adjust tie priority. Roll all, creatures or missing initiatives, or enter a result. Initiative alone writes a roll to the turn order. Choose Start, Next turn, Previous and End to drive combat. Reset clears initiatives. The last 100 rolls per scene are retained. Public results tied to a hidden token only appear when the token is visible. Generic dice are independent of selection. Choose visibility before rolling.

**Status requests** in Combat lets anyone flag a visible token. Choose the affected token, the change to review and an optional HP amount or a named condition to add or remove. Select **Notify DM & controller**. A bell opens pending updates. **Edit status** jumps to the token’s fields. Players can edit their own controlled tokens when **Edit own stats** is on. The DM can edit any token. Coordinate who makes each change, then use **Done** to clear the shared request. Neither sending nor clearing a request changes stats.

The DM also gets **Check roll** reminders for token rolls, critical rolls, general non-d20 rolls and recent public Beyond rolls matched to a token or labeled as damage, healing, saves or conditions. Initiative uses its separate tracker. A roll names the source. It cannot determine a hit or the affected token. Choose the target yourself. Private player rolls and unshared Beyond results do not generate DM alerts. For unreported actions or results outside Waystone, use Status requests. Requests appear in the current scene and the latest 100 pending entries are stored there.

A drop in HP or temporary HP while concentrating prompts a save review. Crossing zero HP and reaching three successes or failures prompts a life status review. The DM and controller see these prompts and scheduled condition reviews. Aiming hides the notice until you leave the preview. An outstanding round reminder is cleared on the card. Manual edits in Waystone never write back to Beyond.

**Reviewed damage** in Combat lets the DM choose targets, roll attack checks against their AC or saving throws against a DC, add damage dice by type, and select conditions to apply. Use the manual outcome option when importing a result or when a required modifier is unknown. Waystone rolls damage (per target for attacks and shared for area/save effects), applies known immunity, resistance and vulnerability from imported 5etools creature data, and shows roll totals, defenses and adjusted damage per target. Conditional or unspecified defenses pause the preview for a DM decision. Previewing, changing a defense decision or cancelling never changes HP or conditions. **Confirm and apply** commits the reviewed damage, uses temporary HP first, adds the chosen conditions, and raises the existing concentration/zero-HP reminders. The flow follows the room’s 2024 rules (or 2014 rules in a legacy room); compare special cases with the published rules and source references. It does not infer durations or unsupported effects, or spend resources. [5etools book and creature data](https://github.com/5etools-mirror-3/5etools-src/tree/main/data) supplies source-linked mechanics and stat-block defenses; it is not itself a rules authority.

**Follow turns** centers your own view when a visible unit starts its turn. It starts off in each scene and keeps the current zoom. Aiming and dragging take priority. In the DM Party panel, each character shows their controller, level and current combat details. If several tokens use the same character, check their individual cards in Combat.

**Life status** changes only the label. Choose Stable or Dead, then Recover or Revive to return to Active. HP and death saves remain separate. Under Reminders & rules, enter the round when you want to review the unit’s conditions. The reminder stays on the card until cleared, including between encounters. For overlapping effects, add up to 12 named reminders per token. For example, schedule a poison save for round two and a ward check for round four. Labels are visible to the DM and controller. Either can mark a due reminder Done when permitted. Clearing one reminder leaves the others and the conditions untouched. The concentration and exhaustion guidance follows the DM’s rules edition. Reviewed damage can apply explicitly selected conditions, but durations and other unsupported effects remain for the DM to track.

**Multi-select** lets the DM Shift-click several pieces, roll initiative for the selection or manually add or remove a named condition. The initiative command skips excluded units. Conditions are comma-separated. Removing one leaves the others in place.

**Disguises** keep a DM-owned NPC’s real name and portrait on the DM screen. Before showing the piece, pick it in Combat, enter a player-facing alias and choose a player portrait. The left image is the DM view and the right image is the preview. New disguises use Unknown figure by default. Choose a token image from the DM library for a custom disguise. Use **Set disguise** and then **Reveal** to put the disguised token on the map. **Reveal identity** removes the alias and shows the current artwork, including any active form.

The player view, initiative list, areas and roll labels use the alias. Controller notes and form names are withheld. Existing aliases keep their current art until updated. **Show current artwork** intentionally shares the real image. If another visible token or a shared form uses that image, players may already have it. Disguising a token cannot retract previously shared information. Map undo and redo keep the latest disguise.

**Action reference** in Actions includes common actions, movement, legendary timing, optional 2014 DMG maneuvers and martial house rules. Search by check or action and filter by cost. Confirm optional rules with the DM. The guide uses recognized skill modifiers and labels a bare d20 when the bonus is missing. Reach previews hide the panel during targeting. For a saved creature, put damage dice on the attack line or start the very next line with **Hit:** or **Damage:**. Leave a blank line before an unrelated roll. After the attack the roller can choose **Damage** or **Crit** directly on the result. These follow-up rolls preserve the original token and audience but do not apply damage; use **Reviewed damage** in Combat to resolve defenses and apply a confirmed result. No hit, save, resource use or status change is inferred from those standalone rolls.

**Actions** offers local templates and previews from rendered attacks and spells. Tap or drag on the map, use Pan to reposition and Fit to frame the caster and template. The map marks out-of-range targets in coral using straight-line distance. The guide never blocks a roll. When an action includes dice, choose the formula and audience in the bottom bar, then tap Roll. D20 tests support advantage and disadvantage. The number beside Roll is the server result for that specific roll. Back or Escape returns to the card and the full dice history. Shape and size are editable estimates. Circle uses radius, Cube uses side length, Line starts at five feet wide, Cone uses a width equal to its length. Highlights require at least half a square of overlap. Areas larger than 175 feet omit individual square shading. Pin areas in place or attach them to a unit. The turn ribbon offers the active unit’s last three previews during the session. In Actions, pin up to 12 Beyond rows per character. The player and DM share the list. A changed row must be pinned again. Bonus actions and reactions use the captured labels. The spell reference can match names from synced spell rows and show captured slot text. Confirm available slots on the actual sheet. Review edge cases manually. No targets, conditions or resources are changed. Beyond data depends on the rendered panels. Visit the desired sections in the DM browser and verify equipment, bonuses and spell details before play.

**Custom monster art.** In **Creatures → Unit editor**, choose **Homebrew** or select a bestiary entry. For a saved unit, choose **Edit copy** and give the copy a distinct name. Under **Custom portrait**, choose a PNG, JPEG or WebP up to 25 MB and 50 megapixels. The preview starts with a centered round crop. Use **Square** for full corners or adjust zoom and position. **Save creature** stores the cropped picture for future placements. Existing pieces keep their artwork. Only the crop leaves your browser.

**Fantasy names.** Select a token, tap its name, pick a species and use the dice button. Gender and variant are optional. Scroll to Monsters for creature styles. For groups, set Quantity above one and change **Group naming** from **Letters** to **Fantasy names**. Preview, edit or reroll before placement. Reroll all keeps typed names and saved encounter names. Beyond characters use manual renaming only.

The offline generator uses original naming patterns. To check coverage against the selected mainline 5etools sources, run `npx tsx audit-names.ts /path/to/data` with races.json and names.json from the revision in name-catalog.ts. The reference includes reprints. Run `npm run names` after building for the Chromium portrait and naming tests.

**Creature names.** The first token keeps its plain name. When another copy of the same creature is placed in that scene, Waystone uses letters such as Wolf A and Wolf B, then AA after Z. Each saved creature or uploaded token asset has its own sequence. Click the selected token’s name to rename it. Further placements, copies and removals keep the names of the remaining pieces. A copy of a renamed creature gets a fresh letter from the original creature’s sequence. Beyond characters keep their sheet identity. Prepared encounters save manual names in the optional `customName` field alongside the saved creature’s `name`. Existing custom and numbered names from older releases stay intact.

**Transfer collection** under Creatures exports the room’s saved units, tags, stats and portraits to a DM-only JSON file. In another room, import that file before loading an encounter that uses those names. Files are limited to 64 MB and the room can hold 200 saved units. Use unique unit names within the file and resolve conflicts with existing names before importing. If any unit is invalid the import stops before adding units. Keep exported files private and only transfer artwork and stats you have permission to use. Add comma-separated tags in the editor and click one to filter the collection.

**Creatures** can index multiple 5etools sources or load one bestiary book from the public GitHub mirror or a local JSON file. Search within the book by name, type, habitat, source, CR such as CR1/4 or size such as size2. Choose an exact CR or inclusive minimum and maximum ratings. Filters stay in this browser for this room until you select Clear filters. Reopen local books after switching panels. The full index resolves cross-book copies and common templates, including list edits, text substitutions, senses and selected skill proficiencies. Expand Skipped records to see missing dependencies or unsupported variants. Scaling armor class and HP formulas appear in the notes. Enter the appropriate numbers manually. Copied spell lists, reduced-threat combat stats and explicit XP values are supported. Core PHB, MM and DMG results follow the room edition, while other books remain available. Existing units and prepared encounters can still use the other edition. In 2014 rooms, saved creatures use the Dexterity modifier for initiative unless manually overridden. In 2024 rooms, their printed initiative bonus takes priority. Use sources and artwork you have permission to use. Check the stat block, edit rolls such as Bite [1d20+5] [2d6+3], optionally supply a portrait, then save. Unavailable art falls back to an initial. Saved units stay in the room. Deploy a group or import a prepared JSON array such as `[{"name":"Wolf","x":2,"y":3}]` referencing existing saved names and grid coordinates. Each name must match exactly one saved unit. Repeated rows can place multiple copies. A malformed file clears the old preview. Prepared units start hidden. The preview checks the entire token footprint against the calibrated map. Use **Fit group to map** to move an imported formation into bounds while preserving spacing. If it cannot fit, adjust the grid or file. Gray squares show existing tokens, including hidden ones. Gold circles indicate overlapping imported pieces. **Move preview to open space** searches within ten grid squares and keeps the formation together. It checks token footprints and map edges only. Review walls and terrain before placing. If imported pieces overlap each other, change their coordinates in the file or choose **Place hidden group with overlaps** for an intentional stack. Groups placed from the collection shift inward at edges and wrap to fit narrow maps. Trap and hazard templates start excluded from initiative. XP estimates use entered party levels and rated hostile units.

**Lighting** supports Bright, Dim and Dark scenes. In Combat → Light and senses, set bright light and the total outer dim radius in feet. For a torch with 20 ft of bright light plus 20 ft of dim light, enter 20 and 40. Use **Show my range overlay** for private distance guides. The outlines show maximum range. In Dark scenes the host checks walls, closed doors, windows and manual fog before sending tiles. A player needs a visible token they control to see past walls into lit areas with a clear line of sight. Manual fog always wins. Fog → Room fills an enclosed area of up to 4096 squares.

Darkvision shows darkness as dim and dim areas as bright. Blindsight, truesight and Devil’s Sight provide clear vision in range. Tremorsense shows distance only. Check the actual view with the player preview before play. Previously revealed data cannot be recalled.

**Wild Shape** uses creatures saved in the current room. Open Combat → Wild Shape on a token and preview a form. Share its stats and art to let the controller preview and apply it with Edit own stats enabled. Sharing follows the token if control changes. Revoking access prevents new transformations. Restore original separately to end an active form. A player can restore a form they applied. The DM can restore any form.

Check the edition, druid level, circle, CR and movement limits before applying. The guide is advisory and permits other transformations. Enter zero for absent flight or swimming speeds on custom beasts. Linked 2024 druids keep their Beyond HP. Other forms use saved HP where present. Manual overrides take priority. Review temporary HP, uses, excess damage, token size and reversion yourself. No resources are spent automatically.

### DM tools

Open **Tools** and choose an activity. Add a prepared feature to start playing immediately, including on an empty scene. Cards save their counters, notes and last result with the scene. Use **Copy card** and **Paste prepared card** in another scene, or export and import the JSON file. Expand **Setup and overrides** only when a value needs changing. **Token-specific controls** retain the private records for selected tokens.

- **Source library** can sync the 5etools JSON catalog to the host, or import a local JSON file or directory of permitted sources. Search names across the saved books and inspect the original records offline. Preparing a trap, object, siege weapon or vehicle opens its specialist activity. The cache and search endpoints are private to the DM.
- **Trap**, **Siege** and **Object** offer prepared traps by party tier, siege loading and aiming, and structural HP counters. Their source catalogues preserve the original descriptions, dice, and tables.
- **Vehicle**, **Naval** and **Aerial** include component HP, separate stations, crew, movement and private rolls from the source record. A prepared ship can track the number of actions its remaining crew can take.
- **Chase**, **Mob** and **Mass combat** can use selected scene creatures to initialize speed and Constitution, group size and target AC, or the 2017 UA challenge-rating battle ratings. Saved Dungeon Master's Guide tables offer urban and wilderness complications and instant group estimates, including Advantage and Disadvantage in 2024. Review the proposed setup. Track Dashes, group roll successes, battle rounds and morale on the cards.
- **Treasure** prepares individual treasure from each non-party creature's challenge rating once per scene. Generate a hoard for a chosen creature, review coin totals and party shares, copy the award, and mark it collected. Saved item and variant catalogues resolve grouped magic items and eligible equipment into concrete rewards. The edition controls the loot tables. Loot stays private until awarded by the DM.
- **Request a status review** sends a request to the DM and affected controller. Rolls and card actions do not alter token HP, conditions, resources or inventory.

## Playing and switching hosts

- Open **Layers** to place another imported map on the scene. Set width in squares, rotation in degrees and opacity from 0 to 1. Private layers are omitted when composing guest tiles. Layers are clipped at the scene boundary.
- The initiative ribbon tracks distance traveled during a turn. Dash changes the movement allowance and Rewind steps back one drop. These are guides. Use the room permissions to control player actions.
- The Beyond panel shows when sections were captured. Refresh requests read the currently rendered sheet. Using a saved roster while disconnected can admit a previously registered character until membership is checked again.
- Stop the host before exporting. **Export campaigns.cmd** copies all regular rooms, artwork and saved rules-library JSON into a new Transferred folder, regenerates invitations and omits login sessions. Give this private folder only to a trusted DM. Place it beside **Start transferred.cmd** in a fresh extracted build. That launcher saves progress inside the transferred folder and keeps backups in Transferred-backups. Copy both folders when updating. The regular launcher still uses the original library. The two copies do not synchronize.
- **Check storage.cmd** checks the regular library and offers to move unreferenced artwork to an archive under the Waystone application data folder. The archive still uses disk space.

- **Scenes** shows a thumbnail of each map composition. **Export private scene** downloads a tar archive containing one room, its scene, and referenced images. It includes DM secrets. Extract only a trusted archive into a fresh Windows release folder and launch **Start transferred.cmd**. The copy has a new invite and DM-owned tokens. It excludes the campaign link, character roster, sessions and roll history.
- Players can enable explored outlines in **Party**. Each browser remembers only grid coordinates it has seen since enabling the switch. Previously seen squares get a dashed boundary when covered. Disabling the option, leaving the scene or refreshing clears the history.
- **Start transferred.cmd** checks SQLite integrity and verifies WebP headers and file lengths. **Recover backup.cmd** copies the newest complete dated backup to a fresh Transferred folder. It skips unfinished snapshots and leaves the original library intact. For a transferred game put Transferred-backups in a fresh installation first. Keep both installations until recovery is verified.

### Updating only Waystone Beyond

For the desktop app, it downloads and replaces the extension files for you. In `chrome://extensions`, click **Reload** on Waystone Beyond, then refresh the Waystone dashboard and open Beyond campaign and character tabs in that profile. Reconnect in **Party** if prompted. For portable installs, extract **Waystone-Beyond.zip** and replace the files in the folder originally loaded in Chrome. Game Log reports the active campaign reader version. Waystone Beyond 1.2.4 retries failed character tab openings and uses a foreground tab when background opening fails or a sheet remains unread. Use **Open sheet** on a waiting character card if a browser still leaves it unopened.

Keep one tab open for the campaign. When you reconnect, Waystone Beyond reuses the campaign tab if its reader responds, preserving the expanded Game Log. It asks existing character tabs to send a fresh snapshot. If an open tab has no active reader, the extension opens a new sheet in the background without reloading the old tab. If stats are still blank, bring the sheet forward and refresh it once.

### D&D Beyond Game Log (experimental)

Update both the Windows host and Waystone Beyond. Stop the old host with Q then Enter. Extract Waystone-Windows-x64.zip to a fresh folder and run Start Waystone. Copy the included Waystone Beyond files into the extension folder already loaded in Chrome. Click Reload at chrome://extensions and refresh the Waystone and Beyond tabs in that profile.

1. Connect the campaign in Party. On the DM laptop keep the Beyond campaign tab open with its Game Log expanded.
2. In Waystone open Library → Game Log → Start log sync. Wait for Connected before rolling. Players can open Game Log on a laptop, tablet or phone without installing anything.
3. Optionally enable Auto-apply public initiative. Place one visible token for each character in the live scene. New public initiative rolls can replace earlier Beyond results. Manual entries and Waystone rolls take priority. Reconnecting resets this option.

The extension reads completed dice results visible on the campaign page. It can miss rolls when the tab sleeps or Beyond changes its layout. Only recent results with a clear public audience and timestamp are automatically shared. The initial snapshot, older rolls and unclear audiences stay in DM view for review. Recognized private rolls stay DM-only. Hiding a previously shared result cannot retract what players have already seen.

The room saves up to 100 results locally. Clear Beyond log removes that history from the room and leaves initiative unchanged. Damage, healing and other outcomes stay manual. Nothing is written back to Beyond.

Tested with simulated campaign pages and separate DM and player sessions. Live campaign compatibility still needs confirmation.

## Tabletop shortcuts and release tests

Type **P** then Enter in the original host window to print a fresh private dashboard link without opening the default browser. Paste it into the profile running Waystone Beyond. Keep the link private. Starting a second host is unnecessary.

On a unit card, Shift-click a d20 roll for advantage or Ctrl/Cmd-click for disadvantage. Touch players can use the roll mode selector. The ribbon shows **Your turn** or **Up next** from the visible order. For dual-range weapons, the solid ring is normal range and the dashed ring is long range. The player chooses whether to roll with disadvantage.

Run `npm run verify` for the regular suite. On a test machine that supports unpacked extensions, run `npx playwright install chromium --no-shell` and `npm run extension` after the build with port 3377 free. The test uses an isolated profile, the real extension, a loopback host and simulated campaign pages. Windows release builds also exercise the previous and current Windows binaries with a disposable library, uploaded artwork, scene export and backup recovery.

See the [live test backlog](LIVE-TESTS.md) for checks to run when the DM laptop and player devices are available.
