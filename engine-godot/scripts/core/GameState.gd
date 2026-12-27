extends Node
## Autoload singleton mirroring Alderbrook's canonical JSON world & simulation schema.

signal toast_emitted(kind: String, title: String, detail: String)
signal incident_recorded(incident: Dictionary)
signal weather_changed(kind: String, intensity: float)

var world_data: Dictionary = {}
var npcs_seed: Dictionary = {}
var story_seed: Dictionary = {}
var dialogue_templates: Dictionary = {}
var items_vehicles: Dictionary = {}

var seed_value: int = 20261227
var clock: Dictionary = { "day": 1, "hour": 8, "minute": 15.0, "totalMinutes": 495.0 }
var weather: Dictionary = { "kind": "clear", "intensity": 0.0, "targetKind": "clear", "transition": 1.0, "nextChangeAt": 705.0 }
var player: Dictionary = {}
var npcs: Dictionary = {}
var incidents: Array = []
var gossip_log: Array = []
var story: Dictionary = { "flags": {}, "arcs": {}, "ended": false, "endingId": null }
var discoveries: Dictionary = { "locations": [], "metNpcIds": [], "knownSecrets": [], "knownRumors": [] }
var vehicles: Array = []
var settings: Dictionary = {
	"graphics": "medium",
	"masterVolume": 0.75,
	"musicVolume": 0.35,
	"sfxVolume": 0.8,
	"controlScale": 1.0,
	"controlOpacity": 0.82,
	"leftHanded": false,
	"inspectorEnabled": false,
	"firstPerson": false,
	"timeScale": 1.0
}

var _next_id: int = 1
var _last_gossip_min: float = 495.0

func _ready() -> void:
	world_data = _load_json("res://data/world-data.json")
	npcs_seed = _load_json("res://data/npcs-seed.json")
	story_seed = _load_json("res://data/story-seed.json")
	dialogue_templates = _load_json("res://data/dialogue-templates.json")
	items_vehicles = _load_json("res://data/items-vehicles.json")
	reset_world()

func _load_json(path: String) -> Dictionary:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_error("Missing data file: " + path)
		return {}
	var parsed = JSON.parse_string(f.get_as_text())
	return parsed if parsed is Dictionary else {}

func next_id(prefix: String) -> String:
	var id := "%s_%d" % [prefix, _next_id]
	_next_id += 1
	return id

func reset_world() -> void:
	clock = { "day": 1, "hour": 8, "minute": 15.0, "totalMinutes": 495.0 }
	weather = { "kind": "clear", "intensity": 0.0, "targetKind": "clear", "transition": 1.0, "nextChangeAt": 705.0 }
	var spawn: Dictionary = world_data.get("spawnAnchor", {})
	var sp: Dictionary = spawn.get("pos", { "x": -96, "y": 0, "z": 112 })
	player = {
		"name": "Alex",
		"location": {
			"districtId": spawn.get("districtId", "residential"),
			"buildingId": null,
			"anchorId": spawn.get("anchorId", "player_porch"),
			"localPos": sp.duplicate(),
			"rotY": PI
		},
		"inVehicleId": null,
		"vitals": { "health": 100.0, "stamina": 100.0, "hunger": 88.0, "thirst": 86.0, "energy": 92.0 },
		"cash": 120,
		"finesOwed": 0,
		"inventory": { "apple_bundle": 2, "spring_water": 2, "fresh_coffee": 1 },
		"skills": { "athletics": 1, "charisma": 1, "driving": 1, "workcraft": 1 },
		"appearance": { "skin": "#dfa97f", "hair": "#2a1f1a", "hairStyle": "short", "jacket": "#2c4c7c", "shirt": "#f4efe6", "pants": "#2f3640" },
		"homeUpgrades": [],
		"activeJob": null
	}
	npcs.clear()
	for n in npcs_seed.get("npcs", []):
		var block: Dictionary = n["schedule"][0]
		for b in n["schedule"]:
			if 8 >= int(b["from"]) and 8 < int(b["to"]):
				block = b
				break
		npcs[n["id"]] = {
			"id": n["id"],
			"pos": block["pos"].duplicate(),
			"targetPos": block["pos"].duplicate(),
			"rotY": 0.0,
			"districtId": block["districtId"],
			"indoor": bool(block["indoor"]),
			"activity": block["activity"],
			"actionState": "sleep" if bool(block["indoor"]) else "idle",
			"emotions": { "anger": 4.0, "fear": 4.0, "trust": 60.0, "joy": 60.0, "sadness": 6.0, "stress": 10.0 },
			"playerRelation": { "affinity": 0, "trust": 48, "respect": 42, "fear": 0, "grudge": 0, "interactionCount": 0, "lastInteractionMin": 0 },
			"ties": n.get("ties", {}).duplicate(true),
			"memories": [],
			"cash": int(n.get("cash", 200)),
			"lastGossipSentAt": {}
		}
	var arcs: Dictionary = {}
	for a in story_seed.get("arcs", []):
		arcs[a["id"]] = { "id": a["id"], "stage": "open", "resolved": false, "resolvedAtMin": null, "outcome": null }
	story = { "flags": {}, "arcs": arcs, "ended": false, "endingId": null }
	incidents.clear()
	gossip_log.clear()
	discoveries = { "locations": [], "metNpcIds": [], "knownSecrets": [], "knownRumors": [] }
	vehicles.clear()
	for pv in world_data.get("parkedVehicles", []):
		vehicles.append({
			"id": pv["id"],
			"archetypeId": pv["archetypeId"],
			"owned": bool(pv["owned"]),
			"pos": { "x": pv["x"], "z": pv["z"] },
			"rotY": float(pv["rotY"]),
			"color": pv["color"],
			"damage": 0.0,
			"tuned": false
		})

func advance_time(delta_real_sec: float) -> void:
	var dm: float = delta_real_sec * float(settings["timeScale"])
	clock["totalMinutes"] = float(clock["totalMinutes"]) + dm
	var whole := int(floor(float(clock["totalMinutes"])))
	clock["day"] = int(whole / 1440) + 1
	var md := whole % 1440
	clock["hour"] = int(md / 60)
	clock["minute"] = float(md % 60)
	if float(clock["totalMinutes"]) - _last_gossip_min >= 5.0:
		_last_gossip_min = float(clock["totalMinutes"])
		StoryDirector.check_deadlines()

func get_npc_seed(npc_id: String) -> Dictionary:
	for n in npcs_seed.get("npcs", []):
		if n["id"] == npc_id:
			return n
	return {}
