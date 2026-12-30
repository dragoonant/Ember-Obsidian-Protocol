# Chapter 4 Part A (Sections 4.1–4.6): Stances, Grid Geometry, Movement, Attacks, Firing & Melee
*Source: Ember: Obsidian Protocol Rulebook (ver 1.0), PDF pages `p040`–`p063` (Rulebook pages 37–59)*

---

## 4.1 Stances & Reboot (`p041–p042`)
- **Defensive (`DEF`):** White Die hollow icons (`2○🛡`) become solid (`2🛡`).
- **Mobility (`MOB`):** Add **Blue Dice = Dodge Value** (sum of all non-destroyed Parts' Dodge Values) to Defense Rolls; **Maneuver Range ×2**.
- **Offensive (`OFF`):** Yellow & Red Die hollow icons (`○♦`, `○✸`) become solid (`♦`, `✸`).
- **Shutdown:** No dice bonuses; cannot Maneuver or perform any Action except **Reboot**; Attacker always designates Target Part; cannot Parry or activate Passives / Melee Lock.
- **Stance-Changing Effects (e.g. `Suppression`):** Apply **BEFORE** the Attack Roll.
- **4.1.1 Reboot:** When a Shutdown Mech receives an Action Opportunity, it performs **Reboot** → changes Stance to `DEF`/`MOB`/`OFF`, restores `+1 Link`, and retains **only 1 Action Tick** (must match selected Timing; no Maneuver).

## 4.2 Position, Line of Sight & Facing (`p043–p045`)
- **Range (`4.2.1`):** Orthogonal **Manhattan distance** (`|dx| + |dy|`) in Large Grids.
- **Adjacency (`4.2.2`):** The **8 surrounding Large Grids** (Chebyshev distance 1) plus the **same Large Grid** (`R --`).
- **Contact (`4.2.3`):** Orthogonally adjacent **Small Grids** sharing an edge.
- **Line of Sight (`4.2.4`):**
  - Established if **at least 1 straight line** connects any point on Base A to any point on Base B without passing through **3-inch-high Terrain**.
  - **Obstructed LoS:** If *any* straight line between Base A and Base B passes through a Grid occupied by a Terrain Object or Unit (including edges/corners, EXCEPT lines purely collinear with grid edges), LoS is **Obstructed** by that object.
  - **Aerial Units:** LoS to/from Aerial Units is **always established and never Obstructed**.
- **Forward Arc (`4.2.5`) & Rear Arc (`4.2.6`):** `±45°` (90° total) cones from Base center measured in Large Grids (including diagonally intersected Grids: `forward > 0 && |lateral| <= forward`; uses Small Grids if in the same Large Grid).
  - Firing & Melee normally require **Forward Arc**. Attacks originating from a target's **Rear Arc** trigger **Back Attack** (Attacker always designates Target Part; Defender cannot Parry).

## 4.3 Movement (`p046–p051`)
- **4.3.1 Basic Movement:** Step-by-step orthogonal Large Grids (up to Movement Range); cannot pass through Terrain or Units; must fit Unit Size at every step. Free facing/sub-grid adjustments (`0` range cost, still counts as Movement). Triggers exit then enter at each step.
- **4.3.2 Flying Movement:** Needs only start & end Grid within Range; ignores intervening Units/Terrain & Melee Lock; Ground Units jumping count as Flying during movement and Ground upon landing.
- **4.3.3 Teleportation:** Direct exit start → enter target within Range; ignores extra movement costs.
- **4.3.4 Forced Movement:** Path/destination/facing chosen by causer; uses moved Unit's movement type; ignores Break Away; cannot move Deployables; CAN move Immobilized/Destroyed-Chassis units; cannot Crush.
- **4.3.5 Melee Lock:** Unit A locks Enemy Unit B if A has a Melee Action (any non-Shutdown Mech has `|Punch/Kick|`), A is Adjacent to B, A has LoS to B, B is not Optical Camo, and B is not Flying/Aerial.
  - Effects: B **cannot perform Firing Actions** (unless `Melee Firing`); exiting a Grid locked by `N` enemies via Basic Movement costs **`+N` additional Movement Range** (`1 + N` total for that step).
- **4.3.6 Crush:** Large Units entering a Grid with Small/Medium Units or Destructible Terrain trigger Crush and **immediately end Movement**. Crushed Unit suffers 1-Grid Forced Movement (or swaps positions if no legal grid; Immovable/Deployables & Destructible Terrain are **immediately destroyed**).

## 4.4 Attacks & Penetration (`p051–p059`)
1. **Determine Target Unit** (Range, LoS, Forward Arc, not Aerial for Melee).
2. **Determine Target Part (Mechs):**
   - Shutdown or Back Attack → **Attacker designates**.
   - Only Attacker has designation ability (`Snipe`) → **Attacker designates**.
   - Only Defender has designation ability (Parry, Shield passive) → **Defender designates**.
   - Neither OR **both** can designate → **Black Die** (`Any Part` = Attacker chooses; unequipped/destroyed = **Torso**).
3. **Attack Roll:** Collect Yellow/Red → modify counts *(Attacker then Defender)* → Designate dice → roll.
4. **Defense Roll:** Collect White (= Armor, or Structure if Damaged) + Blue (= Dodge if `MOB`) + Terrain (`+2` White) + Unit (`+2` White) or Parry (`+Parry` White) → modify counts *(Attacker then Defender; **White Dice floor = 1**)* → Designate dice → roll.
5. **Focus:** Attacker declares → Defender declares → Attacker spends `1 Link` & rerolls → Defender spends `1 Link` & rerolls.
6. **Damage Resolution:**
   - **Exchanges:** Attacker first, then Defender (max 1 exchange per die).
   - **Offsets:** `1 ↪ (Dodge)` offsets any 1 icon (`✸`, `♦`, `⚡`, `👁`); `1 🛡 (Defense)` offsets `1 ♦ (Light Hit)` ONLY.
   - **Penetration:** Occurs if `>= 1` damaging icon (`♦` / `✸` / rule-specified) remains un-offset.
   - **On-Hit Effects:** Trigger if any damage was NOT offset by `↪` (**damage blocked by `🛡` STILL triggers On-Hit!**).
   - **`⚡` / `👁` Effects:** Trigger for each icon not offset by `↪`.
- **4.4.3 Penetration:**
  - Part/Unit with **no Structure Value** → **immediately Destroyed**.
  - Part/Unit **with Structure Value** → receives **Damaged Token** (uses Structure instead of Armor for White Dice thereafter); if **already Damaged** → **Destroyed**.
- **4.4.4 Destroyed Parts & Units:**
  - **Torso Destroyed** → Mech immediately removed.
  - **Other Part Destroyed** → flip face-down (actions & stats lost), **`-1 Link`** (Link `0` → immediate **Shutdown Stance**).
  - **`<= 2` Remaining Parts** → **Integrity Loss** (acts normally rest of round, removed in End Phase).

## 4.5 Firing Attacks & Cover (`p059–p061`)
- Cannot be performed while Melee Locked (unless `Melee Firing`).
- **4.5.2 Terrain Protection (`+2` White, non-stacking):** LoS obstructed by Terrain `>= 2"` high. **Exception:** Terrain in **Contact with the Attacker** does NOT protect the Defender.
- **4.5.3 Unit Protection (`+2` White, non-stacking):** LoS obstructed by any **Large Unit** (Ally or Enemy). Stacks with Terrain Protection for up to **`+4` White**.
- **Aerial Exception:** Neither Terrain nor Unit Protection applies if Attacker or Defender is Aerial.

## 4.6 Melee Attacks & Parry (`p062–p063`)
- Cannot target Aerial Units; never gets Terrain/Unit Protection.
- **4.6.2 Extended Melee:** Numeric Range (Manhattan Large Grids) still requires LoS & Forward Arc; does **not** extend Melee Lock beyond Adjacency.
- **4.6.3 Parry:** Defender designates a Part with a Parry Value as Target Part and adds **`+Parry Value` White Dice** (blocked by Shutdown or Back Attack).
  - **Contested Designation:** If Attacker also designated a Part, roll Black Die — Defender ONLY gets `+Parry Value` White Dice if the Black Die lands on the **same Part** declared for Parry!
  - **Non-Mechs (Drones):** Parry Value applies automatically against Melee (except Back Attacks).
