# Alderbrook — Living Open-World 3D Mobile Game Design

**Date:** 2026-12-27  
**Status:** Approved (user accepted all recommended defaults on 2026-12-27)  
**Workspace:** `/home/antigravity/living-world-game` (standalone local repository, separate from `rea-mobile`)  
**Scope Size:** Full multi-target project (3 delivery targets sharing one canonical world & simulation schema)

---

## 1. Intent & Why

Create **Alderbrook** — a living, breathing open-world 3D mobile game where the world feels like a real community instead of a scripted video game stage. The heart of the experience is **emergent human behavior**: every NPC has a unique identity, personality, emotions, relationships, daily routine, and persistent memories. Actions carry lasting consequences—an accidental punch, a kept promise, a gift, or an insult ripples outward through personality-driven reactions, social gossip, confrontations, forgiveness, and a branching story that adapts to how the player actually lives.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Deliver a **genuinely playable, tested, interactive 3D open-world game** with PBR lighting, dynamic day/night, weather, water, vehicles, traffic, enterable interiors, mobile touch controls, procedural audio, and persistent saves.
- Implement a **deep, real NPC simulation**: personalities, emotions, memories, gossip spread, NPC-to-NPC relationships, independent schedules, emergency/police response, contextual dialogue, and dynamic branching story arcs with multiple endings.
- Ship **all three requested targets** built on a single canonical JSON schema (`shared/`):
  1. **`web/`**: Playable 3D WebGL2/Three.js + TypeScript PWA (primary verified playable build).
  2. **`mobile-flutter/`**: Native Flutter Android/iOS wrapper + World Dossier companion app bundling the offline web build into a buildable Android APK.
  3. **`engine-godot/`**: Structured Godot 4 project package with GDScript ports of all core systems, ready for local AAA photorealistic asset swaps.
- Verify every claimed system with automated tests, builds, and browser visual QA.

### Non-Goals
- Synthesizing licensed AAA photorealistic human scans, mocap libraries, or gigabyte-scale city asset packs from scratch inside this headless VM.
- Multiplayer networking or cloud-hosted backend servers (the game is 100% offline-first with local persistent saves and JSON export/import).
- Running Unity, Unreal, Blender, or Godot editor binaries inside this environment (none are installed here).

### Anti-Goals (Would Be a Failure Even If Code Compiles)
- Static "block demo" visuals or empty flat planes labeled as a city.
- Fake/stubbed AI where NPCs wander randomly or reset opinions after a few seconds or area reload.
- Linear quest rails that ignore player behavior, relationships, or past incidents.
- Unplayable mobile controls, cluttered unreadable HUD, or unverified claims about features working.

---

## 3. Environment Constraints

- Available on VM: **Node.js v22.23.5**, **npm**, **Python 3.12**, **Flutter 3.50.0 / Dart 3.14.0**, **Android SDK (platforms 34/35/36, build-tools 33–35)**, **Java**, headless browser subagent.
- Not available on VM: Unity, Unreal Engine, Godot binary, Blender, licensed photorealistic 3D asset packs.
- Visual realism strategy: maximize real-time WebGL2 **PBR quality** via procedural multi-channel canvas textures (albedo, normal, roughness, AO, emissive), PMREM environment lighting, ACES Filmic tone mapping, dynamic shadows, sky/atmosphere shader, wet-surface rain/puddle response, animated water, rich architectural detailing, and articulated procedural characters with expressive facial features and smooth animations. Provide clean GLB asset hooks across both Three.js and Godot 4 so external photorealistic assets drop in seamlessly.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| --- | --- | --- | --- |
| **1. WebGL2 / Three.js + PWA** | Playable TypeScript 3D game in browser with PBR lighting, weather, vehicles, touch controls, and deep pure-TS simulation engine. | Fastest to iterate, run, unit-test, and visually QA right here. Visual ceiling is procedural PBR WebGL rather than Unreal/Nanite. | **Selected (Target 1)** |
| **2. Flutter Android/iOS App** | Native Flutter app bundling the offline game build inside a WebView bridge plus native haptics, lifecycle save hooks, and a native World Dossier inspector. | Produces a real installable Android APK right here using installed Flutter 3.50 & Android SDK; delegates heavy 3D PBR rendering to WebGL rather than weaker native Flutter 3D. | **Selected (Target 2)** |
| **3. Godot 4 AAA Project Package** | Clean Godot 4 project mirroring the exact `shared/` JSON world/save schema with GDScript simulation, sky/weather, character/vehicle controllers, and asset-swap guide. | Highest ceiling for true photorealistic MetaHuman/Quixel/CC4 GLB assets on desktop/mobile later; cannot be runtime-executed on this VM so verified statically. | **Selected (Target 3)** |

