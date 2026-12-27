extends Node
class_name WeatherSystem
## Drives ProceduralSkyMaterial, sun/moon orbit, fog density, and rain GPUParticles3D.

@export var sun_light: DirectionalLight3D
@export var world_env: WorldEnvironment
@export var rain_particles: GPUParticles3D

func _process(delta: float) -> void:
	var hour_float: float = float(GameState.clock["hour"]) + float(GameState.clock["minute"]) / 60.0
	var sun_angle: float = ((hour_float - 6.0) / 12.0) * PI
	var elev: float = sin(sun_angle)
	var cos_a: float = cos(sun_angle)
	if sun_light:
		sun_light.rotation = Vector3(-clamp(elev, -0.35, 1.35) * 1.1, atan2(cos_a, 0.36), 0.0)
		var w_kind: String = str(GameState.weather["targetKind"])
		var cloud_dim: float = 0.45 if w_kind == "storm" else 0.65 if w_kind == "rain" else 1.0
		sun_light.light_energy = clamp((elev + 0.1) * 1.8, 0.05, 1.9) * cloud_dim
	if rain_particles:
		var raining: bool = GameState.weather["targetKind"] in ["rain", "storm"]
		rain_particles.emitting = raining
	GameState.advance_time(delta)
