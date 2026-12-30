# Chapter 3: Game Sequence — Complete Mechanical Transcription
*Source: Ember: Obsidian Protocol Rulebook (ver 1.0), PDF pages `p026`–`p039` (Rulebook pages 23–35)*

---

## 3.1 Setup `[p027–p030]`

### 3.1.1 Preparation `[p027–p028]`
Essential preparations before game start `[p027]`:
1. Prepare the Game Board.
2. Prepare the Squads of both sides, including Unit Models, Cards, and required Tokens (see Ch. 5.1 for standard squad building).
3. Determine the Board Layout and place Terrain Objects according to the layout (see Ch. 5.2; board diagram legend `[p030]` lists: 3-inch high Terrain, 2-inch high Terrain, 1-inch high Terrain, Destructible Terrain).
4. Determine the Tasks (see Ch. 5.2, or script books/battle packs for narrative battles).

**Unit Preparation `[p028]`:**
- **Mechs:**
  - Place equipped Part Cards on the Control Panel.
  - For any Part Card with the **`Handheld`** tag, place its corresponding **Discard Card** underneath the Part Card.
  - Place the Pilot Card on the left side of the Control Panel and place the corresponding **Timing Dial** on the Pilot Card.
  - Assemble Mech models from equipped Parts; have the **Link Dial** (matching Pilot number) and **Stance Tokens** ready.
- **Drones:**
  - Prepare a Drone Card for each Drone Unit in the Squad and assemble Drone Models.
  - If a Squad has multiple identical Drones, place matching **Numeric Identifier Tokens** (same number) on both the Drone Card and the Model's Base to maintain 1:1 correspondence.
- **Projectiles / Deployables:**
  - Prepare a Projectile Card for each type of Projectile/Deployable your Units may Launch or Deploy.

### 3.1.2 Table Edge Selection and First Player `[p028]`
- After the Game Board is laid out, both players roll **2 Yellow Dice** each.
- The side that rolls more **`♦ Hits`** becomes the **First Player** at the start of the game and chooses whether to play from the **Black Side** (upper side on standard layout) or the **White Side** (lower side).

### 3.1.3 Tasks `[p029]`
- Determine Secondary Tasks, Task Items, and Unit designations required by Tasks at this stage:
  1. Starting with the **First Player**, players **alternate** selecting **1 Secondary Task** each (if applicable).
  2. Then, if Task Items must be selected/placed or Units must be designated for a Task, start from the **First Player** and place/designate them.

### 3.1.4 Deployment `[p029–p030]`
- **Alternating Deployment Order:**
  - Starting with the **First Player**, players alternate deploying **1 Unit at a time**, placing it wholly within an **unoccupied Grid** in their **Deployment Zone**.
  - Once one side has deployed all its Units, the other side deploys all of its remaining Units.
- **Mech Deployment Requirements:**
  - Place the **Link Dial** (matching the Pilot ID) next to or on the Mech's Base.
  - Determine each Mech's **initial Stance** upon deployment by placing a Stance Token in the Base receptacle.
  - **Edge Case / Default Rule:** If a Mech is found to have been deployed without a Stance Token, it is considered to have been deployed in **Offensive Stance**.
- **Information Disclosure & Covert Parts:**
  - Players are recommended to explain the configuration of each Unit as it is deployed (unless the description contains **`Covert`**).
  - The opposing player is entitled to review the functions of a Mech when it is deployed and view its Control Panel (**excluding Covert Parts**).

### 3.1.5 Game Start — Round Phase Sequence `[p029]`
Each Round proceeds through the following **6 Phases in strict order** until the game ends:
1. **Command Phase** (`?`)
2. **Planning Phase** (Timing Dial icon)
3. **Action Phase** (Action icon)
4. **Automatic Phase** (`!`)
5. **Delay Phase** (`...`)
6. **End Phase** (`END`)

---

## 3.2 Command Phase (`?`) `[p031–p032]`
Represents Pilots issuing instructions to Drones.

### 3.2.1 Generating Commands `[p031]`
- Each **Mech generates 1 Command** in the Command Phase by default (review active Units for special abilities/rules that modify the amount).
- At the start of the Command Phase, place the corresponding number of **Command Tokens** on each Mech's **Torso Part Card**.

### 3.2.2 Issuing Commands `[p031–p032]`
- Starting with the **First Player** of the current Round, **1 Command is issued at a time**, alternating between players.
- **Procedure:**
  1. Select an Ally Mech with a Command Token.
  2. Select an Ally Drone Unit to receive the Command.
  3. Move 1 Command Token from the Mech's card onto the selected Drone's card.
  4. **Once-Per-Phase Limit:** If a Drone has **already received a Command Token**, it **cannot** receive another during this phase `[p032]`.
  5. The selected Drone **immediately gets an Action Opportunity** and chooses **one of two** Action types:
     - **Option ① — Movement `[p031]`:** Move up to the Movement Range shown at ① on the Drone Card (bottom-right). Movement Type is determined by the Unit Icon next to the number:
       - **Ground Unit Icon** → **Basic Movement**
       - **Flying Unit Icon** → **Flying Movement**
       - **Aerial Unit Icon** → **Flying Movement**
     - **Option ② — Execute 1 Command Action `[p032]`:** Perform an Action on the Drone Card marked with the **`?` (Command) Icon**.
