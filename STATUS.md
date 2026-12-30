# Status — Ember: Obsidian Protocol Trainer

- **Current Release:** `v0.2.0` — *3D 12×12 Tabletop*
- **Live Pages URL:** `https://dragoonant.github.io/Ember-Obsidian-Protocol/`
- **3D Aesthetic Locked:** Gritty Tabletop Diorama (cratered lunar basalt, etched 12×12 / 36×36 grid, harsh low-angle lunar rim shadows, weathered modular RDL/UN miniatures & drones, obsidian shards, grounded LED stance arcs).

## Completed Milestones
- **Phase 0 (2026-12-29):** Full official Rulebook v1.0 transcription (`docs/rules/`); compiled verified RDL Core (31 cards) & UN Core (35 cards) catalog (`data/starter_catalog.json`), exact d8/d6 dice (`data/dice.json`), common actions (`data/common_actions.json`), two balanced 600-pt starter squads (`data/starter_squads.json`), and `alley`/`crossroads` terrain layouts (`data/starter_scenarios.json`).
- **Phase 1 — `v0.1.0` (2026-12-29):** Pure-TS Combat, Dice, Stance, Penetration, Surplus Damage & EW engine (12/12 Vitest tests reproducing Rulebook `p056`, `p057`, `p070`, `p074`), Combat & Dice Sandbox UI, 3D Gritty Diorama dual-mech preview. Deployed to GitHub Pages.
- **Phase 2 — `v0.2.0` (2026-12-29):** Full 12×12 / 36×36 grid geometry engine (`src/engine/grid.ts`: Manhattan Range, Chebyshev Adjacency, ±45° Forward/Rear Arcs, 36×36 LoS/Cover & Attacker-in-Contact negation, Melee Lock Break Away, Flying, Crush), full 6-phase Round State Machine (`src/engine/game.ts`: Command → Planning Timing Dials → Action Ticks → Automatic Drone Target Logic → End Phase Integrity Loss & Control Zones), 17/17 Vitest tests, full 3D 12×12 Gritty Diorama board (`TabletopBoard.tsx`, `DroneMiniature.tsx`) with Rule 25 tile-only picking, Rules 27 & 36 mouse/touch controls, Rule 22 `eop-save` autosave, Rule 30 slide-over Battle Log, Rule 40 FIFO action banners, Undo stack, and GM Manual Override drawer. Deployed to GitHub Pages.

## Next Milestone — Phase 3 (`v0.3.0`)
- Dedicated **Modular MAP Squad Builder** (part swapping, point validation, live 3D mech preview, save custom squads to localStorage).
- **Tactical Heuristic AI Opponent** (evaluates Control Zones, Stances, cover, Forward Arc, and part-targeting + `ai-bench` gate).
- **Guided Tutorial Dojo** (Rule 38: Anatomy & Board Tour + deterministic scenario lessons teaching Timing Dials, Ticks, Stances, Binary Penetration, and Melee Lock).
