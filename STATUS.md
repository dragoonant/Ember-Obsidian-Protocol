# Status — Ember: Obsidian Protocol Trainer

- **Current Release:** `v1.0.0` — *Complete 3D Tabletop, Art & Audio*
- **Live Pages URL:** `https://dragoonant.github.io/Ember-Obsidian-Protocol/`
- **Sound Room URL:** `https://dragoonant.github.io/Ember-Obsidian-Protocol/sounds.html`
- **Audio Status (KB Rule 9):** All 25 MP3s (3 ACE-Music V1 Flash tracks + 22 Stable Audio 3 multi-take SFX) passed automated `ffmpeg volumedetect` audit (`-14.7 dB` to `-20.8 dB` mean, 0 silent/corrupt takes). **Not verified by ear yet**—ready for owner audition on `sounds.html`.
- **Local Studio Services (KB Rule 17):** Flux Studio (`7880`), Audio Studio (`7890`), and ComfyUI (`8188`) are all stopped cleanly.

## Completed Milestones
- **Phase 0 (2026-12-29):** Official Rulebook v1.0 transcription (`docs/rules/`); verified RDL Core (31 cards) & UN Core (35 cards) catalog (`data/`).
- **Phase 1 — `v0.1.0` (2026-12-29):** Pure-TS Combat, Dice, Stance, Penetration, Surplus & EW engine (12/12 Vitest), Combat Sandbox, 3D dual-mech diorama.
- **Phase 2 — `v0.2.0` (2026-12-29):** 12×12 / 36×36 grid engine, 6-phase Round Loop, 3D 12×12 Gritty Diorama board (`alley`/`crossroads`), Rule 25 tile-only picking, Rule 22 `eop-save`, Rule 40 FIFO announcements, Undo & GM Override.
- **Stage 1 — `v0.3.0` (2026-12-29):** Tactical Heuristic AI (`src/ai/decider.ts`, mirrored 12-game `ai-bench` ≥ 10/12 vs Random with 0 stalls), Projectiles + `AMS-190` Interception + Delay Phase Detonations, Mech Movement Actions, EW Jamming, 3D Battle VFX, Modular Squad Builder (`eop-squads`), and Rule 38 Guided Tutorial Dojo (6 lessons, `eop-dojo-progress`).
- **Stages 2–4 — `v1.0.0` (2026-12-29):**
  - 9 bespoke FLUX.2 klein WebP graphics (`public/art/`: title key art, tileable lunar basalt surface, riveted concrete bunker texture, RDL/UN emblems, 4 distinct pilot portraits — all visually QC-checked).
  - Gritty Lunar Obsidian Title & Briefing Screen (`TitleScreen.tsx`) with real `<img>` key art (Rule 39), Continue Match card (Rule 22), and release badge (Rule 42).
  - 3 generated adaptive music tracks + 22 multi-take SFX clips (`public/audio/`), Web Audio Music Director (`src/audio/audio.ts`) with equal-power seamless crossfade loops & Rule 35 no-repeat SFX picker, and `sounds.html` audition room.
  - Fixed R3F async texture `USE_MAP` shader recompile via `key` prop on `meshStandardMaterial`, verified 21/21 Vitest tests, 0 console/WebGL/404 errors across all screens, and deployed `v1.0.0` to GitHub Pages.
