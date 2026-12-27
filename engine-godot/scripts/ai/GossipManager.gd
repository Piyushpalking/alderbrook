extends Node
class_name GossipManager
## Propagates salient memories across NPC social ties with hop cap and credibility decay.

const MAX_HOPS := 3
const CREDIBILITY_DECAY := 0.75

static func share_memory(speaker_id: String, listener_id: String) -> bool:
	if speaker_id == listener_id:
		return false
	var speaker: Dictionary = GameState.npcs.get(speaker_id, {})
	var listener: Dictionary = GameState.npcs.get(listener_id, {})
	var s_seed: Dictionary = GameState.get_npc_seed(speaker_id)
	if speaker.is_empty() or listener.is_empty() or s_seed.is_empty():
		return false
	if float(s_seed["personality"]["sociability"]) < 0.28:
		return false
	var known := {}
	for m in listener["memories"]:
		known[m["incidentId"]] = true
	for m in speaker["memories"]:
		if int(m["hopCount"]) >= MAX_HOPS or known.has(m["incidentId"]):
			continue
		if m["targetId"] == listener_id or m["sourceNpcId"] == listener_id:
			continue
		var cred: float = float(m["credibility"]) * CREDIBILITY_DECAY
		var copy: Dictionary = m.duplicate(true)
		copy["id"] = GameState.next_id("mem")
		copy["source"] = "gossip"
		copy["sourceNpcId"] = speaker_id
		copy["hopCount"] = int(m["hopCount"]) + 1
		copy["credibility"] = cred
		listener["memories"].append(copy)
		GameState.gossip_log.append({
			"id": GameState.next_id("gos"),
			"incidentId": m["incidentId"],
			"fromNpcId": speaker_id,
			"toNpcId": listener_id,
			"credibility": cred,
			"timestampMin": float(GameState.clock["totalMinutes"])
		})
		return true
	return false
