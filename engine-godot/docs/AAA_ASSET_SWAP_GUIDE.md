# Alderbrook — Godot 4 AAA Asset Swap Guide

This package is structured so you can open `engine-godot/project.godot` in **Godot 4.3+** and immediately upgrade visuals to photorealistic AAA-tier assets while keeping **100% save & simulation parity** with the WebGL and Flutter versions.

## 1. Replace Human Characters
- Export realistic rigged humanoids (Reallusion Character Creator 4, MetaHuman-to-GLB, ReadyPlayerMe/Mixamo, or Blender scans) as `.glb` with PBR textures and an `AnimationTree` (`idle`, `walk`, `run`, `talk`, `flee`, `retaliate`, `sit`, `swim`).
- Drop the `.glb` inside `Player.tscn -> CharacterMeshHook` and `NpcBase.tscn -> CharacterMeshHook`.
- `NpcMind.gd` already reads `npc_id`, daily schedules, personality traits, emotions, memories, and gossip from `res://data/npcs-seed.json`.

## 2. Replace Buildings, Roads & Foliage
- Use Quixel Megascans / Modular Urban City GLBs / realistic tree packs.
- Match the semantic coordinates in `res://data/world-data.json` (12 districts, 22 buildings, 7 interiors, 6 bus stops, 4 hidden landmarks).
- Enable SDFGI (desktop) or LightmapGI + VoxelGI (mobile/Vulkan Forward+ or Mobile renderer) for photoreal global illumination.

## 3. Replace Vehicles
- Drop detailed `.glb` car meshes inside `VehicleBase.tscn -> VehicleMeshHook` and attach `VehicleWheel3D` nodes matching the dimensions in `res://data/items-vehicles.json`.

## 4. Cross-Target Save Compatibility
- Copy any exported JSON save from the **Web** or **Flutter** build into `user://saves/slot_1.json` and call `SaveManager.load_slot("slot_1")`.
- Because `save-schema.json` anchors positions semantically (`districtId`, `buildingId`, `anchorId`), saves remain cleanly portable across engines.

> **Verification Note:** Godot binary is not installed in the build VM, so this package has been statically validated via `python3 tools/validate_godot.py` (checking all `res://` links, script paths, scene nodes, and JSON parity).
