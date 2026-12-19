# Waystone live test backlog

These checks can wait until the equipment or players are available. Work on the [roadmap](ROADMAP.md) continues independently. Add new live checks here. Keep each one open until someone records the outcome on real equipment. Use a disposable room and avoid sharing credentials, campaign URLs or invitation links in reports.

## DM laptop and signed-in Chrome

- [ ] **Check startup and browser profiles.** Open Waystone in the wrong Chrome profile, switch to the profile with the extension and reopen the dashboard on the running host. Try **Start with chosen profile.cmd** and paste the printed link into the correct profile. The Windows host test verifies the duplicate-launch instructions and single-use sign-in.
- [ ] **Verify the live Beyond roster.** The DM’s Chrome test found all five characters. Elowen’s stats appeared after refreshing her sheet. Repeat from a cold start and after reconnecting with tabs already open. Record any manual refresh needed. Check updated artwork, multiclass stats, missing sections, spells, slots and removal from the roster. With one campaign tab open, choose Reconnect campaign. Confirm Chrome reuses the tab and the next roll arrives once.
- [ ] **Verify the live Beyond Game Log.** Keep the campaign log expanded on the DM laptop. Roll on Beyond from each player device. Compare the roller, action, formula, breakdown and total in Waystone. Check grouped attacks and damage, private rolls, unclear audiences, refreshes and duplicate entries. Record any missed or incorrectly shared rolls.
- [ ] **Verify initiative end to end.** Enable automatic initiative, roll and reroll on Beyond, then set a manual value and roll again. Confirm only a unique visible campaign token updates, manual and in-app values win, and a reconnect never replays old rolls into combat.

- [ ] **Character refresh.** Request a new snapshot from a player device. Confirm that only the DM needs the extension. Compare multiclass and Moon druid form guidance with the live sheet for each edition. Check that sharing a form keeps private notes hidden.

## Remote play and device controls

- [ ] **Play over the public tunnel.** Host on the DM’s Windows laptop. Join the same room from a remote laptop, tablet and phone. Check that moves, drawings and pings agree. Disconnect and rejoin one player and verify the last position persists.
- [ ] **Check permissions and fog.** Have a guest upload and place a token, move another unlocked piece and try a DM-locked piece. Use a fresh guest session to confirm covered artwork and hidden token placements never reach the browser. Reveal an area and check the new view.
- [ ] **Check physical touch controls.** Rotate a phone and tablet. Pan, pinch to zoom, drag a token twice and tap Rewind once. Only the last move should be undone.
- [ ] **Check long character names on real devices.** Open Elowen’s card in the DM Party panel and player Character panel. Verify the full name wraps and the portrait, HP, AC, speed, six ability scores, expanded sections and Refresh snapshot button fit without horizontal scrolling.
- [ ] **Visibility on a large map.** Compare each player's screen with the DM preview for that player around a wall, a window and a manual fog boundary. Check bright and dim light and different senses. Record slow redraws or mismatches.
- [ ] **Shared portraits.** Use two creatures with the same artwork. Disguise one, then reveal it. Check the portrait and name before and after the reveal in the tracker and roll list.

## One combat round

- [ ] **Check the action menu during play.** Choose a pinned spell, bonus action or reaction on a layered map. The menu should close for targeting. Keep the caster, area of effect and dice controls visible together. Aim, change dice, roll, then return to the action list without losing the selection.
- [ ] **Check status updates during play.** Send a named condition and a temporary HP request. Confirm only the DM and controller see them, let the controller edit their own HP and check Done clears both views. Check the alert volume during a full combat round. Test a private scene preview while the live scene has pending requests. Each scene currently has its own queue.
- [ ] **Turn and life status notices.** Run a complete round with several players. Verify the turn reminder follows the controller, Follow turns respects hidden units and each player understands when to act. Check Stable, Dead, Recover and Revive leave HP and death saves alone.
- [ ] **Private DM rolls.** Roll for a trap or mob and send a status request. Confirm the player can apply the change manually without seeing private dice or another unit's hidden stats.
- [ ] **Full party and large encounters.** Check the Party overview and group controls on a small laptop. Import a group over occupied squares. Check the gray and gold markers, try moving the preview to clear space, then test a deliberate stack and undo. Check which actions, station orders or attack descriptions the table needs to share.
- [ ] **Creature names.** Place three copies of a saved creature, name the middle one by hand and add another copy. Check that the new piece gets D and the custom name stays on the map and turn tracker. Export the encounter, import it into an empty scene with the same collection and verify the custom name again.
- [ ] **Attack follow-ups.** Give a saved creature two attacks with the same bonus but different damage dice. Put one damage roll on a new line starting with **Hit:**. Roll each attack from the card. Verify that only its own damage and critical choices appear, the chosen audience is respected and HP stays unchanged.
- [ ] **Beyond skills.** Compare a proficient skill, expertise and a negative modifier on the signed-in sheet with the dice Waystone offers. Verify a roll leaves the sheet unchanged.
- [ ] **DM references.** On the smallest DM laptop, expand a ship or trap table with long descriptions. Check the headers, rows and dice buttons remain readable and usable. Review a legendary action with a printed cost and confirm the DM tracks spending manually.

## Portraits and names

- [ ] On the DM laptop, choose a tall phone photo and a wide illustration. Check orientation and framing at different zoom levels, then save round and square versions under distinct names. Compare the preview with the placed pieces on a phone and tablet, including after reconnecting.
- [ ] Place a hidden group with fantasy names. Edit one, reroll the rest and reveal just one token. Check that players see only the revealed name and artwork. Try renaming an owned upload by touch with the keyboard open. Verify the Beyond sheet name and portrait stay intact.

## Record a result

| Date | Release and extension | Device, browser and network | Check | Result and steps to reproduce |
| --- | --- | --- | --- | --- |
| | | | | |
