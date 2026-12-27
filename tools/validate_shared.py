#!/usr/bin/env python3
"""Validate shared/*.json integrity and sync into web, mobile-flutter, and engine-godot."""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHARED = ROOT / "shared"
TARGETS = [
    ROOT / "web" / "public" / "data",
    ROOT / "mobile-flutter" / "assets" / "data",
    ROOT / "engine-godot" / "data",
]


def load_json(name: str) -> dict:
    path = SHARED / name
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def main() -> int:
    errors: list[str] = []

    world = load_json("world-data.json")
    npcs_doc = load_json("npcs-seed.json")
    story = load_json("story-seed.json")
    dialogue = load_json("dialogue-templates.json")
    items = load_json("items-vehicles.json")
    save_schema = load_json("save-schema.json")

    assert save_schema["$schema"].startswith("https://json-schema.org/")

    district_ids = {d["id"] for d in world["districts"]}
    building_ids = {b["id"] for b in world["buildings"]}
    interior_ids = {i["id"] for i in world["interiors"]}
    item_ids = {it["id"] for it in items["items"]}
    job_ids = {j["id"] for j in items["jobs"]}
    shop_ids = {s["id"] for s in items["shops"]}
    vehicle_ids = {v["id"] for v in items["vehicles"]}
    npc_ids = [n["id"] for n in npcs_doc["npcs"]]

    if len(npc_ids) != len(set(npc_ids)):
        errors.append("Duplicate NPC IDs found in npcs-seed.json")
    npc_set = set(npc_ids)

    # Check buildings -> districts & interiors
    for b in world["buildings"]:
        if b["districtId"] not in district_ids:
            errors.append(f"Building {b['id']} references unknown district {b['districtId']}")
        if b.get("enterable") and b.get("interiorId") not in interior_ids:
            errors.append(f"Enterable building {b['id']} missing valid interiorId")

    # Check interiors -> buildings, shops, jobs
    for inter in world["interiors"]:
        if inter["buildingId"] not in building_ids:
            errors.append(f"Interior {inter['id']} references unknown building {inter['buildingId']}")
        for st in inter.get("stations", []):
            if st.get("shopId") and st["shopId"] not in shop_ids:
                errors.append(f"Station {st['id']} references unknown shop {st['shopId']}")
            if st.get("jobId") and st["jobId"] not in job_ids:
                errors.append(f"Station {st['id']} references unknown job {st['jobId']}")

    # Check NPCs
    valid_voices = set(dialogue["greetings"].keys())
    for n in npcs_doc["npcs"]:
        if n["voice"] not in valid_voices:
            errors.append(f"NPC {n['id']} has unknown voice {n['voice']}")
        for pref in n.get("preferences", []):
            if pref not in item_ids:
                errors.append(f"NPC {n['id']} prefers unknown item {pref}")
        for other_id in n.get("ties", {}).keys():
            if other_id not in npc_set:
                errors.append(f"NPC {n['id']} has tie to unknown NPC {other_id}")
        covered = set()
        for block in n.get("schedule", []):
            if block["districtId"] not in district_ids:
                errors.append(f"NPC {n['id']} schedule uses unknown district {block['districtId']}")
            for h in range(block["from"], block["to"]):
                covered.add(h)
        if covered != set(range(24)):
            errors.append(f"NPC {n['id']} schedule does not cover all 24 hours (missing {sorted(set(range(24)) - covered)})")

    # Check story arcs
    for arc in story["arcs"]:
        for k in arc["keyNpcs"]:
            if k not in npc_set:
                errors.append(f"Story arc {arc['id']} references unknown NPC {k}")

    # Check parked vehicles
    for pv in world["parkedVehicles"]:
        if pv["archetypeId"] not in vehicle_ids:
            errors.append(f"Parked vehicle {pv['id']} references unknown archetype {pv['archetypeId']}")

    # Check shops & jobs
    for s in items["shops"]:
        for it_id in s["items"]:
            if it_id not in item_ids:
                errors.append(f"Shop {s['id']} sells unknown item {it_id}")
    for j in items["jobs"]:
        if j["npcOwnerId"] not in npc_set:
            errors.append(f"Job {j['id']} references unknown owner NPC {j['npcOwnerId']}")

    if errors:
        print("VALIDATION FAILED:")
        for e in errors:
            print(f"  - {e}")
        return 1

    print(
        f"Validated OK: {len(district_ids)} districts, {len(building_ids)} buildings, "
        f"{len(interior_ids)} interiors, {len(npc_set)} NPCs, {len(story['arcs'])} arcs, "
        f"{len(story['endings'])} endings, {len(item_ids)} items, {len(vehicle_ids)} vehicle archetypes."
    )

    # Sync shared/*.json to all 3 targets
    json_files = sorted(SHARED.glob("*.json"))
    for target in TARGETS:
        target.mkdir(parents=True, exist_ok=True)
        for src in json_files:
            shutil.copy2(src, target / src.name)
        print(f"Synced {len(json_files)} files -> {target.relative_to(ROOT)}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
