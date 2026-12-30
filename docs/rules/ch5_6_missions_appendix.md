# Chapters 5 & 6: Missions, Squads, Common Actions, Keywords & Tokens
*Source: Ember: Obsidian Protocol Rulebook (ver 1.0), PDF pages `p084`–`p101` (Rulebook pages 81–97)*

---

## Chapter 5: Missions and Campaigns (`p084–p093`)

### 5.1 Configure Squad (`p085–p086` / Book p. 81–82)
- **Base Game Factions (3):**
  1. **Reconstruction and Development League (RDL)**
  2. **United Network (UN)**
  3. **Guardians of Freedom (GOF)**
- **Squad Faction Rule:** A Squad can only be composed of Units (Mechs and Drones) from a **single faction** (unless a multi-faction unit specifies otherwise).
- **Mech Part Rule:** A Mech can only be composed of **Parts from a single faction**.
- **Pilot Uniqueness Rule:** Each Mech must be assigned a Pilot; **Pilots with the same ID cannot appear in the same Squad**.
- **Battle Scales:**
  1. **Skirmish:** `600 Points`
  2. **Standard Battle:** `900 Points`
  3. **Large Battle:** `>= 1200 Points`
- **Low Value Units (`p086`):** Projectiles, Deployables, and Drones with the `Low Value` tag have `0` point cost, are not part of the Squad, cannot be placed during Deployment, award `0` VP when destroyed, and cannot interact with Task Items.

### 5.2 Battle (`p087–p089` / Book p. 83–85)
- **Board Sizes:** Standard Skirmish / Battle = `900 × 900 mm` (12×12 Large Grids); Large Battle = `1200 × 1200 mm`.
- **9 Tactical Areas:** Alpha, Bravo, Charlie, Delta, Echo, Foxtrot, Golf, Hotel, India (each spans a `2×2` Large Grid region).
- **Setup Process (`p088`):**
  1. Draw 1 Battlefield Card; draw 3 Main Task Cards, each player discards 1, remaining 1 is the Mission; place Terrain.
  2. Roll `2 Yellow Dice` each for First Player (`more ♦ Hits`); winner chooses Black or White Side.
  3. Starting with First Player, each player chooses & reveals 1 Secondary Task Card; alternate placing Task Items / designating Task Units.
- **Standard Terrain Objects (`p088`):**
  - Ordinary: **Building** (`1 Large Grid`, `3" high`), **Defense Wall Dark** (`1×3 Small Grids`, `3" high`), **Defense Wall Light** (`1×3 Small Grids`, `2" high`).
  - Destructible: **Long Container** (`1×2 Small Grids`, `1" high`), **Small Container** (`1 Small Grid`, `1" high`).
- **Sample Main Tasks (`p087, p089`):**
  - **BLACK BOX (Fragment Recovery):** Deploy 3×5 each. 7 Black Boxes (Bravo–Hotel). End of Round 5: `2 VP` per Black Box possessed.
  - **CONTROL (Flank Maneuver):** Deploy 3×5 each. 6 Zones (Alpha, Bravo, Charlie, Golf, Hotel, India). Starting Round 2: `1 VP/round` per controlled zone.
  - **CONTROL (Frontal Assault):** Deploy 3×5 each. 3 Zones (Bravo, Echo, Hotel). Starting Round 2: `2 VP/round` per controlled zone.
  - **TERMINAL (Signal Reception):** Deploy 2×12 each. 3 Terminals (Bravo, Echo, Hotel). `2 VP` per accessed terminal.
- **Sample Secondary Tasks (`p089`):**
  - **DECAPITATION:** Opponent designates one of their Mechs as Leader; destroying it grants `5 VP`.
  - **ANNIHILATION:** `2 VP` per enemy Mech destroyed; `1 VP` per enemy Drone destroyed.
- **Win Condition (`p089`):** Highest VP wins; tie-breaker is **more Mech Parts and Drones remaining on the Game Board**.

