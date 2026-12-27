extends VehicleBody3D
class_name VehicleController
## Physics-based VehicleBody3D hook for Sedan, Pickup, Compact, and City Bus archetypes.

@export var vehicle_id: String = "veh_player_sedan"
@export var max_engine_force: float = 180.0
@export var max_steer_angle: float = 0.45
var player_driving: bool = false

func _physics_process(_delta: float) -> void:
	if not player_driving:
		engine_force = 0.0
		brake = 1.0
		return
	var steer_input := Input.get_axis("ui_right", "ui_left")
	var throttle := Input.get_axis("ui_down", "ui_up")
	steering = steer_input * max_steer_angle
	engine_force = throttle * max_engine_force
	brake = 2.0 if abs(throttle) < 0.05 else 0.0