The user explicitly selected **1, 2, and 3** as a new standalone project. Unifying them around **`shared/`** prevents divergent toy prototypes and keeps world data, NPC identities, story flags, and save files 100% interchangeable across targets.

---

## 5. Architecture & Canonical Shared Schema (`shared/`)

```
/home/antigravity/living-world-game/
├── shared/
│   ├── world-data.json          # Districts, buildings, interiors, road graph, bus route, hidden spots, shops, jobs
│   ├── npcs-seed.json           # 24 handcrafted citizens with full identity, personality, ties, schedules, secrets
│   ├── story-seed.json          # 4 interwoven story arcs, event triggers, flags, branching endings
│   ├── dialogue-templates.json  # Personality/emotion/memory/gossip-keyed dialogue pools & action rules
│   ├── items-vehicles.json      # Items, clothing, gifts, foods, jobs, vehicle archetypes, customization options
│   └── save-schema.json         # JSON Schema (draft 2020-12) for persistent save snapshots across all 3 targets
├── web/                         # Target 1: Playable Three.js + TypeScript + Vite PWA
├── mobile-flutter/              # Target 2: Flutter 3.50 Android/iOS wrapper + native World Dossier & APK
├── engine-godot/                # Target 3: Godot 4.x project + GDScript simulation + AAA asset swap guide
├── tools/                       # Schema validator & asset-sync scripts (keeps shared/ mirrored into web, flutter, godot)
└── docs/superpowers/specs/      # This design doc
```

---

## 6. Target 1 — Playable 3D Open-World Game (`web/`)

### 6.1 Visual & Rendering Systems (Three.js WebGL2)
- **PBR Material Library (`web/src/world/materials.ts`)**: Procedurally generated 512px/1024px `CanvasTexture` sets (albedo + bump/normal + roughness + emissive) for asphalt (with lane paint & dampness response), sidewalks/pavers, brick, stucco, wood siding, clapboard, painted plaster, tile, grass/soil, cobblestone, bark, metal, glass reflections, corrugated roofs, signage canvases, interior flooring, and fabric.
- **Lighting, Sky & Atmosphere**: Dynamic sun/moon orbit driven by the world clock, procedural gradient sky dome with sunset/dawn scattering, hemisphere bounce light, directional sun with tuned shadow maps (scalable by Graphics preset), PMREM environment map updates, exponential distance fog shifting with weather and time of day.
- **Dynamic Weather**: State machine (`clear`, `cloudy`, `fog`, `rain`, `storm`) with smooth transitions, falling rain streaks, wind gusts, storm lightning flashes + thunder delay, darkened clouds, puddles/wet-road sheen (reduced roughness on outdoor horizontal surfaces during rain), and NPC shelter-seeking behavior.
- **Water**: Animated shader/normal-rippled water surface for the Central Park pond and Countryside River/Lake with Fresnel sky reflection and playable swimming buoyancy.
- **Graphics Quality Presets**: `Low` (mobile battery-saver: 1.0 DPR cap, simple shadows, reduced particle/crowd distance), `Medium` (balanced default), `High` (full DPR up to 2.0, sharper shadows, richer reflections & draw distance).

