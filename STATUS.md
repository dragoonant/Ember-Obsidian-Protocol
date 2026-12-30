# Status — Ember: Obsidian Protocol Trainer

- **Current Release:** `v0.1.0` — *Combat & Dice Sandbox*
- **Live Pages URL:** `https://dragoonant.github.io/Ember-Obsidian-Protocol/`
- **3D Aesthetic Locked:** Gritty Tabletop Diorama (cratered lunar basalt, etched 12×12 / 36×36 grid, harsh low-angle lunar rim shadows, weathered modular RDL/UN miniatures, obsidian shards, grounded LED stance arcs).

## Completed Milestones
- **Phase 0 (2026-12-29):** Transcribed all 102 pages of official Rulebook v1.0 into `docs/rules/`; compiled verified RDL Core (31 cards) & UN Core (35 cards) starter catalog (`data/starter_catalog.json`), exact d8/d6 dice (`data/dice.json`), common actions (`data/common_actions.json`), two balanced 600-pt starter squads (`data/starter_squads.json`), and `alley`/`crossroads` scenarios (`data/starter_scenarios.json`).
- **Phase 1 (2026-12-29):** Scaffolded Vite + React + TypeScript + Tailwind v4 + Three.js (`@react-three/fiber` / `@react-three/drei`) + Vitest. Built pure-TS Combat, Dice, Stance, Penetration, Surplus Damage & EW engine verified by 12/12 Vitest tests (reproducing Rulebook `p056`, `p057`, `p070`, `p074` worked examples). Shipped interactive Combat & Dice Sandbox + EW Lab + 3D Gritty Diorama dual-mech preview. Deployed to GitHub Pages.

## Next Milestone — Phase 2 (3D 12×12 Tabletop Playable Slice)
- Pure-TS 12×12 / 36×36 grid engine (`src/engine/grid.ts`): Manhattan Range, Chebyshev Adjacency, Small-Grid Contact, LoS & Terrain/Unit Cover, ±45° Forward/Rear Arcs, Basic/Flying/Teleport/Forced Movement, Melee Lock, Crush.
- Full 6-phase Round State Machine (`src/engine/state.ts`) + Command/Event Log (`src/engine/commands.ts`): Command → Planning Timing Dials → Action Phase Ticks (`1 Maneuver + 2 Action + Extra Ticks`) → Automatic Drone Target Logic → Delay → End Phase, plus Autosave/Continue (`eop-save`, Rule 22), Undo/Rewind, and GM Override drawer.
- Full 12×12 Gritty Diorama Three.js board (`src/scene/TabletopBoard.tsx`) with Rule 25 tile-only picking, Rule 27 mouse controls + touch support (Rule 36), `alley` / `crossroads` terrain meshes, Rule 40 FIFO combat/action announcement queue with click-anywhere skip, and Tutorial Dojo (Rule 38).
