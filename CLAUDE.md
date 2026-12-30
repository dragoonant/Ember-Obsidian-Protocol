# Ember: Obsidian Protocol — Digital Tactical Trainer

Unofficial, non-commercial fan practice tool for *Ember: Obsidian Protocol* (credit: **evilgouki**).

## Standing Rules & Knowledge Base
- Canonical shared KB: `../tabletop-kb/` (`dragoonant/tabletop-kb`). Apply all standing rules in `tabletop-kb/rules.md` without re-asking, update `tabletop-kb/ember-obsidian-protocol.md` at the end of every milestone (Rule 19), and deploy to GitHub Pages after every build.
- **Privacy (Rule 11):** Never commit real names, emails, or local home paths. Grep staged diffs before committing.
- **IP Posture (Rule 3):** Real unit/part/weapon/keyword names are used; all prose is in our own words; official PDFs stay gitignored in `docs/reference/` / `docs/sources/`.
- **UI & Input Rules:**
  - Rule 8: No native HTML `title` tooltips; every displayed number comes from the engine.
  - Rule 22: Autosave with Continue (`eop-save` localStorage key) from Phase 2 tabletop playable onward.
  - Rule 24: Mobile long-press never selects text or opens callouts (`src/index.css` + `src/main.tsx`).
  - Rule 25: Units on the 3D grid are picked by their tile only; 3D models carry no click handlers.
  - Rule 27: Mouse controls on 3D board — wheel zooms, right-drag rotates, middle-drag pans, left picks (2-button fallback until first middle click, key `eop-has-middle-btn`).
  - Rule 36: Full touch support from the first playable tabletop build.
  - Rule 40: Sequential FIFO effect announcements with click-anywhere skip & clear target indicators.
  - Rule 42: Release version badge (`src/release.ts`, `[data-testid="release-version-badge"]`).

## Commands
- `npm run dev` — local Vite dev server
- `npm run typecheck` — `tsc --noEmit`
- `npm test` — Vitest rulebook verification suite
- `npm run build` — `tsc -b && vite build`