### 6.2 Open World Layout (~560m × 560m Seamless Valley)
Built from `shared/world-data.json` with a connected road grid, sidewalks, crosswalks, streetlights (glowing automatically at dusk/night), benches, trees/shrubs/grass tufts, traffic lights, and district signage:
1. **Residential Neighborhood**: 6 distinct houses, yards, fences, driveways, and the **Player's Starter Home** (enterable interior: bed for sleeping, wardrobe mirror, stash, kitchen counter, purchasable décor upgrades).
2. **Commercial District & Offices**: Multi-story brick/glass buildings, café terrace, office building (enterable lobby with work desk/bulletin board), ATM, street lamps.
3. **Market & Shopping Plaza**: Covered market stalls, awnings, crates, produce displays, and an **enterable General Store & Clothing Shop**.
4. **Diner / Restaurant ("Alder Diner")**: Neon/backlit sign, outdoor booths, **enterable interior** with counter, stools, booths, kitchen pass, food ordering, and diner shift job.
5. **Hospital / Clinic ("Alderbrook Clinic")**: Ambulance bay, **enterable interior** with reception, beds, medical cabinet, healing & clinic helper job.
6. **Police Station**: Parked cruiser, **enterable interior** with front desk, notice board, holding cell, fine/warrant resolution.
7. **School & College Campus**: Quad lawn, clocktower façade, benches, **enterable main hall / classroom wing**.
8. **Central Park**: Winding paths, animated pond (swimmable), stone bridge, fountain, playground props, mature trees, flowerbeds, evening lanterns.
9. **Roads & Perimeter Highway**: Two-lane paved avenue network, pedestrian crossings, outer highway ring with guardrails and scenic curves.
10. **Village & Countryside**: Red barn, timber farmhouses, orchard trees, fenced fields, dirt track, river/lake shoreline (swimmable), wooden dock.
11. **Public Transport**: Animated City Bus following a continuous loop across 6 marked bus shelters; player can board at any stop to ride smoothly or fast-travel between districts for a small fare.
12. **Hidden & Discoverable Locations** (tracked in persistent world state + discovery reward):
    - Old Ridge Observatory Overlook (high hill path above countryside)
    - Abandoned Boathouse (contains key clue for the boathouse ledger arc)
    - Woodland Shrine / Old Stone Well (hidden grove behind park ridge)
    - Storm Culvert Tunnel Entrance (under highway embankment)

*Interior Entry Strategy*: Walk to any enterable building door → Interact button seamlessly transitions camera & player into the richly furnished interior attached cleanly in world space (or pocket-loaded immediately above/below with full exit door back to exact street spot), preserving exact weather-muffled audio and lighting so interiors feel grounded and never break collision or mobile performance.

### 6.3 Articulated 3D Characters
- Built from sculpted proportional hierarchies (head with nose/brow/cheek/ear structure, expressive eyes with eyelids/pupils that shift with emotion, brow angles & mouth shapes for happy/angry/fearful/sad/neutral, hair style variants, neck, torso, fitted jackets/shirts/aprons/uniforms by occupation, articulated upper/lower arms, hands, hips, upper/lower legs, shoes) — **never** bare cubes or capsules.
- Distinct clothing & skin-tone palettes matching each NPC's identity, age, and occupation (doctor coat, police uniform, diner apron, student jacket, farmer flannel, merchant vest, office blazer).
- Smooth procedural animation state machine: `idle` (breathing + weight shift), `walk`, `run`, `sit`, `talk` (head nod + hand gesture), `wave`, `punch`, `hit_react`, `flee`, `swim`, `drive`, `sleep`.
- LOD & culling: full animation/expression within close range; simplified update rate and frustum culling beyond mobile distance threshold.

### 6.4 Pure-TS Living World Simulation Engine (`web/src/sim/`)
Zero Three.js dependency — fully deterministic and unit-tested with Vitest.

