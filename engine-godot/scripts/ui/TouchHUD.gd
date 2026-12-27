extends CanvasLayer
class_name TouchHUD
## Mobile HUD displaying clock, district, cash, and quick save/dossier hooks.

@onready var clock_label: Label = $TopBar/ClockLabel
@onready var cash_label: Label = $TopBar/CashLabel

func _process(_delta: float) -> void:
	if clock_label:
		var c: Dictionary = GameState.clock
		clock_label.text = "Day %d · %02d:%02d (%s)" % [int(c["day"]), int(c["hour"]), int(c["minute"]), str(GameState.weather["targetKind"])]
	if cash_label:
		cash_label.text = "$%d · %s" % [int(GameState.player["cash"]), str(GameState.player["location"]["districtId"])]