- Once the Drone finishes its Action, its Action Opportunity ends and the opposing player may issue 1 Command.

### 3.2.3 End of Command Phase `[p032]`
- Issuing Commands is **optional** (a player may pass/decline).
- When one player can no longer issue Commands or chooses not to, the other player may continue issuing Commands until they also can no longer or choose not to issue Commands.
- **Cleanup at End of Command Phase:** Remove the Command Tokens from **all Drones** on the Game Board, then the Command Phase ends. *(Unspent Command Tokens remaining on Mechs are removed later during End Phase 3.7.2.)*

---

## 3.3 Planning Phase `[p032]`
- Applies to **Mechs only** (Drones/Projectiles/Deployables do not use Timing Dials).
- Most Mech Parts provide 1 or 2 Actions, each having an Action Type corresponding to one of the **6 Timings** (`1: Swift`, `2: Melee`, `3: Projectile`, `4: Firing`, `5: Movement`, `6: Tactical`).
- **Secret Selection:** For each of their Mechs, players use its **Timing Dial** to **secretly** select an Action Timing for the Round.
- Place each Timing Dial **portrait face-up** next to its Control Panel once selected.
- **Core Principle:** *"Choose the corresponding Timing, then perform the corresponding Action Type during that Timing"* (unless modified by special rules/effects).
- Once all players have chosen Action Timings for all Mechs, the Planning Phase ends.

---

## 3.4 Action Phase `[p033–p036]`

### 3.4.1 Action Opportunity & Resolution Order `[p033]`
1. **Simultaneous Reveal:** At the start of the Action Phase, both players flip all Timing Dials of their Squad so all selected Timings are revealed.
2. **Fixed Timing Order:** Mechs receive Action Opportunities sequentially in this exact Timing order:
   1. **Swift** (`1`)
   2. **Melee** (`2`)
   3. **Projectile** (`3`)
   4. **Firing** (`4`)
   5. **Movement** (`5`)
   6. **Tactical** (`6`)
3. **Tie-Breaker 1 — Pilot Initiative Value (Ascending):**
   - Compare Pilots' **Initiative Values** for that specific Timing (white number printed beneath that Timing Icon on the Timing Dial).
   - **Lowest Initiative Value acts FIRST** (e.g., Initiative `2` acts before Initiative `5`).
4. **Tie-Breaker 2 — Same Timing AND Same Initiative Value (First Player Alternating):**
   - A Mech belonging to the **First Player** this Round receives its Action Opportunity first, followed by a tied Mech from the opposing side, **alternating** between sides until all tied Mechs have acted.

### 3.4.2 Choose Stance `[p034]`
- When a Mech receives an Action Opportunity, it becomes the **Active Mech** and **first** decides whether to change its Stance before performing any Actions.
- **Available Stances:** `Offensive`, `Defensive`, `Mobility`, `Shutdown`.
- **Normal Rule:** As long as the Mech is **not** in **Shutdown Stance**, it may change its Stance to `Defensive`, `Mobility`, or `Offensive` (or keep its current Stance).
- **Shutdown Edge Case:** If a Mech is in **Shutdown Stance** when it receives an Action Opportunity, the **only Action it may perform is `"Reboot"`** (see Ch. 4.1).

### 3.4.3 Maneuver and Performing Actions `[p034–p035]`
Standard 3 combinations from the base Tick pool `[p034]`:
1. **Maneuver** (`1 Maneuver Tick`) → **Short Action** of selected Timing (`1 Action Tick`) → **Short Action** of *any* Type (`1 Action Tick`).
2. **Maneuver** (`1 Maneuver Tick`) → **Medium Action** of selected Timing (`2 Action Ticks`).
3. **Long Action** of selected Timing (`1 Maneuver Tick + 2 Action Ticks`; no Maneuver).

#### Maneuver `[p034]`
- Optional adjustment Movement performed after choosing Stance.
- Uses the **`Maneuver Value`** printed on the Mech's **Chassis Card** as the Movement Range (see Ch. 4.3).
- **Mobility Stance Bonus:** If in **Mobility Stance**, Maneuver Movement Range is **doubled (`×2`)**.
- **Destroyed Chassis Edge Case:** If a Mech's **Chassis has been Destroyed**, it may **only use Maneuver to change Facing**.