- **24 Handcrafted Citizens** (doctors, police officers, shopkeeper, diner cook, mayor/councilor, teacher, students, farmer, mechanic, delivery coordinator, journalists, retirees, neighbors, rivals) with:
  - Identity: `id, name, age, gender, occupation, homeId, workplaceId, cash, income`
  - Appearance: skin tone, hair style/color, height/build scale, outfit colors/role
  - Personality (0–1 traits): `friendliness, boldness, suspicion, forgiveness, vindictiveness, sociability, empathy, honesty`
  - Emotions (0–100 dynamic, slowly decaying toward baseline): `anger, fear, trust, joy, sadness, stress`
  - Personal boundaries (personal space tolerance, tolerance for insults/physical contact, bribery/rule attitude)
  - Social Graph: `ties[otherId]` (`relation`: family/friend/partner/coworker/rival/neighbor/stranger, `affinity`: -100..100, `trust`: 0..100)
  - Player Relationship: `affinity` (-100..100), `trust` (0..100), `respect` (0..100), `fear` (0..100), `grudge` (0..100), `interactionCount`, `lastInteractionTime`
  - Daily Schedule: hour-indexed routine blocks (`sleep, morning_routine, commute, work, lunch, errand/shop, socialize, leisure, dinner, home`) with weather overrides (seeking indoor shelter during storms).
  - Personal goals & secrets (linked to story arcs).
- **Memory & Consequence Pipeline**:
  - Meaningful events emit a `WorldIncident` (`type, actorId, targetId, locationId, severity, witnessIds, timestamp, context`).
  - Every witness and participant creates a `MemoryRecord` (`source: 'direct' | 'witnessed' | 'gossip'`, `credibility`, `salience`, `summary`, `resolved`).
  - **Personality-driven Reaction Resolver**:
    - Accidental bump or punch (`severity` scaled by repeat count & player weapon/force):
      - Bold + Aggressive/Vindictive → confronts verbally or physically retaliates.
      - Shy / Low-boldness → recoils, flees, calls for help, avoids player later.
      - Forgiving + High-empathy → stunned/upset, open to sincere apology.
      - High-sociability → actively spreads the incident to friends, family, and coworkers.
      - Officer / law-minded → intervenes, issues warning/fine, tracks unresolved offenses.
  - **Social Gossip Propagation**: During periodic social ticks when two NPCs are within conversation range (or co-located indoors/at work), high-salience unresolved memories propagate from speaker to listener with credibility decay (`0.75×` per hop) and relationship shift influenced by how much the listener trusts the speaker!
  - **Reputation System**: Town-wide composite derived dynamically from NPC opinions (plus district modifiers: e.g., respected at Market vs distrusted by Police).
  - **Confrontation & Reconciliation**: NPCs with high `grudge` + `boldness` remember unresolved incidents and approach the player later when paths cross to confront or demand restitution; NPCs with high `fear` steer clear and refuse casual chat. Sincere apologies, gifts, favors, or paying restitution genuinely resolve memories over time.
- **Independent NPC-to-NPC Life**:
  - NPCs chat, dine, work, shop, argue, help each other, and slowly evolve their *own* affinities/rivalries independently of the player.
  - Off-screen simulation runs in compressed 5-second world ticks so people arrive at work, finish shifts, gossip, and change moods even across town.
- **Dynamic Contextual Dialogue System**:
  - Builds contextual greeting, body lines, and 3–6 player response options dynamically from:
    - NPC personality voice style (`warm`, `guarded`, `blunt`, `timid`, `dramatic`, `formal`)
    - Current emotion & player relationship tier (`Hostile`, `Wary`, `Stranger`, `Acquaintance`, `Trusted`, `Close Friend`)
    - Most salient unresolved memory or freshly heard gossip (explicitly naming who told them!)
    - Active story flags, time of day, weather, and current location.
  - Actions: Friendly Chat, Ask Rumors, Offer Help, Give Gift/Cash, Apologize, Insult, Threaten, Trade/Shop, Take Job, Quest/Arc Action, Explain/Make Peace.
