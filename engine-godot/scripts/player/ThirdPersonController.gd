extends CharacterBody3D
class_name ThirdPersonController
## Mobile-ready third-person character controller wired to GameState.player.

@export var walk_speed: float = 5.4
@export var run_speed: float = 9.6
@export var jump_velocity: float = 6.2
var gravity: float = 16.0
var touch_move: Vector2 = Vector2.ZERO
var sprinting: bool = false

func _physics_process(delta: float) -> void:
	if not is_on_floor():
		velocity.y -= gravity * delta
	elif Input.is_action_just_pressed("ui_accept"):
		velocity.y = jump_velocity

	var input_dir := touch_move
	if input_dir.length() < 0.05:
		input_dir = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	var speed := run_speed if sprinting else walk_speed
	var direction := (transform.basis * Vector3(input_dir.x, 0, input_dir.y)).normalized()
	if direction:
		velocity.x = direction.x * speed
		velocity.z = direction.z * speed
	else:
		velocity.x = move_toward(velocity.x, 0, speed)
		velocity.z = move_toward(velocity.z, 0, speed)
	move_and_slide()
	GameState.player["location"]["localPos"] = { "x": global_position.x, "y": global_position.y, "z": global_position.z }
