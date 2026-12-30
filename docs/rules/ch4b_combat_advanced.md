# Chapter 4 Part B (Sections 4.7–4.17): Projectiles, Surplus, Interception, Link/Focus, EW, Stealth, Resources & Smoke
*Source: Ember: Obsidian Protocol Rulebook (ver 1.0), PDF pages `p064`–`p083` (Rulebook pages 60–78)*

---

## 4.7 Projectile Actions (`p064–p068`)
- Places a Projectile/Deployable (or Drone) at a chosen **Landing Point** (a Small Grid within Range).
- Does **not** target a Unit directly and has **no Forward Arc** requirement unless specified.
- **4.7.1 Direct Fire vs Fire in Arc:**
  - **Direct Fire:** Requires Range + LoS to Landing Point; cannot land on Terrain.
  - **Fire in Arc:** Requires Range only (no LoS); Aerial projectiles can land on Terrain.
- **4.7.2 Launching, Deploying & Laying:**
  - **Launching:** Treated as an Aerial Unit at launch Grid AND Landing Point → **triggers Interception**.
  - **Deploying:** Placed directly at Landing Point → **does NOT trigger Interception**.
  - **Laying:** Placed during Movement in any Small Grid along any Large Grid of the Movement Path (including start & end), paying Movement Range cost if specified → **does NOT trigger Interception**.
- **4.7.3 Projectile Action Process:**
  1. Declare Landing Point (Range + Direct/Arc LoS check).
  2. Place Model/Landing Point Token (must fit wholly within the Large Grid overlapping the Landing Point); consume **Ammo / Charge** tokens now.
  3. **`Volley X`:** Repeat Steps 1–2 up to `X` times.
  4. End Projectile Action → resolve any triggered **Interception** → execute `[Immediate]` Projectile Actions (while `[Delay]` runs in Delay Phase and `[Passive]` is continuous).
- **4.7.5 Detonation:**
  - `"Target 1 Enemy Unit within range"`: Attacker picks any valid enemy (or Destructible Terrain).
  - `"Target the nearest Unit within range"`: Follows nearest-unit target logic (Unit Type prioritized first if specified).
  - Delayed Projectiles requiring a target with **no valid target** are **destroyed** (unless e.g. `Cruising`).
  - Detonating **destroys** the Projectile.
- **4.7.6 Explosion Damage Flow:**
  - Usually no LoS or Facing requirement; `"all Units within range"` hits Allies too.
  - Steps: (1) Declare Target Unit → (2) Determine Target Part (if Mech: Shutdown = Attacker chooses; else abilities; else Black Die, unequipped/destroyed → Torso) → (3) Attack Roll (Yellow/Red + modifiers + Designate) → (4) Defense Roll (White = Armor or Structure if Damaged; Blue = Dodge if Mobility Stance; **NO Terrain/Unit Protection or Parry**) → (5) Defender Focus (`-1 Link` reroll) → (6) Exchanges (Attacker then Defender) → Offsets (`1 Dodge` offsets any 1 icon; `1 Defense` offsets `1 Light Hit ♦`) → un-offset `♦`/`✸` causes **Penetration**; On-Hit triggers if any damage not offset by Dodge; `⚡`/`👁` trigger if not offset by Dodge.

## 4.8 Surplus Damage (`p069–p070`)
- Triggered immediately after Penetration by Surplus keywords (`Mutilation`, `Scatter-shot`, `Cleaving`); if multiple apply, Attacker chooses one.
- **Key Mechanics:**
  - Do NOT re-roll Attack Dice; **ALL un-offset damaging icons (`♦`/`✸`)** carry over (1 un-offset icon is NOT consumed by the first Penetration; exchanged icons remain exchanged).
  - Only damaging icons transfer; **no Action effects inherit or trigger**; **cannot chain** a second time.
  - Defender gets **NO Terrain Protection, Unit Protection, or Parry** White dice.
  - Resolve Defense Roll (White = Armor or Structure if Damaged; Blue = Dodge if Mobility) + Defender Focus + Defender Exchanges + Offsets → Penetration if any damaging icon remains un-offset.

## 4.9 Interception (`p071`)
- **`Intercept X`:** Starts Deployment with `X` face-up Interception Tokens.
- **Trigger:** When an Enemy Aerial Unit (or Launched Projectile) Moves/Launches with its **starting Grid OR ending Grid** within Range, flip 1 Interception Token face-down and execute the Intercept Attack.
- Follows Firing Attack rules EXCEPT: target is the triggering Aerial Unit, **no Forward Arc**, **always has LoS**, **no Terrain/Unit Protection**.
- **Mandatory Continuation:** If the target is not Destroyed, Interception **MUST** repeat until all Interception Tokens are spent or the target is Destroyed. Multiple interceptors resolve sequentially.