- **Dynamic Branching Story ("The Alderbrook Ripple")**:
  - 4 interwoven, non-linear arcs that respond to player reputation, relationships, and incidents:
    1. **The Clinic Funding Vote**: Clinic needs community backing vs commercial developer pressure — who you help, alienate, or bribe flips the outcome.
    2. **The Boathouse Ledger**: Hidden evidence in the Abandoned Boathouse implicating a respected local figure — expose it to Police/Journalist, blackmail, return it quietly, or destroy it.
    3. **Two Families Divided**: Long-running feud between the market merchant and countryside farmer — mediate, side with one, or inflame it.
    4. **Officer's Dilemma**: A deputy's strained loyalty tied directly to how the player treats town law & emergencies.
  - Keeping/breaking promises, helping strangers, assaulting key NPCs, or ignoring pleas dynamically updates flags and locks/unlocks branches.
  - **5 Emergent Endings** triggered when key arcs reach resolution (or accessible via town milestone summary): *Heart of Alderbrook*, *The Quiet Homestead*, *Self-Made Tycoon*, *Truth Above All*, *Persona Non Grata*. Players can keep living freely after seeing their ending summary.
- **Player Life Simulation**:
  - Vitals: `health` (0–100), `stamina` (0–100), `hunger` (0–100), `thirst` (0–100), `energy/sleep` (0–100).
  - Economy: `cash`, repeatable interactive jobs (Market Crate Delivery, Diner Order Shift, Clinic Supply Run, Farm Harvest Errand), shops (food, drinks, medkits, gifts, clothes, vehicle paint/tune upgrades), home upgrades (bed comfort, bookshelf, radio, potted plants, porch lights).
  - Character customization: name, skin tone, hair style/color, jacket/shirt/pants colors.
  - Skills: `athletics`, `charisma`, `driving`, `workcraft` (level up naturally through use).
- **Vehicles & Traffic**:
  - 3 player-drivable archetypes (Alder Sedan, Ridge Pickup, City Compact) + AI City Bus + ambient road traffic cars.
  - Physics: acceleration curve, braking/reverse, speed-sensitive steering, body pitch/roll suspension feel, collision impulse + bumper damage meter, functional headlights/brake lights/turn feedback, horn (which startles nearby pedestrians!).
  - Vehicle customization at the Commercial Garage/Lot (paint color, tuned engine/handling upgrades).
  - AI traffic follows the road lane graph smoothly and yields to intersections, stopped vehicles, and crossing pedestrians/player.

### 6.5 Mobile Touch Controls, UI & Persistence
- **Controls**: Virtual left thumbstick, right-side camera drag look, context Interact button (Talk / Enter Door / Board Bus / Enter Car / Pick Up / Sleep), Action buttons (Sprint, Jump, Strike/Push, Use Quick Item), Driving mode overlay (Steer Left/Right, Gas, Brake/Reverse, Horn, Exit). Full keyboard + mouse fallback on desktop browsers.
- **Customizable Layout**: Control scale slider, opacity slider, left/right handed swap, compact/spread preset — persisted in settings.
- **UI Panels** (responsive across portrait & landscape mobile aspect ratios):
  - Compact translucent HUD: vital rings/bars, cash, time + weather badge, minimap with district labels & NPC/bus/story markers, dynamic consequence toast ("Maya remembered this • She may tell Rohan").
  - Pause Menu: Resume, **World Dossier** (NPC directory, relationship meters, memories, gossip log, story arc tracker, discovered places, player skills/customization), Graphics settings, Audio settings, Controls customizer, 3 Save Slots + Auto-Save + Export/Import JSON.
