# DM Gameplay Automation Handover

This document carries the gameplay-feature comparison and the product direction clarified on 22 December 2026. It is a handover for future work in this repository, not an implementation plan that commits to a particular architecture.

## Product direction

Waystone should automate D&D rules resolution. Manual adjudication is not a goal in itself. The safety requirement is that damage and other state changes must not be applied invisibly or before the relevant defenses have been resolved.

Use **review-gated automation**:

1. Select the action and targets, then resolve the relevant attack rolls, saving throws, and other rules checks.
2. Resolve damage by type for each target, checking immunity, resistance, vulnerability, and applicable conditional defenses before calculating final damage.
3. Show a clear per-target preview: roll/result, raw damage, each defense considered, adjusted damage, and any recognized secondary effects.
4. Pause for DM input when a defense, target, or effect cannot be determined confidently. Do not silently assume that a conditional defense applies or does not apply.
5. Apply HP, conditions, and other supported effects only after explicit confirmation. Cancelling or revising the preview must leave game state unchanged.

Automation should handle the predictable rules work; DM review should resolve uncertainty and approve state changes. Do not describe the overall design as “manual adjudication.” The key invariant is **no unreviewed HP mutation and no damage application that bypasses defenses**.

This statement does not decide whether spell slots, inventory, or other resources should be tracked or spent automatically. Beyond syncing and general VTT/integration work are outside this gameplay comparison.

## Scope and rules priority

- Treat **2024 D&D rules (5.5e) as primary** and **2014 rules as supported compatibility**.
- Focus on DM-facing game mechanics and workflows, not basic VTT capabilities.
- Use the official rules for each edition as the authority for mechanics. 5etools data can supply structured content and source references, but a parsed entry is not itself proof that an interpretation is correct.
- Separate published rules from optional rules, playtest material, and Waystone-specific rulings. In particular, mass combat discussed below is based on 2017 Unearthed Arcana, not a core 2024/2014 system.
- Ignore Beyond synchronization and technical integrations when prioritizing this work.

## Comparison baseline

The detailed feature inventory is [Encounter Butler’s DM gameplay-feature guide](https://github.com/corrida-repos/owlbear-rodeo-butler/blob/main/docs/GAMEPLAY-FEATURES.md). It documents encounter preparation, combat state, attacks and spells, movement, conditions, Wild Shape, and DM tools such as hazards, morale, chases, mobs, objects, loot, vehicles, naval/aerial play, and mass combat.

Waystone already has many corresponding surfaces and trackers. The significant difference is often the depth of rules resolution behind them, rather than the absence of a screen or tool:

| Area | Waystone today | Gameplay gap to investigate |
|---|---|---|
| Attacks, saves, spells | Action and spell references, dice choices, area/range previews, and follow-up damage/critical rolls | Resolve hits and saves against selected targets; calculate per-target damage and defenses; preview recognized conditions and other effects; apply reviewed results |
| HP and combat state | Editable HP/temp HP, death-save fields, life-status labels, and review reminders | Rules-aware damage/healing transitions, death-save outcomes, concentration checks, and confirmed application of resulting state |
| Conditions | Named conditions and scheduled round reminders | First-class durations and expiration; supported mechanical effects; edition-aware Exhaustion; 2024 Bloodied/Surprised handling |
| Wild Shape | Form preview/application and advisory eligibility guidance | Automate supported edition-specific eligibility, form changes, temporary HP/uses, and reversion rules, while surfacing exceptions |
| Hazards, traps, morale | Private DM kits, references, counters, and rolls | Connect supported triggers to encounter events and resolve previewable outcomes; request DM input for ambiguous triggers/effects |
| Chases and vehicles | Chase lead/speed/Dash tracking; vehicle, naval, and aerial references, counters, and rolls | Resolve supported complications, Dash limits, damage thresholds, mishaps, and linked consequences instead of leaving every consequence to manual review |
| Mobs | Repeated individual group attack/save rolls | Add the applicable DMG mob calculation and/or area estimate, with transparent assumptions and reviewable output |
| Objects and cover | Prepared object AC/HP references and counters | Add supported material/size statistics, damage handling, thresholds, destruction state, and cover-hit rules |
| Mass combat | A 2017 UA battle-rating card with rolls, counters, and suggested losses | A more integrated unit/formation turn and battlefield-state flow, if this optional playtest subsystem is in scope |
| Difficulty | 2024 Low/Moderate/High and 2014 Easy/Medium/Hard/Deadly estimates | Butler’s “Extreme” label is an extra indicator, not a named 2024 DMG tier; do not treat it as a rules-parity requirement |

### Existing strengths; do not mislabel these as missing

- Encounter preparation, initiative, and turn tracking already exist.
- Waystone has area geometry and targeting previews. Its lighting/visibility model includes walls, closed doors, windows, and manual fog; it is stronger in this respect than the Butler guide’s vision aid.
- Waystone’s treasure workflow already generates edition-specific individual treasure and hoards, tracks party shares, and records collection. Butler’s gear inference and economic pacing model are different approaches, not proof that Waystone lacks loot.
- The DM kits for chases, vehicles, naval/aerial play, traps, morale, mobs, objects, and mass combat are real features. Record their limitations as **partial rules automation**, not as wholly absent tools.

## Suggested implementation order

1. **Reviewed combat resolution:** build the attack/save → defense-aware damage/effects → preview → explicit apply path. Start with a small set of common, well-parsed cases and make unsupported text visible rather than guessing.
2. **Stateful combat rules:** connect reviewed results to HP, temporary HP, concentration, death saves, conditions, and durations. Add edition-specific Exhaustion, Bloodied, and Surprise behavior with focused rules tests.
3. **Rule-driven DM tools:** improve hazard triggers, chases, vehicles, morale, mobs, and objects using source-specific rules and the same preview/confirmation principle.
4. **Specialist subsystems:** assess whether deeper Wild Shape and mass-combat support is worth its rule and UI complexity.

This is a prioritization suggestion, not a requirement to build every Butler feature. Prefer a small, reliable resolution flow over broad but ambiguous text parsing.

## Acceptance criteria for reviewed damage application

- The preview identifies every target and shows the attack/save result relevant to that target.
- Damage is resolved separately by damage type and target. Immunity, resistance, vulnerability, and conditional defenses are shown and resolved before final damage is presented.
- If a defense or effect is uncertain, the DM must be able to decide before the result is committed.
- The preview itself, rolling, editing the preview, and cancelling it do not change HP or conditions.
- Explicit confirmation applies the reviewed result to the intended targets only; a repeated confirmation cannot apply the same resolution twice.
- Tests cover mixed damage types, targets with different defenses, resistance/immunity/vulnerability cases, save outcomes, cancellation, and confirmed application. Test expected behavior against the correct edition’s rules.

## Repository pointers

- [README.md](README.md): manual encounter workflow, action/spell previews, DM tools, lighting, Wild Shape, and current manual-effect language.
- [ROADMAP.md](ROADMAP.md): Butler comparison and the explicit “keep decisions with the table” policy that must be reconsidered as automation is added.
- [LIVE-TESTS.md](LIVE-TESTS.md): live-room checks and current limitations.
- [combat.ts](combat.ts): combat state, roll handling, status fields, health review prompts, movement, and DM-tool operations.
- [Aim.tsx](Aim.tsx): action parsing and area targeting geometry.
- [dm-kits.ts](dm-kits.ts): specialist DM-kit templates, rolls, and suggested state changes.
- [CombatPanel.tsx](CombatPanel.tsx): combat tracker, status fields, and rules guidance.

No gameplay implementation or live Owlbear-room validation is included in this handover.
