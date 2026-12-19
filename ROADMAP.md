# Waystone roadmap

Current release [v0.10.1](https://github.com/corrida-repos/dndvtt/releases/tag/v0.10.1) · [Windows download](https://github.com/corrida-repos/dndvtt/releases/latest/download/Waystone-Windows-x64.zip) · [Hosting and play guide](README.md)

## 1. Real-world multiplayer testing

The Windows connection test passed with three simulated guests and a 221 ms ping. A full session with remote players is still open.

- [x] **Compare local multiplayer views.** A simulated phone moves a token. Laptop and tablet clients verify the position and reload. The DM and all three clients agree on the saved drawing and the coordinates of a new ping. See [the multiplayer test](smoke.ts).
- [ ] **Play over the public tunnel.** Host on the DM’s Windows laptop. Join the same room from a remote laptop, tablet and phone. Check that moves, drawings and pings agree. Disconnect and rejoin one player and verify the last position persists.
- [ ] **Check permissions and fog.** Have a guest upload and place a token, move another unlocked piece and try a DM-locked piece. Use a fresh guest session to confirm covered artwork and hidden token placements never reach the browser. Reveal an area and check the new view.
- [ ] **Verify the live Beyond roster.** The DM’s Chrome test found all five characters. Elowen’s stats appeared after refreshing her sheet. Repeat from a cold start and after reconnecting with tabs already open. Record any manual refresh needed. Check updated artwork, multiclass stats, missing sections, spells, slots and removal from the roster.
- [ ] **Verify the live Beyond Game Log.** Keep the campaign log expanded on the DM laptop. Roll on Beyond from each player device. Compare the roller, action, formula, breakdown and total in Waystone. Check grouped attacks and damage, private rolls, unclear audiences, refreshes and duplicate entries. Record any missed or incorrectly shared rolls.
- [x] **Simulate Beyond initiative and reconnect.** The player sees a second public roll replace the first. Later rolls leave manual and in-app results intact. Reconnect reuses the campaign tab, resets automatic initiative and preserves the log without duplicate rolls. Server tests cover excluded, hidden, fog-covered and duplicate tokens, including a reveal after a missed roll.
- [ ] **Verify initiative end to end.** Enable automatic initiative, roll and reroll on Beyond, then set a manual value and roll again. Confirm only a unique visible campaign token updates, manual and in-app values win, and a reconnect never replays old rolls into combat.
- [x] **Verify upgrades and recovery.** The [Windows package check](https://github.com/corrida-repos/dndvtt/actions/runs/50312323781/job/155194011017) created a disposable v0.2.1 library, upgraded it with the v0.3.0 server, opened an exported scene and a restored backup, then verified the original room and artwork again.

## 2. Tabletop usability

- [ ] **Check status updates during play.** Send a named condition and an HP request. Confirm only the DM and controller see them, agree who will edit and check Done clears both views. Check the alert volume during a full combat round. Test a private scene preview while the live scene has pending requests. Each scene currently has its own queue.
- [x] **Simulate touch movement.** In Chromium, pinch to zoom and drag the active character twice in portrait and landscape at phone and tablet sizes. Verify both the DM and player see the first move after one Rewind and the starting position after two.
- [ ] **Check physical touch controls.** Rotate a phone and tablet. Pan, pinch to zoom, drag a token twice and tap Rewind once. Only the last move should be undone.
- [x] **Simulate targeting on a map layer.** Load a masked map tile, open a pinned Fireball across five viewport sizes and roll privately. Check a bonus action and reaction at phone width. Verify the caster stays visible, the panel closes and Back returns to the same character with the pin intact.
- [ ] **Check the action menu during play.** Choose a pinned spell, bonus action or reaction on a layered map. The menu should close for targeting. Keep the caster, area of effect and dice controls visible together. Aim, change dice, roll, then return to the action list without losing the selection.
- [ ] **Check long character names on real devices.** Open Elowen’s card in the DM Party panel and player Character panel. Verify the full name wraps and the portrait, HP, AC, speed, six ability scores, expanded sections and Refresh snapshot button fit without horizontal scrolling.
- [ ] **Check startup and browser profiles.** Open Waystone in the wrong Chrome profile, switch to the profile with the extension and reopen the dashboard on the running host. Try **Start with chosen profile.cmd** and paste the printed link into the correct profile. The Windows host test verifies the duplicate-launch instructions and single-use sign-in.

## Butler comparison and follow-up work

Compared Waystone with the [Butler feature list F1–F16](https://github.com/corrida-repos/owlbear-rodeo-butler/blob/522516e27a7fd068f813b216c23861acad8b1601/docs/ROADMAP.md) and its [play guide](https://github.com/corrida-repos/owlbear-rodeo-butler/blob/522516e27a7fd068f813b216c23861acad8b1601/docs/USAGE.md). Each row separates exercised behavior from remaining differences. These are candidates for the backlog, subject to the manual play rules below.

| Butler area | Exercised in Waystone | Missing behavior or next check |
| --- | --- | --- |
| F1–F2 · Stat blocks and cards | Bestiary conversion, skills, spells, rendered sheet updates, player card layout | Skipped records show their names, sources and reasons. Check action and trait coverage against additional books. |
| F3 · Rolls | Shift, Ctrl and Cmd card rolls, critical dice, public, DM + roller and private audiences | Attack results offer damage and critical dice to the roller. Check multi-line and unusually formatted attacks. |
| F4–F5 · Initiative and turns | Initiative groups, ties, reset, round transitions, active token, player end turn, hidden opponent and controller reassignment during turn notices | Opt-in Follow turns centers visible units. Check turn notices with several human players. |
| F6 · Health | Manual HP, temporary HP, death saves and overrides survive a turn cycle. Zero HP, recovery and three successes or failures trigger reviews | Stable, Dead, Recover and Revive preserve HP and death saves. Check labels during a live session. |
| F7 · Identity | Character artwork refresh, token labels and movement control | Alias masking covers token and asset names, tracker, controller notes, form, area and roll labels. New disguises can use an anonymous or alternate portrait. Check reveal timing when several creatures share artwork. |
| F8 · Collection | Save and deploy a hidden group, reveal one piece, use saved form stats | Searchable tags and DM-only collection transfer include stats and portraits. Encounter files still require matching saved names. Check large collections near the size limit. |
| F9 · Editions | XP budgets, 2014 group-size adjustment, both mob estimates | Edition filters and creature initiative modifiers have regression tests. Check other-edition warnings with published encounters. |
| F10 · Token actions | Group edits, lock, controller assignment and undo | Selection-wide initiative and named condition edits are available. Confirm that large selections fit comfortably on smaller laptops. |
| F11 · Conditions | Named condition requests, concentration reminders after HP reductions and manual effects | One general review plus up to 12 named effect reminders per token. Check review volume and timing in long encounters. Concentration and exhaustion guidance follows the edition. |
| F12–F13 · Players and party | All six permission switches, limited tracker entries, roster membership, player refresh and shared DM/controller requests | Party shows controller, level, temporary HP, initiative and conditions. Check readability with a full party on a laptop. |
| F14 · Movement | Dash, movement distance, rewind and touch drags | Compare movement feedback on actual phones. Preserve last-move undo. |
| F15 · Character refresh | Players request refresh through the DM’s paired extension | Confirm against a signed-in campaign. The DM laptop remains the only extension install. |
| F16 · Search | Imported variants, abilities and senses. Combined type, source, CR, habitat, size and spellcaster filters | Fractional CR ranges, per-room filter recall and clearing. Full-index validation covers 115 books. Seven records lack usable Dexterity. Recheck after source updates. |

### Additional play guide differences

- **Action menu and targeting.** All seven local template shapes passed on a layered map. Repeat with pinned actions during live play. The searchable reference covers common actions, optional maneuvers, legendary timing and martial house rules with costs and checks. Check individual legendary costs on complex stat blocks and more Beyond skill formats. Preserve the unobstructed map preview.
- **Lighting.** Tests cover bright and dim radii, darkvision, blindsight, truesight, Devil’s Sight, private outlines, walls, windows and manual fog. Tremorsense shows distance only. The five-viewer benchmark records host calculation time. Check rendering on a large map and compare the DM preview against each physical player device.
- **Forms.** The DM can share individual saved forms with a token controller. Mobile browser tests cover preview, application, restoration and revocation. Check the advisory 2014 and 2024 guide against live multiclass sheets, including Moon druids. Keep temporary HP, uses, size and reversion manual. Check the need for sharing individual attack descriptions without exposing private notes.
- **DM tools.** Private trackers cover traps, objects, treasure, vehicles, morale, mobs, chases, ships, aerial encounters and formations. The 5etools reference covers traps, hazards, objects, vehicles and upgrades. Nested tables use labeled columns and row-specific rolls. Check unusual book formats and tables with wide descriptions. Check whether groups need separate damage and orders for multiple stations on one ship. Chase roles, officer names, commanders and formation rosters are manual. Test the handoff from private rolls to status requests during a full round. Keep adjudication with the table.
- **Encounter preparation.** Browser tests confirm that missing names block placement, hidden creatures stay out of guest data, and exported names and coordinates match the import. Switching to another live scene and back preserves the active unit and round. Duplicate names now block ambiguous placement. Invalid imports clear the old preview. Encounter previews check the full token footprint and can move a group inside the map while keeping its spacing. Check overlap with existing pieces when placing large groups.

### Repeatable audit

Run `npm run verify` with Node 24, Chromium and free loopback ports 3377 and 3719. The original five action and tool failures are regression tests in [combat.test.ts](combat.test.ts). Run `npm run extension` on a test runner with Playwright Chromium installed and unpacked extensions allowed. See the [release checks](.github/workflows/windows-release.yml). Use synthetic campaigns for automation. Run `npx tsx audit-bestiary.ts /path/to/data/bestiary` against a local 5etools copy to list skipped records and check every loaded creature against the saved-unit schema. Record physical devices and live Beyond results separately.

## Shipped capabilities to preserve

| Area | Expected behavior |
| --- | --- |
| Hosting | One active DM per game, private local dashboard, persistent rooms and artwork on the host laptop. Free Cloudflare Quick Tunnel links change on restart. Players join by invitation without installing anything. Unlinked rooms accept display names. |
| Maps and tokens | Upload maps, align grid size and offsets to the printed squares, and zoom freely. One tabletop inch corresponds to one square representing five feet in game. Both DM and players can upload and place tokens. Movement snaps to the grid. Anyone can move an unlocked piece by default. The DM can lock or assign pieces. |
| Visibility and tools | Manual fog, server-masked map tiles, hidden token filtering, player-view preview, drawing, pings, undo and redo, layers, lighting, sight and scene switching. Re-covering a square cannot retract previously visible data. |
| Campaign access | The DM links a D&D Beyond campaign. Players select any available roster character or paste a matching sheet link without individual approval. The DM’s extension reads artwork and stats from open tabs. Invite holders can claim available characters without proving ownership. |
| Actions and combat | Show available actions, range, area previews and dice choices. Support pins, bonus actions, reactions, roll visibility, manual encounter tools and turn tracking. In-app initiative rolls set turn order automatically. |
| Beyond Game Log · [v0.2.0](https://github.com/corrida-repos/dndvtt/releases/tag/v0.2.0) | Experimental read-only sync of completed dice results. Search the last 100 imported results. Recent clearly public rolls can be shared automatically. History and unclear audiences require DM review. Recognized private rolls stay DM-only. Public initiative import is optional. |
| Character cards · [v0.2.1](https://github.com/corrida-repos/dndvtt/releases/tag/v0.2.1) | Long names wrap beside the portrait. Browser tests check the DM panel and player widths of 320, 412, 768 and 1366 pixels for horizontal overflow. |

## Status update policy

Players can change stats on tokens they control when Edit own stats is enabled. The DM handles other units. Notify the DM and the affected controller when a change is requested. Keep the target and outcome manual. A roll reminder is a prompt to check what happened. It never means an attack hit or a condition took effect. Preserve private rolls and hidden tokens. For actions outside the log or without a roll, use Combat → Status requests.

## Recent fixes and regression checks

- [x] Waystone Beyond 1.2.1 reconnects through the existing campaign tab. The [release workflow](https://github.com/corrida-repos/dndvtt/actions/runs/50432968779) verified a Windows upgrade from v0.10.0 and an unpacked Chromium extension against sample pages. The original roll appeared once and a new roll arrived after reconnecting.

- [x] Detect 15-foot emanations and 10-foot cylinders instead of defaulting to a 20-foot range.
- [x] Distinguish normal and long weapon range. Cover the 80, 85, 320 and 325 ft boundaries of an 80/320 ft weapon.
- [x] Keep a weapon’s +1 enhancement separate from its explicit +7 attack modifier and damage dice.
- [x] Accept a Wind direction roll for a 64-character participant.
- [x] Give a readable message when a second host encounters an occupied port. Type **P** then Enter in the original window to obtain a new one-use link for a different profile.
- [x] Show all four 2014 XP thresholds. Four level-three characters facing CR 1 and three CR 1/2 units should see 1,000 adjusted XP and Hard.

## Automation and delivery rules

- Keep decisions with the table. Show what to roll and let users roll it. Never infer hits or automatically apply damage, healing, conditions, resource spending or other outcomes from inputs or roll results.
- Only populate stats from synced D&D Beyond sheets, 5etools stat blocks or saved units. Initiative is the explicit roll-to-tracker exception. Keep Beyond read-only.
- Push changes directly to `main`. Publish downloadable builds as versioned GitHub Releases with the Windows package, extension and checksums.

## Development evidence

The [v0.10.0 release checks](https://github.com/corrida-repos/dndvtt/actions/runs/50431712906) cover Windows upgrade from v0.9.0, recovery, duplicate launch, one-use profile sign-in and the unpacked extension. The profile test uses separate sessions against the packaged host with automatic browser launch disabled. Actual Chrome profile selection still needs a hardware check.

All 58 unit and host tests, the synthetic campaign and the multiplayer suite passed. Tests fit 100 hidden tokens into a map corner and undo the placement. A pending damage review stays with the live scene while the DM previews another scene. After returning, controller dismissal clears both views without changing HP. A separate reference audit found 24 tables with 136 rows across 225 records. Every row matched its column count and the dice engine accepted all 384 roll choices, including repeated dice in different rows.

The [v0.9.0 release checks](https://github.com/corrida-repos/dndvtt/actions/runs/50431024163) passed the Windows upgrade from v0.8.0, recovery and unpacked extension tests. All 56 unit and host tests, the synthetic campaign and the multiplayer suite passed. Tests check anonymous and custom portraits, denial of original image requests, map undo and redo, explicit reveal, both images in a private scene export, and independent round reminders that leave conditions unchanged.

The multi-book audit read 4,692 records across 115 books. Of those, 4,685 passed the saved-unit schema. Five WDH entries and two WoW forms lacked usable Dexterity data and were skipped. The importer keeps variable HP and armor formulas in notes and handles additional inherited spells, skills, text changes and reduced-threat templates. Schema validation does not establish exact rules parity. Compare named variant actions and special abilities with their source text.

The [v0.8.0 Windows and extension checks](https://github.com/corrida-repos/dndvtt/actions/runs/50386589271) passed, including upgrade from v0.7.0 and recovery. All 52 unit and host tests, the synthetic campaign and the multiplayer suite passed. Browser checks cover private mob saves, loading a local trap, sending a resource review to the affected player, a simulated ship catalog download, station orders, officer names, chase roles and formation notes. The controller received the request without the private roll.

A separate check loaded 118 traps and hazards, 70 vehicles and upgrades and 37 objects from the 5etools mirror. The dice engine accepted all 345 extracted formulas. Compare complex tables and context-dependent effects against the original books before relying on them.

The [v0.7.0 release checks](https://github.com/corrida-repos/dndvtt/actions/runs/50385106850) passed the Windows upgrade from v0.6.0, recovery and unpacked extension tests. All 50 unit and host tests, the synthetic campaign and the multiplayer browser suite passed. Tests sample masked map pixels and check guest access to token and form portraits before and after permissions change.

Run `npx tsx lighting.bench.ts` to check the visibility calculation on a 200 × 200 map with 50 light sources, 20 walls and five viewers. Reusing the intersection helper reduced the median for all five views from about 1.6 seconds to 95 ms in a local comparison. The visible and dim cell lists matched exactly. The benchmark excludes rendering and network delay.

A separate import check against the two core 5etools monster books accepted all 450 MM and 503 XMM records, including 191 beasts, through the saved-unit schema. Individual rules and descriptions still need review. Nine MM creatures describe Devil’s Sight as a trait without a separate range. Use Light and senses to set that range manually.

The [v0.6.0 release checks](https://github.com/corrida-repos/dndvtt/actions/runs/50382136975) passed the Windows upgrade from v0.5.0, recovery and unpacked extension tests. All 45 unit and host tests, the synthetic campaign and the multiplayer browser suite passed. Tests compare portrait pixels and stats after collection transfer into a second room, verify invalid imports leave the collection unchanged, inspect guest data before and after revealing an alias, switch editions during a search and exercise group initiative and condition edits. In the action guide test, each of seven template shapes fit between the title and controls on a layered map. The player received no local targeting preview.

The [v0.5.0 release checks](https://github.com/corrida-repos/dndvtt/actions/runs/50316275839) passed the Windows upgrade from v0.4.0, recovery and unpacked extension scenarios. All 40 unit and host tests passed. In the simulated campaign, the DM requested four temporary HP and the player manually entered four. The updated value appeared in Party. The multiplayer suite sent a Poisoned request, checked two unrelated guests, restarted the host, denied dismissal with player stat editing disabled, then allowed the controller to dismiss it. The condition stayed unset throughout.

The [v0.4.0 workflow](https://github.com/corrida-repos/dndvtt/actions/runs/50315008107) verified the Windows upgrade from v0.3.0, backup recovery and the unpacked extension. The multiplayer suite checks camera centering without a zoom change, remembered fractional CR ranges, duplicate creature names and malformed encounters. The campaign test covers life labels, initiative, level, controller and condition reminders.

- [Multiplayer regression tests](smoke.ts) use a disposable room and separate DM and guest sessions. After restarting the server, the test disables and restores each of upload, movement, drawing, template sharing, stat editing and ending a turn. It verifies the rejection and the effect of the allowed action in the same session. These are local browser and socket checks. The public tunnel and hardware checks remain open.


The v0.3.0 audit passed 37 unit and host tests, the campaign browser scenario and the multiplayer smoke suite. The [release workflow](https://github.com/corrida-repos/dndvtt/actions/runs/50312323781) additionally tested the packaged Windows server and the [unpacked extension](https://github.com/corrida-repos/dndvtt/actions/runs/50312323781/job/155193524316). The extension used local sample pages for pairing, HP changes, a public initiative result and reconnecting with a sheet already open. The checkboxes above for the public tunnel, physical devices and the signed-in campaign require separate live evidence.


- The connection test exercises three isolated guests, fog, token movement and reconnection. Browser tests exercise touch controls, area previews and the turn ribbon using emulated devices.
- Simulated Beyond pages exercise campaign membership, stat and portrait updates, pinned actions, grouped rolls, duplicate detection, sharing, privacy and initiative. Live compatibility remains open above.
- Scenes have private thumbnails, standalone exports and optional local outlines of explored squares. Tests check archive extraction, visibility and guest access restrictions.
- The creature index resolves cross-book variants and common templates. A sample of eight source books resolved 1,431 records including 199 variants. Comparisons covered 4,283 HP, AC and Dexterity values. Unsupported instructions still cause the affected record to be skipped.
- Backup recovery has been tested with incomplete copies, missing artwork and truncated images on Linux.