## 4.10 Link Value & Focus (`p072`)
- Mechs start at their Pilot's max Link Value on the Link Dial.
- **Focus:** Anytime a Mech rolls Dice (Attack, Defense, EW Counter-roll, **or Black Die**), spend **1 Link Value** to immediately reroll any number of those dice.
- **Self-Spend Floor:** A Mech **cannot** voluntarily spend Link Value (via Focus or Actions) to reach `0` (must have `>= N + 1` Link to spend `N`; thus at `Link = 1`, cannot Focus).
- **Forced Reduction & Shutdown:** Opponent-caused reductions (Part Destruction `-1 Link`, `Concussion`, EW attacks, etc.) **CAN** reduce Link to `0`, immediately forcing the Mech into **Shutdown Stance**.

## 4.11 Electronic Warfare (`p073–p074`)
- **Not affected by Terrain or Line of Sight.**
- **Electronic Attack (EA):** Targets Enemy Unit, requires Electronic Counter-roll.
- **Electronic Support (ES):** Targets Friendly Units (including self), succeeds automatically.
- **Electronic Counter-roll:**
  - Initiator & Responder each roll **Yellow Dice = Electronic Value** (for Mechs, sum of all non-destroyed Parts' EVs). Initiator adds `+X` Yellow Dice for `Strength +X`.
  - **Stance rules apply** (e.g., Offensive Stance makes hollow Yellow faces valid!). Focus rerolls allowed.
  - **Win Hierarchy:** (1) More `[⚡ Lightning]` wins; (2) Tied `⚡` → more `[♦ Light Hit]` wins; (3) Tied both → **Initiator wins**.
  - **EV `0`:** Cannot Initiate, CAN Respond (0 dice). **EV `"-"` / `"--"`:** Cannot Initiate OR Respond.

## 4.12 Stealth (`p075–p077`)
- **Low Profile:** Against Firing Actions, exchange `[👁 Eye]` → `[↪ Dodge]` in Blue/White Defense Roll. (Only Low Profile *Tokens* can be Scanned, not passive auras.)
- **Optical Camouflage:**
  - Activation replaces Model with Camo Model and **removes all Hexagon Tokens**.
  - Targeting Camo with an Attack (Melee/Firing/Explosion) requires an automatic **Scan** first (Units with EV `0` or `--` cannot attack Camo; `"all Units in Range"` AoEs bypass Scan).
  - If Scan fails → **Attack fails** (skip resolution, but Attacker STILL pays Ammo/Charge/Detonation costs!).
  - If Scan succeeds → Target is **Revealed** with **Manifestation Movement** (`Teleportation` of distance `X` from `Stealth X`). If still a legal target after teleporting, resolve Attack; else Attack fails!
  - **Reveal WITH Manifestation Movement:** (1) `|Reveal|` action, (2) performing any non-`Silence` action (including Maneuver or changing facing!), (3) Enemy ending movement in Base Contact, (4) Enemy winning Scan.
  - **Reveal WITHOUT Manifestation Movement:** (5) Destruction of the Part that activated Camo.
  - **Passive Actions & Interception** do NOT break Stealth / Low Profile.

## 4.13–4.14 Ammo & Charge (`p078`)
- **Ammo:** Starts Deployment with face-up Ammo Tokens = Ammo Icons; flip face-down on use (`Volley X` spends equal to launched count). Replenishment cannot exceed starting count.
- **Charge:** Starts Game with Charge Token **face-down**. `|Charge|` flips 1 Part's face-down Charge Token face-up (cannot charge an already face-up token). Consuming `[Charged]` flips it face-down.

## 4.15 Commands (`p078–p080`)
- Standard: each Mech generates `1` Command Token at start of Command Phase (or `X` with `Command Generation X`).
- Issuing a Command moves a face-up token onto a Drone (flipped face-down), granting 1 Movement or 1 Command Action. Max 1 Command Token on a Drone at a time.
- End of Command Phase removes tokens from Drones (allowing Drones to receive another Command later via **`Command Coordination X`** using reserved face-up Mech tokens!).
- Consuming Command Tokens flips a Mech's face-up token face-down. End Phase removes **all** remaining Command Tokens.

## 4.16 Smoke Screen (`p080–p081`)
- Placed wholly within a Large Grid (may overlap Units/Terrain). Same player's Smoke cannot overlap; opposing players' Smoke CAN overlap.
- **Effect:** Blocks **Firing Action LoS** through, into, or out of the Smoke Grid (including for Aerial Units). Does **NOT** affect Melee or Projectile Actions.
- **Dissipation (End Phase):** Players alternate removing every **isolated** Smoke Screen AND **1 Smoke Screen from each Connected group** of their own Smoke. Merging groups reduces removals; splitting a group takes effect next Round.

## 4.17 Handheld & Freehand (`p081–p082`)
- **`Handheld`:** Has an underlying **Discard Card**. `|Discard|` (or `Disarm`) switches the Part to Discard State: **Triangle Tokens transfer**, **Round Tokens (Ammo/Charge/Intercept)** transfer only if the Discard Card has actions using them (otherwise removed).
- **`Freehand`:** Designating a separate Freehand Part enables **`[Two-Handed]`** conditional effects, **`Throw`** actions, and passive Freehand bonuses (like `Supporting Hand` `+1 Yellow Die`). Carrying a Black Box invalidates that Part's `Freehand` tag.
