extends Node
## Cross-target SaveManager reading/writing Alderbrook save-schema.json v1.0.0.

const SAVE_DIR := "user://saves/"

func _ready() -> void:
	DirAccess.make_dir_recursive_absolute(SAVE_DIR)

func serialize_snapshot(slot_id: String = "autosave") -> Dictionary:
	return {
		"schemaVersion": "1.0.0",
		"savedAtIso": Time.get_datetime_string_from_system(true),
		"slotId": slot_id,
		"seed": GameState.seed_value,
		"clock": GameState.clock.duplicate(true),
		"weather": GameState.weather.duplicate(true),
		"player": GameState.player.duplicate(true),
		"npcs": GameState.npcs.duplicate(true),
		"incidents": GameState.incidents.duplicate(true),
		"gossipLog": GameState.gossip_log.duplicate(true),
		"story": GameState.story.duplicate(true),
		"discoveries": GameState.discoveries.duplicate(true),
		"vehicles": GameState.vehicles.duplicate(true),
		"settings": GameState.settings.duplicate(true)
	}

func save_slot(slot_id: String = "autosave") -> bool:
	var path := SAVE_DIR + slot_id + ".json"
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(JSON.stringify(serialize_snapshot(slot_id), "\t"))
	return true

func load_slot(slot_id: String = "autosave") -> bool:
	var path := SAVE_DIR + slot_id + ".json"
	if not FileAccess.file_exists(path):
		return false
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		return false
	var parsed = JSON.parse_string(f.get_as_text())
	if not (parsed is Dictionary) or parsed.get("schemaVersion") != "1.0.0":
		return false
	GameState.clock = parsed["clock"]
	GameState.weather = parsed["weather"]
	GameState.player = parsed["player"]
	GameState.npcs = parsed["npcs"]
	GameState.incidents = parsed["incidents"]
	GameState.gossipLog = parsed["gossipLog"]
	GameState.story = parsed["story"]
	GameState.discoveries = parsed["discoveries"]
	GameState.vehicles = parsed["vehicles"]
	GameState.settings = parsed["settings"]
	return true
