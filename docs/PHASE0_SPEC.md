# Phase 0 Specification — Ember: Obsidian Protocol Digital Trainer

## 1. Locked Design Decisions
- **Ruleset:** Official *Ember: Obsidian Protocol* Rulebook v1.0 (`2025.04.10`) + v1.04 championship-legal starter card stats.
- **Rules Fidelity:** Rules-enforced headless TypeScript core + GM Manual Override & infinite Undo/Rewind command log.
- **3D Visual Direction:** **Gritty Tabletop Diorama** (Three.js + React Three Fiber) — cratered lunar basalt 12×12 / 36×36 board, harsh low-angle lunar rim lighting, weathered modular RDL/UN miniatures, obsidian terrain pieces, grounded glowing base stance arcs, plus crisp toggleable tactical overlays (range, LoS, facing cones, movement grids).
- **Target Modes (Phased):** Combat & Dice Sandbox → 3D Hotseat + GM Override → Modular Squad Builder + Tactical AI → Catalog Expansion & 2P Multiplayer.
- **Starting Content:** Full **RDL Core** (31 cards) & **UN Core** (35 cards) catalog, 2 balanced **600-pt Skirmish** starter squads, and 2 official Battlefield layouts (`alley`, `crossroads`).

---

## 2. Verified Rules Reference Index (`docs/rules/`)
All 102 pages of the official PDF (kept local and gitignored in `docs/reference/`) have been transcribed into 5 concise engine specs:
1. [ch1_2_concepts_dice.md](./rules/ch1_2_concepts_dice.md) — 12×12 Large Grid / 36×36 Small Grid, Unit Sizes/Movement Types, 5-Part Mech Anatomy, **Exact d8/d6 Dice Faces**, Actions, Tokens, Terrain.
2. [ch3_game_sequence.md](./rules/ch3_game_sequence.md) — Setup, 6-Phase Round Loop, **Timing Dial & Ascending Initiative Tie-Breakers**, **Tick Pool (`1 Maneuver + 2 Action + Extra Ticks`)**, Drone Automatic Target Logic, End Phase Integrity Loss (`<= 2 parts`) & Token Decay.
3. [ch4a_combat_core.md](./rules/ch4a_combat_core.md) — Stances (`OFF`/`DEF`/`MOB`/`Shutdown`) & Reboot, Manhattan Range / Chebyshev Adjacency / Contact / LoS / ±45° Forward & Rear Arcs, Basic/Flying/Teleport/Forced Movement, Melee Lock, Crush, **Binary Penetration Attack Flow**, Terrain & Unit Protection, Parry.
4. [ch4b_combat_advanced.md](./rules/ch4b_combat_advanced.md) — Projectile Launching/Deploying/Laying, Explosion Flow, **Surplus Damage Carry-Over**, Interception, Link Value & Focus (`>= N+1` self-spend floor), Electronic Warfare Counter-rolls, Optical Camouflage & Stealth Manifestation, Ammo, Charge, Command Coordination, Smoke Screen Dissipation, Handheld/Freehand.
5. [ch5_6_missions_appendix.md](./rules/ch5_6_missions_appendix.md) — Squad Building (600 / 900 / 1200+ pts), Missions & Secondary Tasks, Black Boxes / Control Zones / Terminals, Common Actions, Complete Special & Conditional Keywords, Complete Token List.

---

## 3. Compiled Data Assets (`data/`)
- [dice.json](../data/dice.json) — Exact Yellow/Red/White/Blue d8 + Black d6 face tables (with v1.0 `p017`/`p042` Red Die Face 6 verified as Hollow Light Hit).
- [common_actions.json](../data/common_actions.json) — All 7 Common Actions + `Remote Access`.
- [starter_catalog.json](../data/starter_catalog.json) — Complete merged **RDL Core** (20 parts, 7 pilots, 3 drones, 1 projectile) and **UN Core** (20 parts, 6 pilots, 6 drones, 3 projectiles) catalog.
- [starter_squads.json](../data/starter_squads.json) — Ready-to-play **RDL Core Strike Team (598/600 pts)** vs. **UN Core Task Force (600/600 pts)** (3 Mechs + 2 Drones each).
- [starter_scenarios.json](../data/starter_scenarios.json) — Official `alley` & `crossroads` Battlefield Layouts + Main & Secondary Tasks.

---