### 5.3 Task Items (`p090–p091` / Book p. 86–87)
- **Black Boxes (`p090`):** `1×1` Small Grid, non-blocking. Picked up by moving through or ending an Action Opportunity in its grid (requires `Freehand` tag, not Low Value; invalidates that `Freehand` tag while carried). Dropped when bearer is **Penetrated** (attacker places it in contact with bearer's base).
- **Control Zone (`p090`):** Captured in End Phase if `>= 1` friendly Mech (not Shutdown) or Drone is inside and `0` enemies are inside. Starts awarding VP that round.
- **Terminals (`p091`):** Access Range = entire Tactical Zone, Electronic Value `3`. Accessed via Direct Access (End Phase, same control check as Control Zone) OR **`|Remote Access|`** (Tactical, 1 pip, `R 4`, Torso, Electronic Counter-roll vs EV `3`). Once per round; flips face-down on access, resets face-up in End Phase.

### 5.4 Environment Cards & Tactics Cards (`p091–p092` / Book p. 87–88)
- **Environment Cards:** `1 Grid` overlay placed alternately during setup up to Battlefield Card limit; generally cannot be placed on Tactical Zones. Example: `Rugged` (Ground units spend +1 Movement Range to exit).
- **Tactics Cards:** Paid with Squad Points; max **1 Tactics Card per player per round**. Example: `Remote Restart` (RDL, End Phase: select 1 Ally Mech in Shutdown, change Stance & restore 1 Link).

---

## Chapter 6: Appendix (`p094–p101`)

### 6.1 Common Actions (`p095` / Book p. 91)

| # | Action Name | Type | Cost | Range / Dice | Exact Rules Text |
|---|---|---|---|---|---|
| 1 | `\|Charge\|` | Swift | 1 pip (Short) | — | **Silence.** Performed by 1+ Parts with an Action having the Charge Icon, making that Action **Charged**. |
| 2 | `\|Discard\|` | Swift | 1 pip (Short) | — | **Silence.** Performed by 1+ Parts with `Handheld` entry, switching Part(s) to **Discard State**. |
| 3 | `\|Punch/Kick\|` | Melee | 2 pips (Medium) | `R --` / `2 Red Dice` | Performed with Chassis, Left Arm, or Right Arm. |
| 4 | `\|Reveal\|` | Tactical | 1 pip (Short) | — | Causes the unit to become **Revealed** and perform **Manifestation Movement**. |
| 5 | *(Misprinted as `\|Punch/Kick\|`; generic Move)* | Movement | 2 pips (Medium) | `R 1` | Performed with Chassis, Left Arm, or Right Arm. Cannot be used to **Break Away**. *(Official print error in v1.0 PDF.)* |
| 6 | `\|Stabilize System\|` | Tactical | 1 pip (Short) | — | **Silence.** Performed with Torso; remove **1 Square Token** or **1 Hexagon Token** from this Unit, then **Restore 1 Link**. |
| 7 | `\|Scan\|` | Tactical | 1 pip (Short) | `R 6` | Performed with Torso. Target Enemy Unit in Optical Camouflage or with Low Profile Token; Electronic Counter-roll → if successful, Reveal Camouflage or remove Low Profile Token. |
| — | `\|Remote Access\|` *(5.3.3)* | Tactical | 1 pip (Short) | `R 4` | Performed with Torso. Electronic Counter-roll vs Terminal (EV `3`) to access it. |

### 6.2 Keywords (`p096–p100` / Book p. 92–96)

#### 6.2.1 Special Rule Keywords
- **Airborne Movement:** Action is considered Flying.
- **Armor Piercing X:** Target removes `X` White (`☐`) dice before rolling.
- **Aura:** Affects all Units within Range (including self if affecting Allies).
- **Automatic Shield:** When Adjacent Allies are targeted by Firing Actions and LoS passes through this Unit, this Unit becomes the Attack target instead.
- **Barricade:** When another Ally Unit is targeted by an Attack, this Unit counts as 3-inch high Terrain.
- **Cleaving:** Surplus Damage may be resolved against another random Part or Unit in Range.
- **Command Generation X:** Generates `X` Command Tokens at start of Command Phase instead of 1.
- **Concussion:** Each `{⚡ Lightning}` in attack roll reduces target Link by 1.
- **Coordinate Command X:** After performing this Action, this Mech may issue 1 Command Token to `X` Ally Drones.
- **Cruising:** If no target is within Range, Unit is not destroyed and flies to any Grid within Range.
- **Designate X:** After any announcement of dice count, set the result of `X` dice.
- **Direct Fire:** Requires visual to landing point or Target.
- **Disarm:** Change target Part to Discard State.
- **Drag:** Force target to an adjacent grid of this Mech and set target's facing (treated as Flying Movement).
- **Electronic attack (EA):** Targets Enemy Unit, requires Electronic Counter-roll, takes effect if successful.
- **Electronic support (ES):** Targets Friendly Units, no Electronic Counter-roll needed, takes effect automatically.
- **Flexible Timing:** Can be used in adjacent timings as a Starting Action.
- **Fire in arc:** Does not require visual to landing point or target.
- **Highlight:** Attackers able to target an Enemy Unit with Highlight must target it (ignored if no LoS, out of Range, or outside Forward Arc).
- **Intercept X:** Part carries `X` Interception Tokens; triggers when Enemy Aerial Unit starts or ends a Move within Range (see 4.9).
- **Ion Weapon:** Against target with Fragile Token, may exchange `{⚡ Lightning}` for `{✴ Heavy Hit}`.
- **KC Armor:** When Attacked, may consume a Charge Token to exchange `{⚡ Lightning}` in Defense Roll for `{🛡 Defense}`.
- **Knockback X:** Forced straight-line movement `X` grids along attack direction; stops early if blocked by Units or Terrain (even for Flying Units).
- **Load:** Part equipped by a Drone (Drone does not gain Part's Actions or attributes).
- **Low Profile:** When targeted by Firing Actions, may exchange `{👁 Eye}` for `{↪ Dodge}` in defense roll.
- **Missile Group X:** Contains `X` Units moving/attacking together; resolve Interception and Explosion damage separately per Unit.
- **Multi-target X** *(misprinted as duplicate `Missile Group X:` heading on p098)*: Select up to `X` distinct targets; compute total Attack Dice (including bonuses), allocate `>= 1` die per target, resolve sequentially.
- **Mutilation:** Surplus Damage may be resolved against the Structure of the target Part.
- **Pulse Weapon:** May exchange `{⚡ Lightning}` for `{✴ Heavy Hit}`.
- **Push X:** Same as Knockback X; if Target is a Mech, also reduces Link Value by 1.
- **Repeater:** Friendly Units within range may use this Mech as the origin for EA or ES.
- **Scatter-shot:** Against a Mech, Surplus Damage may be resolved against another random Part.
- **Silence:** Optical Camouflage and Low Profile are not removed when performing this Action.
- **Snipe:** Attacker designates which Defender Part resolves Damage.
- **Stealth X:** When Optical Camouflage is revealed, Mech may appear within `X` Grids.
- **Suppression:** If Target is a Mech (not Shutdown), it immediately switches to Defensive Stance.
- **Throw:** Must designate a `Freehand` Part when performing this action.
- **Unstoppable:** Movement Actions with this keyword can still be performed while Immobilized.
- **Volley X:** Fire/deploy up to `X` Projectiles, consuming equal Ammo Tokens.
- **Warfare Node X:** Allies within range may use this Mech's `Electronic Value + X` on Electronic Counter-rolls.
- **Wrecking:** Each `{⚡ Lightning}` in Attack Roll reduces target Link by 1 and causes damage.

#### 6.2.2 Conditional Keywords (`p100`)
- **`[Stationary]`**: Unit has not performed any Movement during its Action Opportunity prior to this Action.
- **`[Charged]`**: Consume a face-up Charge Token on the Part (flip face-down).
- **`[Moving in Straight Line]`**: Entire Movement Path is along a single horizontal or vertical direction.
- **`[X Stance]`**: Unit is in specified Stance (`Offensive` / `Defensive` / `Mobility`).
- **`[Hit]`**: Attack resolves with any Damage not offset by `{↪ Dodge}`.
- **`[Two-Handed]`**: Designate another Part with the `Freehand` Tag to support this Action.

### 6.3 Token List (`p100–p101` / Book p. 96–97)
- **Triangle Tokens:**
  - **Damaged Token:** *(Print error in v1.0 text; see Ch. 4.4 for Armor reduction / Penetration effect.)*
  - **Repaired Token:** Allows a Destroyed Part to be used normally, **but when targeted by an Attack, no Defense Roll is made and it is Destroyed immediately**.
- **Square Tokens** *(Yellow/Red dual-sided; removable via `|Stabilize System|`)*:
  - **Fire Control Interference:** Cannot perform Firing Actions or Interception; Projectiles with an Electronic Value are immediately destroyed.
  - **Fragile:** `-1 White Die` in Defense Roll (stacks!).
  - **Immobilized:** Cannot perform Movement Actions or Maneuver (including changing facing, except `Unstoppable`); **cannot roll Blue Dice** in Defense Roll.
- **Hexagon Tokens** *(removable via `|Stabilize System|`; Low Profile also via `|Scan|` or non-Silence actions)*:
  - **Highlight (Yellow/Red):** Grants `Highlight` taunt rule.
  - **Low Profile (Green):** Grants `Low Profile` (`{👁 Eye}` → `{↪ Dodge}` vs Firing Attacks).
  - **Target Tracer (Yellow/Red):** Drone Automatic Actions prioritize this unit even if not nearest, AND Drone Attacks/EAs against it treat the Drone as in **Offensive Stance**.
