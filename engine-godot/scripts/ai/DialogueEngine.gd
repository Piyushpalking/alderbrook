extends Node
class_name DialogueEngine
## Builds contextual dialogue lines from personality voice, mood, relationship tier, and memories.

static func get_tier(rel: Dictionary) -> String:
	if int(rel["grudge"]) >= 55 or int(rel["affinity"]) <= -35:
		return "Hostile"
	if int(rel["fear"]) >= 45 or int(rel["grudge"]) >= 25 or int(rel["affinity"]) <= -10:
		return "Wary"
	if int(rel["affinity"]) >= 70 and int(rel["trust"]) >= 65:
		return "Close Friend"
	if int(rel["affinity"]) >= 38 and int(rel["trust"]) >= 50:
		return "Trusted"
	return "Acquaintance" if int(rel["affinity"]) >= 12 else "Stranger"

static func build_greeting(npc_id: String) -> String:
	var seed_data: Dictionary = GameState.get_npc_seed(npc_id)
	var rt: Dictionary = GameState.npcs.get(npc_id, {})
	if seed_data.is_empty() or rt.is_empty():
		return "Hello."
	var tier := get_tier(rt["playerRelation"])
	var voice: String = seed_data.get("voice", "warm")
	var greetings: Dictionary = GameState.dialogue_templates.get("greetings", {})
	var pool: Array = greetings.get(voice, {}).get(tier, ["Hello."])
	return str(pool[0]) if pool.size() > 0 else "Hello."