- **Audio (`web/src/audio/AudioEngine.ts`)**: Web Audio API procedural soundscape: ambient city/park/countryside beds, rain/thunder, surface-aware footsteps, car engine pitch + horn, door chime, hit thud, positive/negative social stingers, gentle adaptive harmonic music.
- **Persistence**: Auto-saves to `localStorage` / IndexedDB (with 3 manual slots + schema-validated JSON export/import). Every NPC memory, relationship, gossip item, incident, discovered place, home upgrade, vehicle state, player vital, and story flag survives closing and reopening.

---

## 7. Target 2 — Flutter Mobile Wrapper & Companion (`mobile-flutter/`)

- **Platform**: Flutter 3.50 / Dart 3.14 targeting Android (API 24–36, verified APK build) and iOS project structure.
- **Architecture**:
  - Bundles the compiled `web/dist` offline game assets inside `assets/web/` and serves them locally to `webview_flutter` (via a lightweight loopback `HttpServer` bound to `127.0.0.1:0` so ES modules, PWA assets, and shaders load cleanly with zero network required).
  - JavaScript channel bridge (`AlderbrookBridge`) connecting the web game to native Flutter capabilities:
    - Haptic feedback (`HapticFeedback.mediumImpact` / `lightImpact`) on punches, collisions, button taps, and consequences.
    - Persistent native file backup of save JSONs inside app documents directory (surviving WebView cache clears) + share/import save files.
    - Lifecycle pause/auto-save triggers on app backgrounding.
  - Native Flutter screens:
    - Polished dark-glass splash/launcher (Continue, New Game, World Dossier, Settings).
    - Full-screen immersive landscape/portrait game canvas with safe-area support.
    - Native **World Dossier** sheet reading the exact same `save-schema.json` snapshot (NPC relationship graph, memory timeline, gossip web, story arcs, endings unlocked).
- **Verification**: `flutter analyze`, `flutter test`, and `flutter build apk --debug` (or `--release` if cleanly runnable without custom keystore).

---

## 8. Target 3 — Godot 4 AAA Project Package (`engine-godot/`)

- Structured Godot 4.3+ project (`project.godot`, `scenes/`, `scripts/`, `data/` synced from `shared/`, `docs/AAA_ASSET_SWAP_GUIDE.md`).
- **Complete GDScript Architecture** mirroring `web/src/sim/` and `shared/save-schema.json`:
  - `scripts/core/GameState.gd` (Autoload singleton managing clock, weather, player, NPCs, incidents, story flags)
  - `scripts/core/WorldClock.gd` & `scripts/core/WeatherSystem.gd` (ProceduralSkyMaterial, DirectionalLight3D sun/moon, VolumetricFog/rain GPUParticles3D hooks)
  - `scripts/ai/NpcMind.gd` (personality traits, emotions, memories, reaction resolver, schedule runner)
  - `scripts/ai/RelationshipManager.gd` (player/NPC affinities, gossip propagation, reputation)
  - `scripts/ai/DialogueEngine.gd` (contextual dialogue generation from templates + memories)
  - `scripts/story/StoryDirector.gd` (4 branching arcs + 5 endings)
  - `scripts/player/ThirdPersonController.gd` & `scripts/player/PlayerLife.gd` (vitals, jobs, inventory, skills)
  - `scripts/vehicles/VehicleController.gd` (`VehicleBody3D` suspension/lights/horn/damage hooks)
  - `scripts/persistence/SaveManager.gd` (JSON read/write compatible with `shared/save-schema.json`)
  - `scripts/ui/TouchHUD.gd` (mobile virtual joystick, interact/action buttons, pause/dossier)
- `scenes/MainWorld.tscn` + `scenes/Player.tscn` + `scenes/NpcBase.tscn` + `scenes/VehicleBase.tscn` + `scenes/TouchHUD.tscn` cleanly wired and referencing real scripts and nodes.
- `docs/AAA_ASSET_SWAP_GUIDE.md` explaining exactly how to drop in photorealistic CC4/MetaHuman characters, Quixel Megascans PBR textures, and city GLB packs on a local workstation.
- **Honest Verification Note**: Godot binary is not installed in this VM; a Python validator checks `.tscn` / `.gd` / `project.godot` resource paths and JSON schema compatibility.

