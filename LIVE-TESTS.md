# Waystone live test backlog

These checks can wait until the equipment or players are available. Work on the [roadmap](ROADMAP.md) continues independently. Add new live checks here. Keep each one open until someone records the outcome on real equipment. Use a disposable room and avoid sharing credentials, campaign URLs or invitation links in reports.

## Latest live results · 21 December 2026

The original run used a signed-in Chrome session and an unverified build. Subsequent runs used isolated hosts with the current source build, Chrome and the integrated browser. The numbered notes match the original checklist order. Only fully observed checks are ticked. **21 remain open**.

**Beyond's campaign log omits the roll audience in the observed live markup.** The 1.2.3 reader imported 24 historical rolls with action names and preserved the count and breakdown after collapse. Three fresh rolls and an independent guest confirmed that unknown audiences remain DM-only until manually shared. Automatic initiative remains verified with explicit markers in the fixture, and real public rolls from independent player devices remain open.

## DM laptop and signed-in Chrome

- [ ] **Check startup and browser profiles.** Open Waystone in the wrong Chrome profile, switch to the profile with the extension and reopen the dashboard on the running host. Try **Start with chosen profile.cmd** and paste the printed link into the correct profile. The Windows host test verifies the duplicate-launch instructions and single-use sign-in.
  - **1 · BLOCKED** — Authenticated dashboard and disposable room worked. Windows launch and profile switching were unavailable.
- [ ] **Verify the live Beyond roster.** The DM’s Chrome test found all five characters. Elowen’s stats appeared after refreshing her sheet. Repeat from a cold start and after reconnecting with tabs already open. Record any manual refresh needed. Check updated artwork, multiclass stats, missing sections, spells, slots and removal from the roster. With one campaign tab open, choose Reconnect campaign. Confirm Chrome reuses the tab and the next roll arrives once.
  - **2 · PARTIAL** — The five live sheets synchronized automatically in ordinary Chrome and survived reconnect. The integrated browser initially did not open the character tabs. Manually opening a sheet synchronized it, including all 18 skills. Retest automatic opening there with the repaired tab-opening path.
- [ ] **Verify the live Beyond Game Log.** Keep the campaign log expanded on the DM laptop. Roll on Beyond from each player device. Compare the roller, action, formula, breakdown and total in Waystone. Check grouped attacks and damage, private rolls, unclear audiences, refreshes and duplicate entries. Record any missed or incorrectly shared rolls.
  - **3 · PARTIAL** — The reloaded 1.2.3 reader imported 24 historical rolls with named Initiative, Longsword and Scimitar attacks and skill checks. Collapsing a Longsword damage result preserved every rendered roll's total and breakdown without duplication. Three new rolls from the signed-in sheet imported once each. The two public initiative rolls and one self-only Athletics roll had indistinguishable audience markup. Both public rolls reached a guest after the DM explicitly shared them. The private test result stayed in DM view. Rolls from independent Beyond player devices and attack grouping remain open.
- [ ] **Verify initiative end to end.** Enable automatic initiative, roll and reroll on Beyond, then set a manual value and roll again. Confirm only a unique visible campaign token updates, manual and in-app values win, and a reconnect never replays old rolls into combat.
  - **4 · PARTIAL** — The real campaign's everyone-visible initiative 19 arrived without an explicit audience marker. After DM confirmation and manual Apply initiative, the guest tracker showed 19. The guest set manual initiative 17, and a second everyone-visible roll of 8 was shared without replacing 17 or changing HP. Truly automatic application with explicit audience markers, rerolls, reconnects and exclusions is covered by the fixture. The observed live markup supplies no reliable marker for automatic application.

- [ ] **Character refresh.** Request a new snapshot from a player device. Confirm that only the DM needs the extension. Compare multiclass and Moon druid form guidance with the live sheet for each edition. Check that sharing a form keeps private notes hidden.
  - **5 · PARTIAL** — DM refresh worked for all five. A separate Chrome guest requested a fresh read from the signed-in integrated-browser sheet. The sheet timestamp advanced from 23:37:31 to 23:38:11 with HP unchanged. Multiclass and Moon druid form guidance on live sheets and private notes remain open.

## Remote play and device controls

- [ ] **Play over the public tunnel.** Host on the DM’s Windows laptop. Join the same room from a remote laptop, tablet and phone. Check that moves, drawings and pings agree. Disconnect and rejoin one player and verify the last position persists.
  - **6 · PARTIAL** — The real public-host tunnel diagnostic passed with three guest connections, moves, visibility and reconnect at 46 ms ping. Independent physical devices still need a session.
- [ ] **Check permissions and fog.** Have a guest upload and place a token, move another unlocked piece and try a DM-locked piece. Use a fresh guest session to confirm covered artwork and hidden token placements never reach the browser. Reveal an area and check the new view.
  - **7 · PARTIAL** — DM preview hid four creatures and showed only the one revealed alongside the player character. Guest permissions and payload confidentiality remain unverified.