#### Performing Actions `[p034–p035]`
- **Starting Action Rule:** The **first Action** performed during an Action Opportunity is the **Starting Action**; its Action Type **MUST match the Mech's selected Action Timing**.
- **Subsequent Actions:** Any Action after the Starting Action has **no Timing restriction** and may be of **any Action Type**.
- **Once-Per-Action-Opportunity Limit:** Normally, each Action of a Part can be performed **only once** within an Action Opportunity *(overridden when using Extra Ticks)*.
- **Critical Gating Rule:** If **no valid Starting Action** was declared in that Action Opportunity, **you cannot perform another Short Action** (cannot skip the Starting Action to perform an off-timing Short Action).
- **Common Actions & Part Initiation Requirement:** All Actions (including Common Actions in Ch. 6.1) must be initiated through an equipped, non-destroyed Part.

### 3.4.4 End of Action Opportunity `[p035]`
- Ends when the Active Mech has consumed all available Ticks or forfeits remaining Ticks.
- **Task Item Pickup:** Task Items are **automatically "picked up"** at the End of the Action Opportunity.

### 3.4.5 Detailed Explanation of Ticks `[p035–p036]`
- **Base Tick Generation:** `1 Maneuver Tick` (`✖`) + `2 Action Ticks` (`■`, `■`).
- **Tick Costs:**
  | Activity | Tick Cost | Notes |
  | :--- | :--- | :--- |
  | **Maneuver** | `1 Maneuver Tick` (`✖`) | Optional adjustment movement |
  | **Short Action** | `1 Action Tick` (`■`) | Usually up to 2 after Maneuver |
  | **Medium Action** | `2 Action Ticks` (`■■`) | Usually 1 after Maneuver |
  | **Long Action** | `1 Maneuver Tick + 2 Action Ticks` (`✖■■`) | Only if Maneuver is **not** performed |
- **Strict Consumption Order Rule:** Ticks must be consumed in order (`Maneuver Tick` → `Action Ticks` → `Extra Ticks`). You **cannot** use the Maneuver Tick after using an Action Tick.
- **Extra Ticks:**
  - Can **only be used AFTER** all Maneuver Ticks and Action Ticks are consumed.
  - **Cannot be combined** with standard Action Ticks (e.g., `1 remaining Action Tick + 1 Extra Tick` CANNOT pay for a Medium Action).
  - Type-restricted Extra Ticks (e.g., *"Extra Firing Tick"*) can only perform Actions of that Type.
  - **Repeat Action Exception:** When using **Extra Ticks**, a Mech **CAN** repeat an Action already performed earlier in the same Action Opportunity.

---

## 3.5 Automatic Phase (`!`) `[p037]`
- Drones automatically execute mandatory **Automatic Actions** (`!` icon) without needing a Command.

### 3.5.1 Action Opportunity `[p037]`
- Starting with the **First Player**, players **alternate** designating 1 Ally Drone to receive an Action Opportunity until all Drones have acted.

### 3.5.2 Target Logic `[p037]`
Automatic Actions **always target the nearest Enemy Unit** unless otherwise stated in the Action Text:
1. **Valid Target Filtering:** Filter Enemy Units that satisfy:
   - Unit Type Hard Filter (if Action Text restricts valid target types)
   - Within Range
   - Within Line of Sight (if Firing or Melee)
2. **Unit Type Priority Tiering:** If Action Text prioritizes a Unit Type, consider valid targets of that type first; fall back to others only if none are valid.
3. **Nearest Distance Check:** Measure distance in **Large Grids**; select the nearest valid Enemy Unit.
4. **Distance Tie-Breaker:** If tied at shortest distance, the **controlling player chooses** among tied targets.

---

## 3.6 Delay Phase (`...`) `[p038]`
- Starting with the **First Player**, players **alternate** designating 1 Ally Projectile or Deployable to perform its Delayed Action (e.g., Detonation).

---

## 3.7 End Phase (`END`) `[p038–p039]`
Sub-steps executed in **strict order**:
1. **3.7.1 Remove Units:** Remove all Mechs suffering **Integrity Loss** (`≤ 2 remaining parts`), and any Units marked "remove/destroy at the end of the round". If order matters, alternate removals starting with First Player.
2. **3.7.2 Token Management:**
   - Remove all **Red Tokens** (Square or Hexagon).
   - Flip all **Yellow Tokens** (Square and Hexagon) to their opposite (Red) side.
   - Remove all **Command Tokens** (from Mech Part Cards and Drone Cards).
3. **3.7.3 Check Tasks and Victory Conditions:** Evaluate Task progress, award VP, check win conditions / round limit.
4. **3.7.4 End of Round:** Flip the **First Player Token** (passes to opposing player) and begin the next Round. Standard game length is **5 Rounds**.
