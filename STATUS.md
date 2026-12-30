# Status — Ember: Obsidian Protocol Trainer

- **Current Release:** `v0.3.0` — *Tactical AI, Squad Builder & Dojo*
- **Live Pages URL:** `https://dragoonant.github.io/Ember-Obsidian-Protocol/`

## Completed Milestones
- **Phase 0 (2026-12-29):** Official Rulebook v1.0 transcription (`docs/rules/`); RDL Core & UN Core starter catalog (`data/`).
- **Phase 1 — `v0.1.0` (2026-12-29):** Pure-TS Combat, Dice, Stance, Penetration, Surplus & EW engine (12/12 Vitest), Combat Sandbox, 3D dual-mech diorama.
- **Phase 2 — `v0.2.0` (2026-12-29):** 12×12 / 36×36 grid engine, 6-phase Round Loop, 3D 12×12 Gritty Diorama board (`alley`/`crossroads`), Rule 25 tile-only picking, Rule 22 `eop-save`, Rule 40 FIFO announcements, Undo & GM Override.
- **Stage 1 — `v0.3.0` (2026-12-29):** Tactical Heuristic AI (`src/ai/decider.ts`, mirrored 12-game `ai-bench` passing ≥ 10/12 vs Random with 0 stalls), Projectile Launching + `AMS-190` Interception + Delay Phase Detonations, Mech Movement Actions, EW Fire Control Jamming, 3D Battle VFX (Rule 34), Modular Squad Builder (`SquadBuilder.tsx` w/ live 3D bay & `eop-squads`), and Rule 38 Guided Tutorial Dojo (`TutorialDojo.tsx`, 6 lessons w/ `eop-dojo-progress`). 19/19 Vitest passing. Deployed to GitHub Pages.

## Next Milestones (In Progress under `/goal`)
- **Stage 2 (`v0.4.0`):** Bespoke FLUX.2 klein graphics (cratered lunar basalt playmat texture, title key art, pilot portraits, faction emblems), dedicated Title/Briefing screen, and upgraded 3D PBR textures & visual polish.
- **Stage 3 (`v0.5.0`):** Real generated adaptive music tracks & multi-take SFX via local Audio Studio (ACE-Music V1 Flash + Stable Audio 3), `ffmpeg` loudness levelling, `src/audio/audio.ts` Music Director + `sounds.html` audition page.
- **Stage 4 (`v1.0.0`):** Final multi-viewport E2E audit, stop local studio services, final KB update & Pages deploy.
