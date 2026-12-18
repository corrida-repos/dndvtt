# Waystone roadmap

Current release [v0.2.1](https://github.com/corrida-repos/dndvtt/releases/tag/v0.2.1) · [Windows download](https://github.com/corrida-repos/dndvtt/releases/latest/download/Waystone-Windows-x64.zip) · [Hosting and play guide](README.md)

## 1. Real-world multiplayer testing

The Windows connection test passed with three simulated guests and a 221 ms ping. A full session with remote players is still open.

- [ ] **Play over the public tunnel.** Host on the DM’s Windows laptop. Join the same room from a remote laptop, tablet and phone. Check that moves, drawings and pings agree. Disconnect and rejoin one player and verify the last position persists.
- [ ] **Check permissions and fog.** Have a guest upload and place a token, move another unlocked piece and try a DM-locked piece. Use a fresh guest session to confirm covered artwork and hidden token placements never reach the browser. Reveal an area and check the new view.
- [ ] **Verify the live Beyond roster.** The DM’s Chrome test found all five characters. Elowen’s stats appeared after refreshing her sheet. Repeat from a cold start and after reconnecting with tabs already open. Record any manual refresh needed. Check updated artwork, multiclass stats, missing sections, spells, slots and removal from the roster.
- [ ] **Verify the live Beyond Game Log.** Keep the campaign log expanded on the DM laptop. Roll on Beyond from each player device. Compare the roller, action, formula, breakdown and total in Waystone. Check grouped attacks and damage, private rolls, unclear audiences, refreshes and duplicate entries. Record any missed or incorrectly shared rolls.
- [ ] **Verify initiative end to end.** Enable automatic initiative, roll and reroll on Beyond, then set a manual value and roll again. Confirm only a unique visible campaign token updates, manual and in-app values win, and a reconnect never replays old rolls into combat.
- [ ] **Switch DM laptops.** Stop the host, export campaigns, open the copy on the other DM’s computer and reconnect that DM’s Beyond account. Test a standalone scene export, an upgrade and backup recovery in a fresh folder. Check the original library remains intact.

## 2. Tabletop usability

- [ ] **Check physical touch controls.** Rotate a phone and tablet. Pan, pinch to zoom, drag a token twice and tap Rewind once. Only the last move should be undone.
- [ ] **Check the action menu during play.** Choose a pinned spell, bonus action or reaction on a layered map. The menu should close for targeting. Keep the caster, area of effect and dice controls visible together. Aim, change dice, roll, then return to the action list without losing the selection.
- [ ] **Check long character names on real devices.** Open Elowen’s card in the DM Party panel and player Character panel. Verify the full name wraps and the portrait, HP, AC, speed, six ability scores, expanded sections and Refresh snapshot button fit without horizontal scrolling.
- [ ] **Check startup and browser profiles.** Open Waystone in the wrong Chrome profile, switch to the profile with the extension and reopen the dashboard on the running host. Check the recovery instructions when a second launcher encounters port 3377 in use.

## Shipped capabilities to preserve

| Area | Expected behavior |
| --- | --- |
| Hosting | One active DM per game, private local dashboard, persistent rooms and artwork on the host laptop. Either DM can host their own game. Free Cloudflare Quick Tunnel links change on restart. Players join by invitation without installing anything. Unlinked rooms accept display names. |
| Maps and tokens | Upload maps, align grid size and offsets to the printed squares, and zoom freely. One tabletop inch corresponds to one square representing five feet in game. Both DM and players can upload and place tokens. Movement snaps to the grid. Anyone can move an unlocked piece by default. The DM can lock or assign pieces. |
| Visibility and tools | Manual fog, server-masked map tiles, hidden token filtering, player-view preview, drawing, pings, undo and redo, layers, lighting, sight and scene switching. Re-covering a square cannot retract previously visible data. |
| Campaign access | The DM links a D&D Beyond campaign. Players select any available roster character or paste a matching sheet link without individual approval. The DM’s extension reads artwork and stats from open tabs. Invite holders can claim available characters without proving ownership. |
| Actions and combat | Show available actions, range, area previews and dice choices. Support pins, bonus actions, reactions, roll visibility, manual encounter tools and turn tracking. In-app initiative rolls set turn order automatically. |
| Beyond Game Log · [v0.2.0](https://github.com/corrida-repos/dndvtt/releases/tag/v0.2.0) | Experimental read-only sync of completed dice results. Search the last 100 imported results. Recent clearly public rolls can be shared automatically. History and unclear audiences require DM review. Recognized private rolls stay DM-only. Public initiative import is optional. |
| Character cards · [v0.2.1](https://github.com/corrida-repos/dndvtt/releases/tag/v0.2.1) | Long names wrap beside the portrait. Browser tests check the DM panel and player widths of 320, 412, 768 and 1366 pixels for horizontal overflow. |

## Automation and delivery rules

- Keep decisions with the table. Show what to roll and let users roll it. Never infer hits or automatically apply damage, healing, conditions, resource spending or other outcomes from inputs or roll results.
- Only populate stats from synced D&D Beyond sheets, 5etools stat blocks or saved units. Initiative is the explicit roll-to-tracker exception. Keep Beyond read-only.
- Push changes directly to `main`. Publish downloadable builds as versioned GitHub Releases with the Windows package, extension and checksums.

## Development evidence

- The connection test exercises three isolated guests, fog, token movement and reconnection. Browser tests exercise touch controls, area previews and the turn ribbon using emulated devices.
- Simulated Beyond pages exercise campaign membership, stat and portrait updates, pinned actions, grouped rolls, duplicate detection, sharing, privacy and initiative. Live compatibility remains open above.
- Scenes have private thumbnails, standalone exports and optional local outlines of explored squares. Tests check archive extraction, visibility and guest access restrictions.
- The creature index resolves cross-book variants and common templates. A sample of eight source books resolved 1,431 records including 199 variants. Comparisons covered 4,283 HP, AC and Dexterity values. Unsupported instructions still cause the affected record to be skipped.
- Transfer checks and backup recovery have been tested with incomplete copies, missing artwork and truncated images on Linux.
