# Waystone roadmap

Waystone runs on the current DM's computer. Players join by invitation from laptops, tablets and phones. Imported battle maps use square grids at five feet per square. Players choose what to roll and apply the outcome themselves. Initiative rolls can set turn order. Character and creature data comes from Beyond, 5etools or saved units.

## Remaining live checks

| Priority | Goal | Completion check |
| --- | --- | --- |
| 1 | Verify a full game over the public tunnel | Run **Test connection** from the Windows dashboard. Join from a remote phone, tablet and laptop. Confirm all three see the same moves and pings, a guest cannot see a covered token, and the token position survives a reconnect. |
| 2 | Verify physical touch controls | Rotate each phone and tablet. Aim a spell on a layered map, check that the target and dice controls stay visible together, drag twice and tap Rewind once. Confirm just the last move is undone. |
| 3 | Verify signed-in Beyond sync | Check a live DM campaign, including a multiclass character, changed portrait, missing panels, pinned actions, roster removal and reconnection. Verify spell matches and available slots on the actual sheet. |
| 4 | Verify the two Windows hosts | Export stopped campaigns, open the copy on the other DM's PC and reconnect Beyond. Open a single scene separately. Confirm the original library still works after an upgrade and that recovery can open a backup in a fresh folder. |

## Implemented and checked in development

- The connection test exercises three isolated guests, fog, token movement and reconnection. Browser tests exercise touch controls and the turn ribbon. These tests use a local gateway and emulated devices.
- The Beyond test changes a portrait and multiclass information, removes a rendered panel, pins an action and checks that roster removal ends access. It uses simulated Beyond pages.
- Action cards support pins, separate bonus actions and reactions, and spell name comparison with the synced sheet. Rolls leave resources and results under player control.
- Scenes have private thumbnails, standalone exports and optional local outlines of explored squares. Tests check archive extraction, visibility and guest access restrictions.
- The creature index resolves cross-book variants and common templates. A sample of eight source books resolved 1,431 records including 199 variants. Comparisons covered 4,283 HP, AC and Dexterity values. Unsupported instructions still cause the affected record to be skipped.
- Transfer checks and backup recovery have been tested with incomplete copies, missing artwork and truncated images on Linux. See the [hosting and play guide](README.md) for the Windows workflow.
