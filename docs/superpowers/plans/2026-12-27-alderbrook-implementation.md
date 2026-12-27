# Alderbrook Implementation Plan

> **For agentic workers:** Executing inline (Native mode) task-by-task with thorough verification after each phase. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **Alderbrook**, a living, open-world 3D mobile game with an emergent NPC memory/personality/gossip/relationship/story simulation across three unified targets (`web/` Three.js PWA, `mobile-flutter/` Android/iOS APK wrapper, `engine-godot/` Godot 4 package) sharing a canonical `shared/` JSON schema.

**Architecture:** One canonical `shared/` data layer drives all three targets. `web/` holds the pure-TypeScript simulation engine (`src/sim/`), procedural PBR Three.js 3D world (`src/world/`), Web Audio synthesizer (`src/audio/`), and mobile-first touch HUD/UI (`src/ui/`). `mobile-flutter/` bundles the compiled `web/dist` build over an offline loopback server inside a WebView with native haptics, file-backed save sync, and a native World Dossier viewer. `engine-godot/` mirrors the simulation and save schema in GDScript with minimal hook scenes ready for external AAA asset swaps.

**Tech Stack:** TypeScript 5, Vite, Three.js, Vitest, Web Audio API, Flutter 3.50 / Dart 3.14, Android SDK (API 24–36), Godot 4.3+ GDScript, Python 3 validators.

**Spec:** `docs/superpowers/specs/2026-12-27-living-world-game-design.md`

## Global Constraints
- Standalone local git repo at `/home/antigravity/living-world-game` (do not touch `Piyushpalking/rea-mobile`).
- Non-lethal grounded simulation (no weapons; clinic recovery / police fine / holding-cell time-skip).
- World Dossier defaults to player-discovery journal; optional Simulation Inspector toggle exposes full internal AI state.
- Soft calendar deadlines for story arcs with sleep-skip warnings.
- Save files anchor positions semantically (`districtId`, `buildingId`, `anchorId`) plus engine-local offsets, validated against `shared/save-schema.json`.
- Zero unverified claims: run Vitest, `tsc --noEmit`, `vite build`, browser visual QA, `flutter analyze`, `flutter test`, `flutter build apk --debug`, and Python validators.

## Review Focus
1. **Repeat/accident incident edge case:** Accidental vehicle bump vs repeated punch must escalate differently without permanently corrupting NPC state or soft-locking a story arc NPC.
2. **Gossip cycle/explosion:** NPC-to-NPC gossip must never duplicate the same incident infinitely or re-infect the originator, and credibility must decay cleanly per hop.
3. **Sleep across story deadline:** Sleeping must trigger a warning when crossing an active arc deadline, and advancing past it must resolve the arc autonomously once (never firing twice).
4. **Interior/exterior transition & save reload:** Saving while inside an interior (or driving a vehicle) and reloading must restore player position, camera, weather audio muffling, and exit anchor cleanly.
5. **Corrupted/old save import:** Importing malformed or schema-invalid JSON must reject gracefully with a clear error message rather than wiping active progress.

---

### Task 1: Canonical Shared Schema & Sync Tools
- Create `shared/world-data.json` (12 districts, 20+ buildings including 6 enterable interiors, road/sidewalk graph, 6-stop bus loop, 4 hidden locations, 4 job stations, shop counters, home anchors).
- Create `shared/npcs-seed.json` (24 handcrafted citizens with identity, occupation, appearance, personality traits, baseline emotions, boundaries, preferences, social ties, daily schedules, goals, secrets).
- Create `shared/story-seed.json` (4 interwoven arcs with soft calendar deadlines, flags, decision hooks, and 5 emergent endings).
- Create `shared/dialogue-templates.json` (personality voice pools, relationship/emotion modifiers, incident/gossip recall lines, contextual choices).
- Create `shared/items-vehicles.json` (foods, drinks, medicine, gifts, clothes, home upgrades, 4 jobs, 3 drivable vehicles + city bus, customization options).
- Create `shared/save-schema.json` (JSON Schema draft 2020-12).
- Create `tools/validate_shared.py` (validates integrity, unique IDs, cross-references between NPCs/buildings/schedules/story/items, and syncs `shared/` into `web/public/data/`, `mobile-flutter/assets/data/`, `engine-godot/data/`).

