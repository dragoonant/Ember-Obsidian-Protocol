# Chapters 1 & 2: Core Concepts, Board, Units, Dice, Actions, Tokens & Terrain
*Source: Ember: Obsidian Protocol Rulebook (ver 1.0), PDF pages `p005`–`p025` (Rulebook pages 01–21)*

---

## Chapter 1: Overview (`p005–p007`)
- **Setting:** Modular Armor Platforms (M.A.Ps) & Drones fighting inside "the Relic" on the far side of the Moon (~25–80 seconds per battle).
- **Factions:** RDL (Reconstruction and Development League), UN (United Network), GoF (Guardians of Freedom).

## 2.1 Models & Game Board (`p009`)
- **Standard Board:** `900 × 900 mm` = **`12 × 12` Large Grids** (`75 × 75 mm` / `3 × 3"` each).
  - Divided into 9 named Tactical Zones (`Alpha`–`India`), arranged `3 × 3`.
- **Small Grids:** Each Large Grid is subdivided into **`3 × 3` Small Grids** (`25 × 25 mm` / `1 × 1"` each) → `36 × 36` Small Grids total.
- **Placement Rule:** Models and Terrain must sit **wholly within a single Large Grid**, aligned to Small Grids, and cannot straddle Large Grid boundaries.

## 2.2 Units (`p010–p016`)
- **Sizes:** Large (`3×3` Small Grids / `75×75 mm`), Medium (`2–8` Small Grids, e.g. `50×50 mm`), Small (`1` Small Grid / `25×25 mm`).
- **Movement Types:** Ground (opaque base), Flying (transparent square base), Aerial (transparent round base — "not occupying a Grid", can share any Grid with Units or Terrain).
- **Mechs (`p011–p014`):** Up to **5 Parts** (`Torso`, `Chassis`, `Left Arm`, `Right Arm`, `Backpack`) + **1 Pilot** (minimum at deployment: Torso + Chassis + at least 1 Arm).
  - **Part Card Stats:** Armor Value, Structure Value *(optional)*, Dodge Value, Electronic Value, Parry Value, Maneuver Value *(Chassis)*, Tags (`FREEHAND`, `HANDHELD`, etc.), Actions, Points Value.
  - **Discard Cards:** Placed under `Handheld` Part Cards at deployment (grey front / black back).
  - **Pilot:** Pilot Card + Link Dial (tracks Link Value, Black/White side) + Timing Dial (6 Timings with per-Timing Initiative Values, lower acts first, plus Pilot Trait).
- **Drones (`p015`):** Fixed Stance, Armor, optional Structure, Electronic Value, optional Dodge Value, Movement Range & Type, Command (`?`) and Automatic (`!`) Actions.
- **Projectiles & Deployables (`p016`):** Fixed Stance, Armor/optional Structure/EV/Dodge, Immediate / Delay / Passive Actions.

## 2.3 Dice (`p017–p018`)
**4 × d8 (Yellow, Red, White, Blue) + 1 × d6 (Black):**

| Die | Sides | Exact Faces |
|---|---|---|
| **Yellow** | d8 | `2♦`, `2♦`, `♦`, `♦`, `○♦` (Hollow Light Hit), `⚡`, `👁`, `Blank` |
| **Red** | d8 | `✸`, `✸`, `✸`, `✸`, `○✸` (Hollow Heavy Hit), `○♦` (Hollow Light Hit — *confirmed by p042 OFF Stance diagram; p017 text label under face 6 had a print typo*), `⚡`, `👁` |
| **White** | d8 | `🛡`, `2○🛡` (Hollow Defense ×2), `2○🛡` (Hollow Defense ×2), `↪` (Dodge), `⚡`, `⚡`, `👁`, `Blank` |
| **Blue** | d8 | `↪`, `↪`, `👁`, `👁`, `⚡`, `Blank`, `Blank`, `Blank` |
| **Black** | d6 | `Torso`, `Chassis`, `Left Arm`, `Right Arm`, `Backpack`, `Any Part` |

- **Hollow Icons:** Inactive by default; become active solid icons under matching Stances (`OFF` for Yellow/Red, `DEF` for White).
- **Reroll Limit:** Each die may be rerolled **at most once per player**.

## 2.4 Actions (`p018–p021`)
- **7 Action Types:** `Swift (1)`, `Melee (2)`, `Projectile (3)`, `Firing (4)`, `Movement (5)`, `Tactical (6)`, `Passive`.
- **Action Lengths (Mechs):** `Short` (1 Action Tick), `Medium` (2 Action Ticks), `Long` (1 Maneuver Tick + 2 Action Ticks).
- **Drone Control Modes:** `?` Command (Command Phase) / `!` Automatic (Automatic Phase).
- **Projectile Action Types:** `[Immediate]` / `[Delay]` / `[Passive]`.
- **Attributes:** `R --` (Adjacent) or `R N` (Manhattan Large Grids), Dice Table (Yellow/Red squares), Ammo Icons, Charge Icon.

## 2.5 Tokens (`p022–p024`)
- **Round Tokens (on Cards):** Colored up = available, Black up = consumed (`Ammo`, `Charge`, `Interception`, `Command`).
- **Triangle Tokens (on Cards):** `Damaged` (red), `Repaired` (yellow).
- **Square Tokens (next to Model, stackable):** `Fire Control Interference`, `Fragile`, `Immobilized`.
- **Hexagon Tokens (next to Model, max 1 at a time — new replaces old):** `Highlight`, `Low Profile`, `Target Tracer`.
- **Duration Colors (Square & Hexagon):** Green = indefinite; Yellow = flips to Red at End Phase; Red = removed at End Phase.
- **Stance Tokens (on Mech Base):** `Offensive (Red)`, `Defensive (White)`, `Mobility (Blue)`, `Shutdown (Black)`.

## 2.6 Terrain (`p025`)
- **Ordinary:** Building (`1 Large Grid`, `3"`), Tall Defense Wall (`1×3 Small Grids`, `3"`), Medium Defense Wall (`1×3 Small Grids`, `2"`).
- **Destructible:** Double Container (`1×2 Small Grids`, `1"`), Single Container (`1×1 Small Grid`, `1"`). Removed immediately if Crushed by a Large Unit or targeted by any Firing/Melee/Explosion attack (no roll required).
