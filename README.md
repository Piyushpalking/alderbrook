# Alderbrook — Living Open-World 3D Mobile Game

[![Download APK](https://img.shields.io/badge/Download-APK%20Release-f0b85f?style=for-the-badge&logo=android)](https://github.com/Piyushpalking/alderbrook/releases/latest)
[![Build APK](https://github.com/Piyushpalking/alderbrook/actions/workflows/build-apk.yml/badge.svg)](https://github.com/Piyushpalking/alderbrook/actions/workflows/build-apk.yml)

A living, breathing open-world 3D mobile game built around **emergent human simulation**: 24 handcrafted citizens with distinct personalities, emotions, social ties, daily routines, persistent memories, gossip propagation, proactive confrontations, random town events, and consequences—all inside a single unified repository shipping **three targets** sharing one canonical JSON schema (`shared/`).

## Project Structure

```
living-world-game/
├── shared/          # Canonical JSON world, 24 NPCs, story arcs, dialogue, items/vehicles & save schema
├── web/             # Target 1: Playable Three.js WebGL2 + TypeScript + Vite PWA
├── mobile-flutter/  # Target 2: Flutter 3.50 Android/iOS wrapper + native World Dossier & APK
├── engine-godot/    # Target 3: Godot 4.3+ project package with GDScript simulation & AAA asset-swap guide
├── tools/           # Cross-target validators & sync scripts
├── .github/workflows/ # Automated CI/CD: validates, tests, builds release APK + SHA-256 & publishes Release
└── docs/            # Approved design spec & implementation plan
```

## Key Features Implemented

- **Real-time PBR 3D Open World (`web/`):** 12 districts (Maple Terrace residential, Alder Row commercial, Harbor Market, Alder Diner, Alderbrook Clinic, Civic Precinct police, Alderbrook College, Central Park with Mirror Pond & flowerbeds, Perimeter Highway, Oakhaven Farms, Alderwood Plaza offices, Cedar Ridge wilderness), 22 buildings, 7 furnished enterable interiors with **live 3D home upgrade props**, cycling traffic signals, crosswalks, 6-stop transit bus loop, and 4 hidden discoverable landmarks.
- **Dynamic Lighting & Weather:** Procedural gradient sky dome, sun/moon orbit, ACES Filmic tone mapping, wet-road roughness sheen, animated rain particles, storm lightning & thunder, fog, and street/window/porch-lantern glow at night.
- **Articulated 3D Characters:** Proportional sculpted humanoids with expressive eyes, animated brows & mouths reacting to mood, varied hair styles/occupational outfits, and smooth procedural animations (`idle`, `walk`, `run`, `punch`, `talk`, `flee`, `swim`).
- **Advanced Human AI & Consequence Engine (`web/src/sim/`):**
  - 24 unique citizens with personality traits (`friendliness`, `boldness`, `suspicion`, `forgiveness`, `vindictiveness`, `sociability`, `empathy`, `honesty`), emotions, boundaries, cash, goals, secrets, and 24h routines (with storm-shelter overrides).
  - Personality-driven reactions to punches, bumps, vehicle hits, insults, threats, gifts, help, apologies, and **restitution payments** (bold/vindictive retaliate; shy flee; forgiving accept apologies; police cite fines or holding-cell time skips).
  - **Proactive NPC confrontations** when bold, grudging citizens catch up with you outdoors.
  - **Autonomous NPC-to-NPC rival & friend events** plus clickable **random living-world events** (lost wallet, clinic volunteer drive, market flash sale, Mirror Pond lantern gathering).
  - Bounded credibility-decayed **gossip propagation** (`3` hops max, `0.75×` credibility decay, zero duplicate loops) so incidents spread through social ties and alter third-party dialogue before you speak to them.
- **Dynamic Branching Story ("The Alderbrook Ripple"):** 4 interwoven arcs with soft calendar deadlines, sleep-skip warnings, and 5 emergent endings (*Heart of Alderbrook*, *Truth Above All*, *The Self-Made Hustler*, *Persona Non Grata*, *The Quiet Homestead*).
- **Player Life Simulation:** Vitals (`health`, `stamina`, `hunger`, `thirst`, `energy`), cash, fines, inventory, skills, 4 interactive jobs, shopping, home upgrades, character customization (skin, hair, jacket, shirt, pants), vehicle ownership/paint/tuning with live speedometer, swimming, and non-lethal clinic recovery.
- **Mobile Touch Controls & Audio:** Virtual thumbstick, drag camera look, contextual Interact button, driving controls, touch scale/opacity/left-handed settings, Graphics Low/Med/High presets, procedural Web Audio soundscape, World Dossier (Discovery Journal default + **Town Log** + optional **Simulation Inspector**), 3 save slots + JSON export/import.

## Running & Building

### 1. Validate & Sync Shared Schemas
```bash
python3 tools/validate_shared.py
```

### 2. Web / PWA 3D Game (`web/`)
```bash
cd web
npm install
npm test          # Run 10 Vitest simulation tests
npm run build     # TypeScript check + production Vite build -> dist/
npm run dev       # Local dev server (http://localhost:5173)
```

### 3. Flutter Android/iOS Wrapper (`mobile-flutter/`)
Bundles the compiled `web/dist` offline via an embedded `127.0.0.1` loopback server inside a WebView with native haptics, file-backed save sync, lifecycle auto-save, and a native **World Dossier** viewer.
```bash
cd mobile-flutter
flutter analyze
flutter test
flutter build apk --debug
```

### 4. Godot 4 AAA Asset-Ready Package (`engine-godot/`)
Open `engine-godot/project.godot` in **Godot 4.3+** and follow `engine-godot/docs/AAA_ASSET_SWAP_GUIDE.md` to swap in external photorealistic CC4/MetaHuman/Quixel GLB assets while keeping full JSON save compatibility.
```bash
python3 tools/validate_godot.py
```

> **Honest Scope Note:** AAA photorealistic human scans and commercial 3D asset packs cannot be synthesized inside a headless VM; Target 1 delivers procedural PBR WebGL2 fidelity directly runnable and tested here, while Target 3 provides the clean Godot 4 drop-in architecture. Godot is not installed in the build VM, so `engine-godot/` is statically validated via `tools/validate_godot.py`.