### Task 2: Pure-TS Living World Simulation Engine (`web/src/sim/`)
- Files: `types.ts`, `rng.ts`, `worldState.ts`, `incidents.ts`, `gossip.ts`, `routines.ts`, `npcSocial.ts`, `dialogue.ts`, `story.ts`, `playerLife.ts`, `traffic.ts`, `persistence.ts`, `index.ts`.
- Unit tests (`web/src/sim/__tests__/sim.test.ts`):
  - Personality-differentiated reaction test (bold confronts/retaliates, shy flees, forgiving accepts apology, vindictive holds grudge).
  - Gossip propagation with credibility decay, hop cap, no infinite duplication, and third-party dialogue awareness.
  - Independent NPC routines + rain shelter override + NPC-to-NPC affinity shifts.
  - Contextual dialogue referencing recent unresolved memory & gossip speaker.
  - Story arcs resolving both via player action and autonomously via soft calendar deadline (including sleep deadline warning check).
  - Non-lethal clinic recovery & police fine/holding-cell resolution.
  - Jobs, shopping, skills, home upgrades, vehicle ownership/customization.
  - Save/load round-trip (exterior, interior, vehicle) + corrupt JSON rejection.
  - Off-screen simulation stability over 48 in-game hours.

### Task 3: Procedural PBR 3D World & Character Renderer (`web/src/world/`)
- Files: `materials.ts` (procedural 512px/1024px albedo/bump/roughness/emissive canvas PBR textures for asphalt, sidewalk, brick, stucco, wood, glass, grass, dirt, bark, tile, water, signage), `skyWeather.ts` (dynamic sun/moon, gradient sky dome, hemisphere/directional lighting, fog, rain particles, lightning/thunder, wet-surface roughness modulation), `buildings.ts` (detailed multi-district architecture with recessed windows, storefronts, porches, balconies, awnings, signage, streetlights, trees, park fountain/pond, farm/barn, hidden spots, bus shelters), `interiors.ts` (furnished interiors for Player Home, Alder Diner, General Store & Clothing, Alderbrook Clinic, Police Station, College Hall / Office Lobby), `characters.ts` (articulated proportional humanoids with facial features, emotion-driven eyes/brows/mouth, hair/outfit variants, procedural animation states), `vehicles.ts` (Sedan, Pickup, Compact, City Bus, AI traffic cars with lights, steering wheels, suspension tilt, damage visuals), `worldEngine.ts` (Three.js scene, camera controller with collision pullback + FP toggle, player movement/swimming/driving/combat physics, raycast/proximity interaction, LOD & quality presets Low/Med/High, WebGL context safety).

### Task 4: Procedural Audio & Mobile-First UI (`web/src/audio/`, `web/src/ui/`, `web/src/main.ts`)
- `AudioEngine.ts`: Web Audio ambient beds (city/park/countryside/indoor muffle), rain/thunder, surface footsteps, car engine RPM/horn, impact/door/social stingers, adaptive gentle music.
- Mobile-responsive HUD & controls: virtual left thumbstick, right drag camera look, contextual Interact button, Action cluster (Sprint, Jump, Strike/Push, Quick Item), Driving overlay (Steer, Gas, Brake, Horn, Exit), desktop keyboard/mouse support, customizable layout (scale, opacity, handedness).
- HUD overlays: vital rings, cash, clock/weather pill, live minimap canvas, consequence/memory toast stack, Dialogue sheet with mood badge & contextual choices, Job/Shop/Bus/Sleep/Customize modals, Pause Menu with Graphics/Audio/Controls settings, Save Slots + JSON Export/Import, **World Dossier** (discovery journal default + optional Simulation Inspector toggle exposing NPC minds/gossip web/story flags), Ending Summary modal (continue playing freely).
- PWA manifest + service worker + icon assets.

### Task 5: Web Verification & Real Browser Visual QA
- Run `cd web && npm test && npx tsc --noEmit && npm run build`.
- Serve `web/dist` locally and invoke the `browser` subagent to visually inspect 3D rendering, HUD, dialogue, incident/memory consequence flow, interior entry, driving, weather toggle, dossier, settings, save/reload, and console errors. Fix any visual or runtime issues discovered.

### Task 6: Flutter Android/iOS Wrapper & APK (`mobile-flutter/`)
- Initialize Flutter app (`alderbrook_mobile`) with dark-glass launcher, offline loopback `HttpServer` serving bundled `web/dist`, `webview_flutter` fullscreen game view, `AlderbrookBridge` JS channel (haptics, native file save backup/restore, lifecycle auto-save), and native Flutter **World Dossier** inspector sheet sharing `save-schema.json`.
- Run `flutter analyze`, `flutter test`, and `flutter build apk --debug` (verify APK artifact exists).

### Task 7: Godot 4 AAA Project Package (`engine-godot/`)
- Create `project.godot`, `scenes/` (`MainWorld.tscn`, `Player.tscn`, `NpcBase.tscn`, `VehicleBase.tscn`, `TouchHUD.tscn`), `scripts/` mirroring every simulation subsystem in GDScript, `data/` synced from `shared/`, and `docs/AAA_ASSET_SWAP_GUIDE.md`.
- Run `tools/validate_godot.py` to statically verify all `.tscn`/`.gd`/JSON cross-references.

### Task 8: Final Audit, Documentation & Clean Git Commit
- Run all validators and tests one final time, write root `README.md` with clear run/build/play instructions for all 3 targets, and summarize honestly what is verified live vs statically verified.