- [ ] **Check physical touch controls.** Rotate a phone and tablet. Pan, pinch to zoom, drag a token twice and tap Rewind once. Only the last move should be undone.
  - **8 · BLOCKED** — No physical touch device available.
- [ ] **Check long character names on real devices.** Open Elowen’s card in the DM Party panel and player Character panel. Verify the full name wraps and the portrait, HP, AC, speed, six ability scores, expanded sections and Refresh snapshot button fit without horizontal scrolling.
  - **9 · PARTIAL** — DM view displayed the long name, all six abilities, vitals and refresh control. Check overflow and player layouts.
- [ ] **Visibility on a large map.** Compare each player's screen with the DM preview for that player around a wall, a window and a manual fog boundary. Check bright and dim light and different senses. Record slow redraws or mismatches.
  - **10 · BLOCKED** — Only a blank tabletop was used.
- [ ] **Shared portraits.** Use two creatures with the same artwork. Disguise one, then reveal it. Check the portrait and name before and after the reveal in the tracker and roll list.
  - **11 · PARTIAL** — One of four identical creatures was revealed in preview. Disguises and player tracker and log consistency remain open.

## One combat round

- [ ] **Check the action menu during play.** Choose a pinned spell, bonus action or reaction on a layered map. The menu should close for targeting. Keep the caster, area of effect and dice controls visible together. Aim, change dice, roll, then return to the action list without losing the selection.
  - **12 · PARTIAL** — Pinned Guiding Bolt supported aiming, rolling and returning with the pin intact. The single 4d6 formula was fixed text. Retest editing, layered maps, bonus actions and reactions.
- [ ] **Check status updates during play.** Send a named condition and a temporary HP request. Confirm only the DM and controller see them, let the controller edit their own HP and check Done clears both views. Check the alert volume during a full combat round. Test a private scene preview while the live scene has pending requests. Each scene currently has its own queue.
  - **13 · PARTIAL** — Blinded and temporary HP requests persisted on reopen. Check controller visibility, manual edits, dismissal, volume and scene isolation.
- [ ] **Turn and life status notices.** Run a complete round with several players. Verify the turn reminder follows the controller, Follow turns respects hidden units and each player understands when to act. Check Stable, Dead, Recover and Revive leave HP and death saves alone.
  - **14 · PARTIAL** — Stable, Dead and Revive preserved HP and death saves. The first turn reminder appeared. Check Recover and a full round with controllers.
- [ ] **Private DM rolls.** Roll for a trap or mob and send a status request. Confirm the player can apply the change manually without seeing private dice or another unit's hidden stats.
  - **15 · PARTIAL** — Private rolls were absent from DM player preview. Verify independently with a guest.
- [ ] **Full party and large encounters.** Check the Party overview and group controls on a small laptop. Import a group over occupied squares. Check the gray and gold markers, try moving the preview to clear space, then test a deliberate stack and undo. Check which actions, station orders or attack descriptions the table needs to share.
  - **16 · PARTIAL** — All five characters and a three-piece deployment worked. Preview markers were inconclusive. Repeat with an imported group over occupied squares.
- [ ] **Creature names.** Place three copies of a saved creature, name the middle one by hand and add another copy. Check that the new piece gets D and the custom name stays on the map and turn tracker. Export the encounter, import it into an empty scene with the same collection and verify the custom name again.
  - **17 · PARTIAL** — A through D worked and the renamed second piece kept its name on the map and tracker. Only the export and import check remains.
- [x] **Attack follow-ups.** Give a saved creature two attacks with the same bonus but different damage dice. Put one damage roll on a new line starting with **Hit:**. Roll each attack from the card. Verify that only its own damage and critical choices appear, the chosen audience is respected and HP stays unchanged.
  - **18 · PASS** — Two attacks with the same bonus offered only their respective 2d6+2 and 1d8+2 damage and critical options, including the separate Hit line. The roll stayed private locally and HP stayed at 20. Independent privacy remains under check 15.
- [ ] **Beyond skills.** Compare a proficient skill, expertise and a negative modifier on the signed-in sheet with the dice Waystone offers. Verify a roll leaves the sheet unchanged.
  - **19 · PARTIAL** — All 18 skills imported. The actual sheet and Waystone agreed on proficient Arcana +3 and nonproficient Athletics −1. A private Athletics roll of 9 matched the displayed 1d20−1 breakdown, and HP stayed at 9. A live expertise example remains open.
- [ ] **DM references.** On the smallest DM laptop, expand a ship or trap table with long descriptions. Check the headers, rows and dice buttons remain readable and usable. Review a legendary action with a printed cost and confirm the DM tracks spending manually.
  - **20 · BLOCKED** — The session became unreliable before this check.

## Portraits and names

