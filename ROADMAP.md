# Waystone roadmap

[Releases](https://github.com/corrida-repos/dndvtt/releases) · [Portable Windows v0.14.0](https://github.com/corrida-repos/dndvtt/releases/download/v0.14.0/Waystone-Windows-x64.zip) · [Hosting and play guide](README.md)

## Live verification

[Saved live test backlog](LIVE-TESTS.md) · DM laptop, Beyond, remote players and combat. Keep these checks separate from automated results. Add new hardware and live play checks there as they arise. Continue development while they wait.

### Signed-in Chrome findings · 20 December 2026

[Live results](LIVE-TESTS.md#latest-live-results--21-december-2026) include the original one-device run and the later confirmed 1.2.3 reader in the integrated browser. Historical roll names and collapse stability passed. New explicitly public and private rolls remain open.

- [x] **QA-01 · Preserve action names.** Inspected the signed-in campaign's current action elements and added parser coverage for Initiative, Longsword to hit and damage in expanded and collapsed entries. The extension regression passes with the observed markup. The confirmed 1.2.3 integrated browser reader imported named attacks, initiative and skills from the real campaign.
- [x] **QA-02 · Prevent duplicate rolls.** The server and extension tests preserve the detailed result after collapse, distinguish equal results in the same second and retain zero. Legacy labels are upgraded when a compatible record is unambiguous. Live check 3 remains open for the updated extension.
- [ ] **QA-03 · Verify initiative eligibility.** With an independent guest and one matching visible token, the live public initiative roll of 19 could be confirmed and applied manually. A later public roll of 8 did not replace manual 17. Actual campaign rows omit the audience marker. Explicit-public automatic application, rerolls, zero, hidden/duplicate matches, manual/in-app precedence and historical replay pass in fixtures.
- [ ] **QA-04 · Verify audiences and grouping.** The live campaign rendered public initiative and self-only Athletics with the same audience markup. Both remained in DM view until the DM explicitly shared the public results. The guest received only those two; the private result was absent. Live grouped attacks and independent Beyond player devices remain open.

- [x] **QA-05 · Check automatic snapshots** (2, 5). A new disposable host paired with the actual signed-in campaign and all five snapshots appeared automatically. Reconnect reused the five existing campaign tabs. Player-initiated refreshes and physical devices remain on the live checklist.
- [x] **QA-06 · Allow dice changes during targeting** (12). [AimDice](Aim.tsx) accepts a modified formula, rejects out-of-range dice, retains the selected audience and uses the original pinned action. The campaign browser regression passes. Physical-device review remains under live check 12.
- [ ] **Keep Invite responsive** (6). The local session stalled at a browser alert. Check successful copying, clipboard fallback and tunnel startup independently. Verify a remote guest can join.
- [ ] **Finish independent and device checks** (6–11, 13–17, 19–22). Verify fog and private data in fresh guest sessions, physical touch controls, a full round, prepared encounters, skills, reference tables and portrait framing.

## 1. Real-world multiplayer testing

The Windows connection test passed with three simulated guests and a 221 ms ping. A full session with remote players is still open.

- [x] **Compare local multiplayer views.** A simulated phone moves a token. Laptop and tablet clients verify the position and reload. The DM and all three clients agree on the saved drawing and the coordinates of a new ping. See [the multiplayer test](smoke.ts).
- [x] **Simulate Beyond initiative and reconnect.** The player sees a second public roll replace the first. Later rolls leave manual and in-app results intact. Reconnect reuses the campaign tab, resets automatic initiative and preserves the log without duplicate rolls. Server tests cover excluded, hidden, fog-covered and duplicate tokens, including a reveal after a missed roll.
- [x] **Verify upgrades and recovery.** The [Windows package check](https://github.com/corrida-repos/dndvtt/actions/runs/50312323781/job/155194011017) created a disposable v0.2.1 library, upgraded it with the v0.3.0 server, opened an exported scene and a restored backup, then verified the original room and artwork again.

## 2. Tabletop usability

- [x] **Crop custom monster art.** Preview the centered round crop in the creature editor, adjust zoom and position or choose square. Save the crop with the creature and use it for subsequent placements.
- [x] **Generate fantasy names offline.** Rename a token or preview a whole group. Keep letters as the default. Offer a searchable species list, a separate Monsters section and optional gender and variant choices. Preserve manual names on bulk reroll and encounter import.

- [x] **Simulate touch movement.** In Chromium, pinch to zoom and drag the active character twice in portrait and landscape at phone and tablet sizes. Verify both the DM and player see the first move after one Rewind and the starting position after two.
- [x] **Simulate targeting on a map layer.** Load a masked map tile, open a pinned Fireball across five viewport sizes and roll privately. Check a bonus action and reaction at phone width. Verify the caster stays visible, the panel closes and Back returns to the same character with the pin intact.

## Butler comparison and follow-up work

Compared Waystone with the [Butler feature list F1–F16](https://github.com/corrida-repos/owlbear-rodeo-butler/blob/522516e27a7fd068f813b216c23861acad8b1601/docs/ROADMAP.md) and its [play guide](https://github.com/corrida-repos/owlbear-rodeo-butler/blob/522516e27a7fd068f813b216c23861acad8b1601/docs/USAGE.md). Each row separates exercised behavior from remaining differences. These are candidates for the backlog, subject to the manual play rules below.

| Butler area | Exercised in Waystone | Missing behavior or next check |
| --- | --- | --- |
| F1–F2 · Stat blocks and cards | Bestiary conversion, skills, spells, rendered sheet updates, player card layout | Skipped records show their names, sources and reasons. The 115-book action audit includes spell charges and ritual details. Recheck after upstream changes. |
| F3 · Rolls | Shift, Ctrl and Cmd card rolls, critical dice, public, DM + roller and private audiences | Attack results offer damage and critical dice to the roller. Tests cover explicit hit and damage continuations and two different attacks on a card with the same d20 modifier. |
| F4–F5 · Initiative and turns | Initiative groups, ties, reset, round transitions, active token, player end turn, hidden opponent and controller reassignment during turn notices | Opt-in Follow turns centers visible units. Check turn notices with several human players. |
| F6 · Health | Manual HP, temporary HP, death saves and overrides survive a turn cycle. Zero HP, recovery and three successes or failures trigger reviews | Stable, Dead, Recover and Revive preserve HP and death saves. Check labels during a live session. |
| F7 · Identity | Character artwork refresh, token labels and movement control | Alias masking covers token and asset names, tracker, controller notes, form, area and roll labels. New disguises can use an anonymous or alternate portrait. Check reveal timing when several creatures share artwork. |
| F8 · Collection | Save and deploy a hidden group, reveal one piece, use saved form stats | Searchable tags and DM-only collection transfer include stats and portraits. Encounter files still require matching saved names. Transfer tests cover 200 units, refusal of a 201st unit and duplicates within a file. |
| F9 · Editions | XP budgets, 2014 group-size adjustment, both mob estimates | Edition filters and creature initiative modifiers have regression tests. A 100-token prepared encounter checks that the warning follows edition changes without blocking placement. |
| F10 · Token actions | Group edits, lock, controller assignment and undo | Selection-wide initiative and named condition edits are available. Confirm that large selections fit comfortably on smaller laptops. |
| F11 · Conditions | Named condition requests, concentration reminders after HP reductions and manual effects | One general review plus up to 12 named effect reminders per token. Check review volume and timing in long encounters. Concentration and exhaustion guidance follows the edition. |
| F12–F13 · Players and party | All six permission switches, limited tracker entries, roster membership, player refresh and shared DM/controller requests | Party shows controller, level, temporary HP, initiative and conditions. Check readability with a full party on a laptop. |
| F14 · Movement | Dash, movement distance, rewind and touch drags | Compare movement feedback on actual phones. Preserve last-move undo. |
| F15 · Character refresh | Players request refresh through the DM’s paired extension | Confirm against a signed-in campaign. The DM laptop remains the only extension install. |
| F16 · Search | Imported variants, abilities and senses. Combined type, source, CR, habitat, size and spellcaster filters | Fractional CR ranges, per-room filter recall and clearing. Full-index validation covers 115 books. Seven records lack usable Dexterity. Recheck after source updates. |

### Additional play guide differences

- **Action menu and targeting.** All seven local template shapes passed on a layered map. Repeat with pinned actions during live play. The searchable reference covers common actions, optional maneuvers, legendary timing and martial house rules with costs and checks. The source audit retained 424 legendary action names with printed costs. Compare skill formats against live Beyond sheets. Preserve the unobstructed map preview.
- **Lighting.** Tests cover bright and dim radii, darkvision, blindsight, truesight, Devil’s Sight, private outlines, walls, windows and manual fog. Tremorsense shows distance only. The five-viewer benchmark records host calculation time. Check rendering on a large map and compare the DM preview against each physical player device.
- **Forms.** The DM can share individual saved forms with a token controller. Mobile browser tests cover preview, application, restoration and revocation. Check the advisory 2014 and 2024 guide against live multiclass sheets, including Moon druids. Keep temporary HP, uses, size and reversion manual. Check the need for sharing individual attack descriptions without exposing private notes.
- **DM tools.** Private trackers cover traps, objects, treasure, vehicles, morale, mobs, chases, ships, aerial encounters and formations. The 5etools reference covers traps, hazards, objects, vehicles and upgrades. Nested tables use labeled columns and row-specific rolls. The reference audit checked 225 records and 136 rows. Check wide tables on the DM laptop. Check whether groups need separate damage and orders for multiple stations on one ship. Chase roles, officer names, commanders and formation rosters are manual. Test the handoff from private rolls to status requests during a full round. Keep adjudication with the table.
- **Encounter preparation.** Browser tests confirm that missing names block placement, hidden creatures stay out of guest data, and exported names and coordinates match the import. Switching to another live scene and back preserves the active unit and round. Duplicate names now block ambiguous placement. Invalid imports clear the old preview. Encounter previews check the full token footprint and can move a group inside the map while keeping its spacing. The DM preview flags internal overlaps separately from existing tokens, offers a nearby clear position when available and allows deliberate stacking.

### 28 December 2026 audit

- **Release boundary.** Audited source `ac235f2d179af80445368b91071f12a125e1f842` includes the 26 December merge and the native desktop Beyond browser. The latest Windows installer is [v0.15.8](https://github.com/corrida-repos/dndvtt/releases/tag/v0.15.8) at `fa12eed7502323098e22100eada634b4f8be51e2`. It uses the DM-side extension and predates the native browser, layered artwork variants and temporary transformations. Browser and portable hosting still have an extension path on main. Native bridge and installed Windows runtime need separate Windows evidence.
- **Multiplayer first.** The map change added a second query parameter to the DM preview tile request. The smoke assertion now checks the parsed player parameter. With that correction, Chromium reproduced the 44 px Library control extending about 18 px past the edge of a 320 × 568 player viewport. Keep the bounds assertion and investigate toolbar layout. [Smoke test](smoke.ts)
- **Map versions and forms.** In independent Chromium contexts, the DM received annotated art and the player received clean art. Both used the same calibrated grid and color landmark even when the clean artwork had half the resolution. Direct guest requests for both original map files were denied. Scene transfer retained both art versions and the active temporary form. An art-only replacement retained HP 25 and AC 12. An explicitly chosen, already shared form switched them to 73 and 19. With Edit own stats disabled, both new transformations were denied. Restoration still returned the original art and stats after disabling that permission. [Focused fixture](variants.browser.ts)
- **Decision for DM review.** Sharing a saved form grants the controller access to select and apply it. A controller's click changes form stats immediately when allowed, without asking the DM each time. Restoration is also an explicit controller action and remains available after stat editing is disabled. Keep art-only changes independent of stats. Before introducing automatic transformations, review whether stat-changing uses and restorations should instead create a DM approval request. No policy change was made in this audit.
- **Rules review.** Current reviewed damage handles attacks against AC, saves against DC, typed defenses and uncertain modifiers, preview and explicit application. Coverage verifies preview and cancellation leave state unchanged. The next comparison should cover reviewed healing, resource and duration adjudication, and edition-specific Wild Shape eligibility, HP/temp HP, uses and reversion. Butler documents those Wild Shape workflows. Keep 2024 primary, check 2014 compatibility and require explicit DM confirmation before any automated stat change. [Gameplay handover](GAMEPLAY-AUTOMATION-HANDOVER.md)
- **Butler comparison.** Rechecked F1–F16 and the play guide at `1f6a2a383f13543d1d0d4a60a7a267427ab2d638`. The two requested files have no diff from the previous audit baseline. Butler's player-side Beyond sync remains an intentional integration difference. [Play guide](https://github.com/corrida-repos/owlbear-rodeo-butler/blob/1f6a2a383f13543d1d0d4a60a7a267427ab2d638/docs/USAGE.md) · [Roadmap](https://github.com/corrida-repos/owlbear-rodeo-butler/blob/1f6a2a383f13543d1d0d4a60a7a267427ab2d638/docs/ROADMAP.md)
- **Verification.** Node 24 build, all 88 unit and host tests, both synthetic campaign tests, the portrait and naming browser test, and both kit browser tests passed. `npm run verify` stopped in smoke, first on the URL assertion and then on the narrow layout with the assertion corrected. The rest of smoke completed only in a diagnostic replay that logged the clipping instead of asserting. The separate unpacked-extension roster case timed out on main and the installer tag using the same fixture. This is an unresolved shared failure and no signed-in regression is established. Two desktop eligibility tests passed and the Windows native bridge test skipped on Linux. The 115-book bestiary audit loaded 4,685 of 4,692 records with no invalid saved units and the same seven missing-Dexterity skips. The direct action audit checked 18,258 entries, 15,394 dice formulas, 5,281 attack rows and 630 defense and spell details with no failures.

### Repeatable audit

Run `npm run verify` with Node 24, Chromium and free loopback ports 3377 and 3719. The original five action and tool failures are regression tests in [combat.test.ts](combat.test.ts). Run `npm run extension` on a test runner with Playwright Chromium installed and unpacked extensions allowed. See the [release checks](.github/workflows/windows-release.yml). Use synthetic campaigns for automation. Run `npx tsx audit-bestiary.ts /path/to/data/bestiary` against a local 5etools copy to list skipped records and check every loaded creature against the saved-unit schema. Run `npx tsx audit-actions.ts path/to/bestiary-mm.json path/to/bestiary-xmm.json` to check directly defined entries, imported defense and spell notes, dice parsing and attack follow-ups including explicit continuations. Run `npx tsx --test variants.browser.ts` for independent map and temporary form checks with disposable scenes and a local tar round trip. Record physical devices and live Beyond results separately.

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

- [x] Repeated placements use scene-specific letters per creature. Keep manual names on the original token when copying, removing another token or restarting. Preserve custom labels in prepared encounter files. Beyond character names stay separate.
- [x] Preserve conditional defenses and spell usage restrictions in imported notes. Checked 113 conditional defense and spell usage entries across two core bestiary files. All appeared in the converted notes.
- [x] The [v0.11.0 checks](https://github.com/corrida-repos/dndvtt/actions/runs/50468586313) covered Windows upgrade and recovery and the unpacked extension. The Windows ZIP includes a copy of the live checklist.

- [x] Waystone Beyond 1.2.1 reconnects through the existing campaign tab. The [release workflow](https://github.com/corrida-repos/dndvtt/actions/runs/50432968779) verified a Windows upgrade from v0.10.0 and an unpacked Chromium extension against sample pages. The original roll appeared once and a new roll arrived after reconnecting.

- [x] Detect 15-foot emanations and 10-foot cylinders instead of defaulting to a 20-foot range.
- [x] Distinguish normal and long weapon range. Cover the 80, 85, 320 and 325 ft boundaries of an 80/320 ft weapon.
- [x] Keep a weapon’s +1 enhancement separate from its explicit +7 attack modifier and damage dice.
- [x] Accept a Wind direction roll for a 64-character participant.
- [x] Give a readable message when a second host encounters an occupied port. Type **P** then Enter in the original window to obtain a new one-use link for a different profile.
- [x] Show all four 2014 XP thresholds. Four level-three characters facing CR 1 and three CR 1/2 units should see 1,000 adjusted XP and Hard.

## Automation and delivery rules

- Use review-gated automation: resolve supported attacks, saves, defenses and effects; show a per-target preview; pause for DM decisions on uncertainty; apply HP and supported conditions only after explicit confirmation. Cancelling or editing a preview must not mutate game state. Keep unsupported effects and optional/table rules explicit, follow the 2024 rules by default, and support 2014 compatibility. Use 5etools for source-linked data and the published rules as the authority for interpretation.
- Only populate stats from synced D&D Beyond sheets, 5etools stat blocks or saved units. Initiative is the explicit roll-to-tracker exception. Keep Beyond read-only.
- Push changes directly to `main`. Publish downloadable builds as versioned GitHub Releases with the Windows package, extension and checksums.

## Development evidence

The [v0.14.0 release checks](https://github.com/corrida-repos/dndvtt/actions/runs/50474165575) passed upgrade and recovery from v0.13.0 and the unpacked extension tests. Both published downloads matched the verified archives. Local checks passed 65 unit and host tests, synthetic campaign sync, multiplayer and Chromium portrait and naming tests. Tests inspected the stored WebP pixels, round transparency, square preview, saved names and touch renaming by a simulated phone player. The offline catalog covers 57 species, 16 monster categories and 186 variant options. The audit matched all 119 species records and 70 subrace records in the selected sources, including reprints. Real device and signed-in testing remains on the [live checklist](LIVE-TESTS.md).

The [v0.13.0 release checks](https://github.com/corrida-repos/dndvtt/actions/runs/50469532431) passed Windows upgrade and recovery from v0.12.0 and unpacked extension tests. Local verification passed 63 unit and host tests, the synthetic campaign and the multiplayer suite. The collection test imported 199 units into a room that already held one, rejected a duplicate pair and a 201st unit, and verified the exported count. The [live checklist](LIVE-TESTS.md) gained two checks after the v0.13.0 packaged snapshot, covering signed-in skills and wide DM reference tables.

The expanded source audit included 1,178 legendary actions and preserved all 424 labels with explicit costs. It checked 115 files, 18,258 entries, 15,394 formulas, 5,281 attack rows and 630 defense and spell usage details. It found no missing labels, rejected formulas or missing follow-up choices under the checks in [audit-actions.ts](audit-actions.ts). This measures directly defined source entries. Resolved variants have their own schema audit. The roll buttons leave all outcomes manual.

The [v0.12.0 release checks](https://github.com/corrida-repos/dndvtt/actions/runs/50469029258) passed Windows upgrade and recovery from v0.11.0 and unpacked extension tests. Local verification passed 61 unit and host tests, the synthetic campaign and the multiplayer suite. The 100-token group reached A, Z, AA and CV. After renaming A and removing B, the renamed original and C survived a restart and the next copy received D. Prepared encounter import and export retained a custom label.

The direct MM and XMM source audit covered 4,018 action and trait entries. The dice engine accepted 3,696 formulas and 1,333 lines with attack and damage dice offered follow-ups. This checks availability of dice choices. The expanded audit below also checks explicit continuations.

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


The v0.3.0 audit passed 37 unit and host tests, the campaign browser scenario and the multiplayer smoke suite. The [release workflow](https://github.com/corrida-repos/dndvtt/actions/runs/50312323781) additionally tested the packaged Windows server and the [unpacked extension](https://github.com/corrida-repos/dndvtt/actions/runs/50312323781/job/155193524316). The extension used local sample pages for pairing, HP changes, a public initiative result and reconnecting with a sheet already open. The [live checklist](LIVE-TESTS.md) tracks public tunnel, device and signed-in campaign checks.


- The connection test exercises three isolated guests, fog, token movement and reconnection. Browser tests exercise touch controls, area previews and the turn ribbon using emulated devices.
- Simulated Beyond pages exercise campaign membership, stat and portrait updates, pinned actions, grouped rolls, duplicate detection, sharing, privacy and initiative. See the [live checklist](LIVE-TESTS.md) for signed-in checks.
- Scenes have private thumbnails, standalone exports and optional local outlines of explored squares. Tests check archive extraction, visibility and guest access restrictions.
- The creature index resolves cross-book variants and common templates. A sample of eight source books resolved 1,431 records including 199 variants. Comparisons covered 4,283 HP, AC and Dexterity values. Unsupported instructions still cause the affected record to be skipped.
- Backup recovery has been tested with incomplete copies, missing artwork and truncated images on Linux.
