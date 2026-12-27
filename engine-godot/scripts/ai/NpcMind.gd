extends CharacterBody3D
class_name NpcMind
## Individual citizen mind: personality, emotions, memories, reactions, and daily schedule.

@export var npc_id: String = "maya"
var move_speed: float = 2.6

func _physics_process(delta: float) -> void:
	var rt: Dictionary = GameState.npcs.get(npc_id, {})
	var seed_data: Dictionary = GameState.get_npc_seed(npc_id)
	if rt.is_empty() or seed_data.is_empty():
		return
	var hour: int = int(GameState.clock["hour"])
	var block: Dictionary = seed_data["schedule"][0]
	for b in seed_data["schedule"]:
		if hour >= int(b["from"]) and hour < int(b["to"]):
			block = b
			break
	var tgt := Vector3(float(block["pos"]["x"]), global_position.y, float(block["pos"]["z"]))
	var diff := tgt - global_position
	diff.y = 0.0
	if diff.length() > 0.8:
		var dir := diff.normalized()
		velocity = dir * move_speed
		move_and_slide()
		look_at(global_position + dir, Vector3.UP)
		rt["pos"] = { "x": global_position.x, "z": global_position.z }

static func react_to_incident(target_id: String, inc_type: String, severity: float) -> Dictionary:
	var seed_data: Dictionary = GameState.get_npc_seed(target_id)
	var rt: Dictionary = GameState.npcs.get(target_id, {})
	if seed_data.is_empty() or rt.is_empty():
		return { "reaction": "neutral" }
	var p: Dictionary = seed_data["personality"]
	var rel: Dictionary = rt["playerRelation"]
	var inc_id := GameState.next_id("inc")
	var mem := {
		"id": GameState.next_id("mem"),
		"incidentId": inc_id,
		"type": inc_type,
		"actorId": "player",
		"targetId": target_id,
		"source": "direct",
		"sourceNpcId": null,
		"hopCount": 0,
		"credibility": 1.0,
		"salience": clamp(severity + float(p["vindictiveness"]) * 18.0, 15.0, 100.0),
		"severity": severity,
		"timestampMin": float(GameState.clock["totalMinutes"]),
		"day": int(GameState.clock["day"]),
		"locationId": str(rt["districtId"]),
		"summary": "Player %s %s" % [inc_type, seed_data["name"]],
		"resolved": inc_type in ["gift", "help", "good_deed"]
	}
	rt["memories"].append(mem)
	if inc_type in ["punch", "vehicle_hit"]:
		var drop := int(round(30.0 * (0.7 + float(p["vindictiveness"]) * 0.7)))
		rel["affinity"] = clamp(int(rel["affinity"]) - drop, -100, 100)
		rel["trust"] = clamp(int(rel["trust"]) - int(round(drop * 0.85)), 0, 100)
		rel["grudge"] = clamp(int(rel["grudge"]) + int(round(20.0 + float(p["vindictiveness"]) * 38.0)), 0, 100)
		if float(p["boldness"]) >= 0.72 and float(p["vindictiveness"]) >= 0.45:
			return { "reaction": "retaliate", "delta": -drop }
		if float(p["boldness"]) < 0.45:
			rel["fear"] = clamp(int(rel["fear"]) + int(round(38.0 + (1.0 - float(p["boldness"])) * 28.0)), 0, 100)
			return { "reaction": "flee", "delta": -drop }
		return { "reaction": "confront", "delta": -drop }
	if inc_type == "apology":
		var score := float(p["forgiveness"]) - float(p["vindictiveness"]) * 0.55
		if score >= 0.22:
			rel["grudge"] = max(0, int(rel["grudge"]) - 35)
			return { "reaction": "forgive", "delta": 18 }
		return { "reaction": "upset", "delta": -2 }
	return { "reaction": "neutral", "delta": 0 }