- [ ] On the DM laptop, choose a tall phone photo and a wide illustration. Check orientation and framing at different zoom levels, then save round and square versions under distinct names. Compare the preview with the placed pieces on a phone and tablet, including after reconnecting.
  - **21 · BLOCKED** — No suitable photos or second device were available.
- [ ] Place a hidden group with fantasy names. Edit one, reroll the rest and reveal just one token. Check that players see only the revealed name and artwork. Try renaming an owned upload by touch with the keyboard open. Verify the Beyond sheet name and portrait stay intact.
  - **22 · PARTIAL** — DM preview respected selective reveal for lettered pieces. Fantasy rerolls, owned uploads, touch keyboard and Beyond identity still need testing.

## Record a result

Integrated browser QA on the disposable local host (`npm run dev`, isolated data and port) verified the in-app invitation, creature placement and undo/redo, combat round, player visibility, specialist activity navigation, source-derived Ballista card, and saved rules library. The source sync completed with 546 JSON files (88,001,213 bytes) and 111,587 indexed entries. The separate guest and fixture tests exercise private cards, independent source stations, treasure generation, and the Beyond extension. Real signed-in Beyond, physical devices and the public tunnel still need their own live checks.

The signed-in Chrome campaign log showed 21 rendered results with timestamps and no explicit message IDs or audience markers. Initiative and Longsword were in action elements the old reader missed. The 1.2.2 reader and host now recognize that markup, preserve breakdowns across collapse, and distinguish equal same-second results. The extension fixture passed. The installed extension still needs an end-to-end live import check with explicit public and private rolls.

After the Electron merge, the isolated Windows desktop tests and packaged-app test passed. The package started with its bundled Node dependencies, installed the extension, and shut down its host. The integrated browser also rolled the published 2024 urban chase table from the saved library. A 3,600-hoard randomized local audit covered both edition tables and generated concrete equipment variants without errors. A transient Windows directory rename failure during backup and transfer testing led to bounded retries and a regression check.

On 21 December, the signed-in Chrome profile paired the real five-character roster with a new disposable host on port 3377. All five character snapshots loaded automatically, and a reconnect preserved all five existing campaign tabs and updated the stats without manually refreshing each sheet. Historical dice imported but the active campaign reader still produced generic ROLL, TO HIT and DAMAGE labels despite the newer files on disk. Reloading the installed extension is required before verifying named live imports. The public Cloudflare tunnel also passed the real three-guest movement, visibility and reconnect diagnostic at 46 ms ping after its DNS address resolved. Independent physical phones and tablets remain open.

| Date | Release and extension | Device, browser and network | Check | Result and steps to reproduce |
| --- | --- | --- | --- | --- |
| 2026-12-20 | Both unverified | Local Chrome, one device | 1–22 | 1 pass, 2 failures, 13 partial, 6 blocked. See numbered notes above. |
| 2026-12-20 | Extension updated, versions unverified | Same local Chrome session | 3–4 | Consolidated retest. Connection recovered after reconnect. Both checks remain open and totals are unchanged. |
| 2026-12-21 | Waystone 0.15.5 source build, reader version unavailable | Signed-in Chrome after browser restart, isolated loopback host | 2–3 | All five character snapshots synchronized automatically. Opening the refreshed campaign Game Log imported 24 historical results. Generic roll labels persisted and the host reported that the active reader version was unavailable. The installed extension must be reloaded before the new action-name parser can be verified against the live campaign. |
| 2026-12-21 | Waystone 0.15.5 source build, Beyond 1.2.3 confirmed | Integrated browser, signed-in campaign and isolated loopback host | 2–3, 19 | Imported 24 historical rolls with named attacks, initiative and skills. Collapsing a detailed Longsword roll preserved all results without duplication. Character tabs initially remained unopened. One manually opened sheet synced and displayed all 18 skills, including Athletics −1. |
| 2026-12-21 | Waystone 0.15.6 source build, Beyond 1.2.3 | Integrated browser DM and signed-in sheet, independent Chrome guest | 3–5, 15, 19 | With user authorization, rolled public initiative 19 and 8 and private Athletics 9 in the campaign. All imported exactly once. Campaign rows did not expose a reliable audience marker. Confirming and sharing the two public rolls delivered them to the guest only. Applied 19 manually, then preserved manual initiative 17 and HP 9 after the second roll. A guest-requested real sheet refresh advanced its sync timestamp. |
| 2026-12-22 | Waystone 0.15.7 source development | Integrated browser, isolated loopback host, saved source library | 20 | Poisoned Tempest increased from 6d10 to 8d10, rolled its published effect table, and stopped when four statues were blocked. Path of Blades rolled 3d10+1d6 after a miss and rune countermeasure, then reset its attack bonus to 5 after a confirmed hit. The phase emitter rolled 1d20+4 after two severed cables, then disabled coil and explosion actions upon dispelling the coils. Mangonel required two loading and two aiming actions before firing; Boilerdrak rolled its d20 misfire check after lighting and aiming. All 26 siege source entries passed the preparation audit. |
