#!/usr/bin/env python3
"""Static validator for engine-godot/: verifies project.godot, all res:// references in .tscn, and data parity."""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GODOT = ROOT / "engine-godot"
RES_RE = re.compile(r'res://([^"\'\s]+)')


def main() -> int:
    errors: list[str] = []
    required_files = [
        GODOT / "project.godot",
        GODOT / "scenes" / "MainWorld.tscn",
        GODOT / "scripts" / "core" / "GameState.gd",
        GODOT / "scripts" / "persistence" / "SaveManager.gd",
        GODOT / "data" / "world-data.json",
        GODOT / "data" / "npcs-seed.json",
        GODOT / "data" / "story-seed.json",
    ]
    for f in required_files:
        if not f.exists():
            errors.append(f"Missing required file: {f.relative_to(ROOT)}")

    # Check every res:// reference across project.godot, .tscn, and .gd files
    scan_files = [GODOT / "project.godot", *GODOT.rglob("*.tscn"), *GODOT.rglob("*.gd")]
    ref_count = 0
    for f in scan_files:
        text = f.read_text(encoding="utf-8")
        for match in RES_RE.findall(text):
            if match.startswith("saves/") or match.endswith("/"):
                continue
            target = GODOT / match
            ref_count += 1
            if not target.exists():
                errors.append(f"{f.relative_to(ROOT)} references missing resource res://{match}")

    # Verify JSON parity with shared/
    for src in (ROOT / "shared").glob("*.json"):
        dst = GODOT / "data" / src.name
        if not dst.exists() or json.loads(src.read_text()) != json.loads(dst.read_text()):
            errors.append(f"Out-of-sync data file: engine-godot/data/{src.name}")

    if errors:
        print("GODOT VALIDATION FAILED:")
        for e in errors:
            print(f"  - {e}")
        return 1

    print(f"Godot static check OK: {len(scan_files)} files scanned, {ref_count} res:// links verified, all data JSON in sync.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