## 4. Target Application Architecture (Vite + React + TypeScript + Three.js)
```text
Ember-Obsidian-Protocol/
├── data/                    # Verified JSON catalogs (dice, actions, starter boxes, squads, scenarios)
├── docs/                    # Official rulebook PDF + transcribed engine specs + attribution
├── src/
│   ├── engine/              # Pure TypeScript headless rules engine (0 DOM/Three dependencies)
│   │   ├── dice.ts          # Seeded RNG, d8/d6 rollers, Stance hollow conversion, Focus rerolls, Exchanges, Offsets
│   │   ├── combat.ts        # Full Firing/Melee/Explosion/Surplus/EW step-by-step resolver + Monte Carlo odds
│   │   ├── grid.ts          # 12x12 / 36x36 geometry, Manhattan Range, Adjacency, Contact, LoS, Cover, Arcs, Pathfinding
│   │   ├── state.ts         # Immutable GameState, 6-phase loop, Timing Dial, Ticks, Drone Target Logic, End Phase
│   │   └── commands.ts      # Serializable Command/Event log (Undo/Rewind, GM Override, AI search, future 2P sync)
│   ├── scene/               # Three.js / React Three Fiber "Gritty Tabletop Diorama" renderer
│   │   ├── BoardDiorama.tsx # Cratered lunar basalt 12x12/36x36 etched grid + dramatic lunar rim lighting
│   │   ├── TerrainMeshes.tsx# 3" Buildings, 3"/2" Defense Walls, 1" Destructible Containers, Obsidian shards
│   │   ├── MechRig.tsx      # Modular 5-part kitbashed RDL/UN miniatures (visually hides blown-off parts!)
│   │   └── TacticalHUD3D.tsx# Grounded base stance LED arcs, facing wedges, LoS lasers, range/move highlights
│   ├── ui/                  # React + Tailwind tactical HUD & practice views
│   │   ├── CombatSandbox.tsx# Phase 1: Interactive dice/stance/cover/loadout lab + exact odds & step log
│   │   ├── TabletopView.tsx # Phase 2: 3D Diorama + Mech Inspector + Phase/Tick Bar + GM Override Drawer
│   │   └── SquadBuilder.tsx # Phase 3: Modular MAP assembler + live 3D preview + points validation
│   └── ai/                  # Phase 3: Heuristic tactical opponent
└── tests/                   # Vitest unit tests verifying every rulebook worked example & edge case
```

---

## 5. Immediate Next Milestone: Phase 1 — Core Engine + Combat & Dice Sandbox
1. Scaffold Vite + React + TypeScript + Tailwind + Three.js (`@react-three/fiber`, `@react-three/drei`) + Vitest.
2. Implement `src/engine/dice.ts` & `src/engine/combat.ts` covering:
   - Exact d8/d6 rolls, Stance hollow conversions (`OFF`/`DEF`/`MOB`/`Shutdown`), Armor/Structure & Damaged Token transitions, Terrain/Unit Protection (`+2`/`+4`), Back Attack & Parry (including contested Black Die), Focus (`-1 Link` reroll with `>= 2` floor), Exchanges (`Pulse`, `Ion`, `Low Profile`, `KC Armor`), Offsets (`Dodge` vs `Defense`), Penetration & Part Destruction (`-1 Link`, Torso kill, Integrity Loss), **Surplus Damage** (`Scatter-shot`, `Mutilation`, `Cleaving`), and **Electronic Warfare Counter-rolls**.
3. Write **Vitest tests reproducing every worked example from the official Rulebook** (p056 Shield Bash + Concussion, p057 Firing Penetration, p070 Scatter-shot Surplus Damage, p074 EW Counter-roll).
4. Build the interactive **Combat & Dice Sandbox UI** wired to our real **RDL Core & UN Core** starter catalog, including:
   - Pick any real RDL/UN Mech loadout & weapon action vs. any defender part/stance/cover/tokens
   - Step-by-step animated/visual dice tray explaining every conversion, offset, Focus reroll, and Penetration rule
   - Instant **Monte Carlo Odds Calculator** (Penetration %, On-Hit %, Part Destruction %, Avg Surplus Damage across `OFF` / `DEF` / `MOB` stances)
   - Early **3D Gritty Diorama Mech Preview** panel (Three.js miniature turntable showing your chosen RDL/UN modular parts with lunar rim lighting!) so you can immediately feel the aesthetic while testing combat math.
