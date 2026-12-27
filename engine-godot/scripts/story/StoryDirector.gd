extends Node
class_name StoryDirector
## Manages soft calendar deadlines for Alderbrook's 4 branching arcs and 5 endings.

static func check_deadlines() -> Array[String]:
	var triggered: Array[String] = []
	var now_min: float = float(GameState.clock["totalMinutes"])
	for arc in GameState.story_seed.get("arcs", []):
		var aid: String = arc["id"]
		var rt: Dictionary = GameState.story["arcs"].get(aid, {})
		if rt.is_empty() or bool(rt.get("resolved", false)):
			continue
		var dl: float = (int(arc["deadlineDay"]) - 1) * 1440.0 + int(arc["deadlineHour"]) * 60.0
		if now_min < dl:
			continue
		rt["resolved"] = true
		rt["resolvedAtMin"] = now_min
		match aid:
			"clinic_vote":
				rt["stage"] = "missed_compromise"
				rt["outcome"] = "missed_compromise"
			"boathouse_ledger":
				rt["stage"] = "missed_lost"
				rt["outcome"] = "missed_lost"
			"two_families":
				rt["stage"] = "missed_frozen"
				rt["outcome"] = "missed_frozen"
			"officers_dilemma":
				var hale: Dictionary = GameState.npcs.get("officer_hale", {})
				var trust: int = int(hale.get("playerRelation", {}).get("trust", 50))
				rt["stage"] = "trusted_ally" if trust >= 62 else "missed_neutral"
				rt["outcome"] = rt["stage"]
		triggered.append(aid)
	return triggered