---

## 9. Left to the Builder

- Exact procedural textures, building silhouettes, street names, NPC names/bios, dialogue prose, and harmonic music chord progressions.
- Exact tuning numbers for vital drain, cash rewards, vehicle acceleration, gossip hop decay, and LOD distances.
- Specific Flutter package versions compatible with Flutter 3.50 / Dart 3.14 and Gradle 8/AGP in this container.
- Exact color palette & UI typography (aiming for crisp, warm-cinematic, readable mobile glass HUD with high contrast).

---

## 10. Verification & Acceptance Criteria

1. `python3 tools/validate_shared.py` passes (validates `shared/*.json` against schemas and syncs to `web/`, `mobile-flutter/`, `engine-godot/`).
2. `cd web && npm test` passes (comprehensive Vitest suite covering memory creation, personality reactions, gossip spread, NPC routines, NPC-to-NPC relationships, dialogue context, story branching/endings, player life/jobs/shops, traffic/vehicle state, save/load round-trip).
3. `cd web && npm run build` passes cleanly with zero TypeScript errors.
4. Browser visual & interactive QA verifies:
   - World renders richly in 3D with PBR lighting, sky/day-night, weather, buildings, roads, trees, pond, vehicles, and articulated NPCs.
   - Zero uncaught console/runtime errors.
   - Controls move player & camera, interact opens contextual dialogue, triggering an incident updates NPC emotion/memory/gossip toast, entering a building shows its interior, driving moves a vehicle, pause/settings/dossier/save/load work across reload.
5. `cd mobile-flutter && flutter analyze && flutter test && flutter build apk --debug` passes and produces a real `.apk` file.
6. `python3 tools/validate_godot.py` passes with zero broken resource references or missing script bindings.

---

## 11. Approved Decisions (Resolved 2026-12-27)

- **Combat, failure & NPC mortality (non-lethal):** Grounded non-lethal simulation with no firearms/weapons. Punches, shoves, and vehicle bumps trigger clinic recovery, lasting grudges, witness alerts, police confrontations, fines, or holding-cell time skips. Player reaching 0 health wakes at Alderbrook Clinic minus a treatment fee (no permanent game-over soft-lock). Key story NPCs never permanently die.
- **World Dossier visibility:** Discovery journal by default (only people met, places discovered, rumors heard, and witnessed/told facts appear). Includes an optional **"Simulation Inspector"** toggle in Settings to inspect raw NPC traits, full gossip web, emotions, and story flags live.
- **Story pacing:** Soft in-game calendar deadlines for key community events (e.g., Clinic Funding Vote, Boathouse Ledger deadline, Market/Farm mediation). Ignoring a crisis lets the town decide autonomously and opens alternate branches. Sleep UI warns before skipping across an upcoming deadline.
- **Godot 4 target (`engine-godot/`):** Clean, statically validated GDScript ports of all simulation systems plus minimal greybox/hook `.tscn` scenes and an asset-swap guide ready for external photorealistic GLB/FBX packs.
- **Cross-target save contract:** `save-schema.json` anchors saved positions via semantic IDs (`districtId`, `buildingId`, `anchorId`) plus engine-local `(x, y, z)` offsets so Three.js and Godot 4 load the same save cleanly.
- **Interactive jobs:** Compact, genuine in-world 3D tasks (crate delivery pickups/dropoffs, diner booth service, clinic supply run, farm harvest markers) with skill XP and cash payouts.
- **Mobile layout & performance floor:** Landscape-preferred for 3D gameplay with responsive portrait fallback; menus and World Dossier adapt cleanly to both orientations. Targets 30–60 fps on Android API 24–36 WebView via scalable `Low` / `Medium` / `High` PBR texture sizes, shadow maps, and draw distances.

