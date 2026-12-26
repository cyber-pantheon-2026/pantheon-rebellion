extends Control

signal combat_exited()

var stage_id: String = "plaza"

# Direct Root-Viewport 3D Scene (HiDPI + 4x MSAA 3D + Procedural Genshin Sky)
var _world: Node3D = null
var _cam_pivot: Node3D = null
var _spring_arm: SpringArm3D = null
var _cam: Camera3D = null
var _player_body: CharacterBody3D = null
var _player_visual: Node3D = null
var _hero_models: Dictionary = {}
var _ds_anim: AnimationPlayer = null
var _slash_arc_a: MeshInstance3D = null
var _slash_mat_a: ShaderMaterial = null
var _slash_arc_b: MeshInstance3D = null
var _slash_mat_b: ShaderMaterial = null
var _dash_ring: MeshInstance3D = null
var _spark_burst: CPUParticles3D = null
var _hud_layer: CanvasLayer = null
var _dmg_layer: Control = null
var _enemy_bar_layer: Control = null

# Genshin Camera-Relative Third-Person Controls
const MAX_RUN_SPEED: float = 8.4
const RUN_ACCEL: float = 34.0
const RUN_DECEL: float = 38.0
const GRAVITY: float = 24.0
const JUMP_SPEED: float = 9.4

var _cam_yaw: float = 0.0        # radians, 0 looks down -Z
var _cam_pitch: float = -0.34    # radians, tilted down nicely
var _cam_dist: float = 4.6
var _rmb_down: bool = false
var _rmb_drag_dist: float = 0.0
var _mmb_down: bool = false
var _vel_xz: Vector3 = Vector3.ZERO
var _player_yaw: float = 0.0
var _arena_limit: float = 18.0
var _using_freedom_plaza: bool = false

# Responsive Action State Machine + Combo Buffer + Dash Cancel
enum ActionState { LOCOMOTION, ATTACK_1, ATTACK_2, HEAVY, AIR_SLASH, DASH }
var _state: int = ActionState.LOCOMOTION
var _state_timer: float = 0.0
var _cancel_at: float = 0.0
var _move_cancel_at: float = 0.0
var _state_dur: float = 0.0
var _hit_pending: bool = false
var _hit_at: float = 0.0
var _pending_attack: Dictionary = {}
var _buffered_action: String = ""
var _buffer_timer: float = 0.0
var _dash_dir: Vector3 = Vector3(0, 0, -1)
var _lunge_vel: Vector3 = Vector3.ZERO

var active_char_id: String = "deepseek"
var tag_primary: String = "deepseek"
var tag_secondary: String = ""
var player_hp: int = 160
var player_max_hp: int = 160
var dt_gauge: float = 40.0
var combo_step: int = 0
var dash_cd: float = 0.0
var dash_invuln: float = 0.0
var hurt_invuln: float = 0.0
var slash_vfx_timer: float = 0.0
var slash_vfx_dur: float = 0.24
var shake_timer: float = 0.0
var hitstop_timer: float = 0.0

const HERO_COLORS: Dictionary = {
	"deepseek": Color(0.18, 0.90, 1.0),
	"gemini": Color(0.76, 0.44, 1.0),
	"chatgpt": Color(0.95, 0.96, 1.0),
	"claude": Color(0.96, 0.52, 0.22),
	"grok": Color(0.96, 0.22, 0.50),
	"muse": Color(0.98, 0.82, 0.32)
}

const STYLE_TIERS: Array[String] = ["D", "C", "B", "A", "S", "SS", "SSS"]
const STYLE_TITLES: Dictionary = {
	"D": "DISMAL",
	"C": "CRAZY!",
	"B": "BADASS!",
	"A": "APOCALYPTIC!",
	"S": "SAVAGE!!",
	"SS": "SICK SKILLS!!",
	"SSS": "SMOKIN' SEXY STYLE!!!"
}
const STYLE_COLORS: Dictionary = {
	"D": Color(0.72, 0.78, 0.88),
	"C": Color(0.22, 0.86, 1.0),
	"B": Color(0.28, 0.94, 0.60),
	"A": Color(0.98, 0.78, 0.24),
	"S": Color(1.0, 0.46, 0.16),
	"SS": Color(0.98, 0.20, 0.40),
	"SSS": Color(1.0, 0.16, 0.74)
}

var style_points: float = 0.0
var style_rank_idx: int = 0
var peak_rank_idx: int = 0
var combo_hits: int = 0
var max_combo_hits: int = 0
var last_move_kind: String = ""
var orbs_earned: int = 0
var stage_over: bool = false
var _last_anim_played: String = ""
var _sync_accum: float = 0.0

var enemies: Array = []
var dmg_popups: Array = [] # [{lbl, world_pos, vel_y, life, max_life}]

# HUD Refs (upgrades automatically when Game Artist hud_*.png assets land)
var _vital_bar: GothicDraw.VitalBar = null
var _style_emblem: GothicDraw.StyleEmblem = null
var _tag_card: GothicDraw.TagWeaponCard = null
var _stage_lbl: Label = null
var _boss_bar_wrap: Control = null
var _boss_name_lbl: Label = null
var _boss_fill: ColorRect = null
var _boss_ghost: ColorRect = null
var _boss_ghost_ratio: float = 1.0
var _tag_btn: Button = null
var _mute_btn: Button = null
var _result_panel: PanelContainer = null
var _result_rank_lbl: Label = null
var _result_lbl: Label = null

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var s: Dictionary = SaveManager.get_slot()
	tag_primary = str(s["tag_primary"])
	tag_secondary = str(s["tag_secondary"])
	active_char_id = tag_primary

	_build_3d_world()
	_build_hud()
	_spawn_stage_enemies()
	_refresh_active_hero_model()
	_play_ds_anim("Idle", 0.0, 1.0, true)
	_sync_debug()

func _exit_tree() -> void:
	if _world and is_instance_valid(_world):
		_world.queue_free()
	if _hud_layer and is_instance_valid(_hud_layer):
		_hud_layer.queue_free()

func _make_bright_plaza_tile_texture() -> ImageTexture:
	var sz: int = 512
	var img: Image = Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	var stone_a: Color = Color(0.84, 0.80, 0.72)
	var stone_b: Color = Color(0.79, 0.75, 0.67)
	var grout: Color = Color(0.58, 0.54, 0.48)
	var trim: Color = Color(0.90, 0.87, 0.80)
	for y in range(sz):
		for x in range(sz):
			var tx: int = x % 128
			var ty: int = y % 128
			var checker: bool = (((x / 128) + (y / 128)) % 2) == 0
			var c: Color = stone_a if checker else stone_b
			var n: float = sin(float(x) * 0.09 + float(y) * 0.04) * 0.014 + cos(float(x) * 0.05 - float(y) * 0.11) * 0.012
			c = Color(clampf(c.r + n, 0.0, 1.0), clampf(c.g + n, 0.0, 1.0), clampf(c.b + n, 0.0, 1.0), 1.0)
			if tx < 3 or ty < 3:
				c = grout
			elif tx == 4 or ty == 4:
				c = trim
			img.set_pixel(x, y, c)
	return ImageTexture.create_from_image(img)

func _build_3d_world() -> void:
	_world = Node3D.new()
	add_child(_world)

	var meta: Dictionary = SaveManager.get_stage_meta(stage_id)
	var accent: Color = meta["accent"] as Color
	var is_plaza: bool = (stage_id == "plaza")

	# === GENSHIN IMPACT MONDSTADT CLEAR SUNLIT SKY & ENVIRONMENT ===
	var env_node: WorldEnvironment = WorldEnvironment.new()
	var env: Environment = Environment.new()
	if is_plaza:
		var sky_mat: ProceduralSkyMaterial = ProceduralSkyMaterial.new()
		sky_mat.sky_top_color = Color(0.20, 0.54, 0.92)
		sky_mat.sky_horizon_color = Color(0.76, 0.89, 0.98)
		sky_mat.ground_bottom_color = Color(0.55, 0.64, 0.52)
		sky_mat.ground_horizon_color = Color(0.80, 0.90, 0.96)
		sky_mat.sun_angle_max = 32.0
		sky_mat.sun_curve = 0.08
		var sky: Sky = Sky.new()
		sky.sky_material = sky_mat
		env.background_mode = Environment.BG_SKY
		env.sky = sky
		env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		env.ambient_light_color = Color(0.56, 0.64, 0.80)
		env.ambient_light_energy = 0.24
		env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
		env.tonemap_exposure = 0.72
		env.fog_enabled = false
		env.glow_enabled = false
	else:
		# Brightened stylistic daylight/twilight arenas for HQ boss chapters
		var sky_mat2: ProceduralSkyMaterial = ProceduralSkyMaterial.new()
		sky_mat2.sky_top_color = accent.darkened(0.58)
		sky_mat2.sky_horizon_color = accent.lerp(Color(0.88, 0.82, 0.95), 0.45)
		sky_mat2.ground_horizon_color = accent.darkened(0.65)
		var sky2: Sky = Sky.new()
		sky2.sky_material = sky_mat2
		env.background_mode = Environment.BG_SKY
		env.sky = sky2
		env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
		env.ambient_light_energy = 0.78
		env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
		env.glow_enabled = true
		env.glow_intensity = 0.36
		env.glow_bloom = 0.12
		env.glow_hdr_threshold = 1.10
	env_node.environment = env
	_world.add_child(env_node)

	# Warm Crisp Mondstadt Key Sunlight + Soft Cool Sky Rim
	var sun: DirectionalLight3D = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-42, 34, 0)
	sun.light_color = Color(1.0, 0.90, 0.76) if is_plaza else accent.lerp(Color.WHITE, 0.55)
	sun.light_energy = 0.78 if is_plaza else 1.05
	sun.shadow_enabled = true
	sun.shadow_opacity = 0.46
	_world.add_child(sun)

	var sky_fill: DirectionalLight3D = DirectionalLight3D.new()
	sky_fill.rotation_degrees = Vector3(-22, -142, 0)
	sky_fill.light_color = Color(0.58, 0.78, 0.98)
	sky_fill.light_energy = 0.14
	_world.add_child(sky_fill)

	# Load Blender 5.3 Freedom Plaza GLB if available for CH.1!
	var plaza_path: String = "res://assets/models/freedom_plaza.glb"
	if is_plaza and ResourceLoader.exists(plaza_path):
		var plaza_scene: PackedScene = load(plaza_path)
		if plaza_scene:
			var plaza: Node3D = plaza_scene.instantiate() as Node3D
			_world.add_child(plaza)
			_setup_freedom_plaza_materials_and_collision(plaza)
			_using_freedom_plaza = true
			_arena_limit = 22.0
			print("[PantheonRebellion] Loaded Blender 5.3 freedom_plaza.glb!")
	if not _using_freedom_plaza:
		_build_fallback_plaza(accent, is_plaza)

	# Subtle floating sunlit pollen / petal motes in Mondstadt breeze
	var motes: CPUParticles3D = CPUParticles3D.new()
	motes.position = Vector3(0, 2.2, 0)
	motes.amount = 34
	motes.lifetime = 5.0
	motes.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	motes.emission_box_extents = Vector3(14.0, 2.5, 14.0)
	motes.direction = Vector3(0.4, 0.25, 0.2)
	motes.spread = 35.0
	motes.gravity = Vector3(0, -0.05, 0)
	motes.initial_velocity_min = 0.35
	motes.initial_velocity_max = 0.95
	var m_mesh: BoxMesh = BoxMesh.new()
	m_mesh.size = Vector3(0.06, 0.06, 0.06)
	var m_mat: StandardMaterial3D = StandardMaterial3D.new()
	m_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m_mat.albedo_color = Color(1.0, 0.98, 0.84, 0.85) if is_plaza else accent.lerp(Color.WHITE, 0.45)
	m_mesh.material = m_mat
	motes.mesh = m_mesh
	_world.add_child(motes)

	# === TRUE CharacterBody3D PLAYER (ground collision + smooth camera-relative move_and_slide) ===
	_player_body = CharacterBody3D.new()
	_player_body.position = Vector3(0, 0.05, 10.5 if _using_freedom_plaza else 5.8)
	_player_body.collision_layer = 2
	_player_body.collision_mask = 1
	var col_shape: CollisionShape3D = CollisionShape3D.new()
	var cap: CapsuleShape3D = CapsuleShape3D.new()
	cap.radius = 0.32
	cap.height = 1.50
	col_shape.shape = cap
	col_shape.position = Vector3(0, 0.78, 0)
	_player_body.add_child(col_shape)
	_world.add_child(_player_body)

	_player_visual = Node3D.new()
	_player_body.add_child(_player_visual)

	var ds_scene: PackedScene = load("res://assets/models/deepseek.glb")
	if ds_scene:
		var ds_node: Node3D = ds_scene.instantiate() as Node3D
		# deepseek.glb has DeepSeek_Root rotated -180° (faces +Z). Wrapper +180° faces -Z!
		ds_node.rotation_degrees.y = 180.0
		_apply_genshin_cel_and_outline(ds_node)
		_player_visual.add_child(ds_node)
		_hero_models["deepseek"] = ds_node
		_ds_anim = _find_anim_player(ds_node)
		_configure_animations(_ds_anim)
	else:
		_hero_models["deepseek"] = _make_stylized_hero(Color(0.18, 0.90, 1.0), "blade")
		_player_visual.add_child(_hero_models["deepseek"])

	for pair in [
		["gemini", Color(0.75, 0.42, 1.0), "wand"],
		["chatgpt", Color(0.95, 0.96, 1.0), "lance"],
		["claude", Color(0.96, 0.52, 0.22), "book"],
		["grok", Color(0.95, 0.20, 0.48), "guns"],
		["muse", Color(0.98, 0.82, 0.32), "harp"]
	]:
		var hm: Node3D = _make_stylized_hero(pair[1] as Color, str(pair[2]))
		hm.visible = false
		_player_visual.add_child(hm)
		_hero_models[str(pair[0])] = hm

	# Dynamic Electric Cyan/White/Crimson Slash Ribbon VFX
	var s_res_a: Dictionary = _make_slash_ribbon(Color(0.14, 0.88, 1.0), Color(0.96, 1.0, 1.0), 1.42, 1.88)
	_slash_arc_a = s_res_a["mesh"] as MeshInstance3D
	_slash_mat_a = s_res_a["mat"] as ShaderMaterial
	_slash_arc_a.position = Vector3(0, 1.02, -0.42)
	_slash_arc_a.rotation_degrees = Vector3(14, 0, -24)
	_slash_arc_a.visible = false
	_player_visual.add_child(_slash_arc_a)

	var s_res_b: Dictionary = _make_slash_ribbon(Color(1.0, 0.22, 0.44), Color(1.0, 0.95, 0.80), 1.24, 1.72)
	_slash_arc_b = s_res_b["mesh"] as MeshInstance3D
	_slash_mat_b = s_res_b["mat"] as ShaderMaterial
	_slash_arc_b.position = Vector3(0, 0.98, -0.36)
	_slash_arc_b.rotation_degrees = Vector3(-16, 40, 26)
	_slash_arc_b.visible = false
	_player_visual.add_child(_slash_arc_b)

	# Glowing Shadow Dash Wind Ring
	_dash_ring = MeshInstance3D.new()
	var dt: TorusMesh = TorusMesh.new()
	dt.inner_radius = 0.62
	dt.outer_radius = 0.84
	_dash_ring.mesh = dt
	_dash_ring.position = Vector3(0, 0.16, 0)
	_dash_ring.scale = Vector3(1.0, 0.22, 1.0)
	var dmat: StandardMaterial3D = StandardMaterial3D.new()
	dmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	dmat.albedo_color = Color(0.28, 0.94, 1.0)
	_dash_ring.material_override = dmat
	_dash_ring.visible = false
	_player_visual.add_child(_dash_ring)

	# One-Shot Spark Burst Particle Emitter for Impact Hits!
	_spark_burst = CPUParticles3D.new()
	_spark_burst.one_shot = true
	_spark_burst.explosiveness = 0.95
	_spark_burst.amount = 18
	_spark_burst.lifetime = 0.36
	_spark_burst.spread = 180.0
	_spark_burst.initial_velocity_min = 3.8
	_spark_burst.initial_velocity_max = 8.4
	_spark_burst.gravity = Vector3(0, -10.0, 0)
	var sp_m: BoxMesh = BoxMesh.new()
	sp_m.size = Vector3(0.05, 0.05, 0.18)
	var sp_mat: StandardMaterial3D = StandardMaterial3D.new()
	sp_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sp_mat.albedo_color = Color(1.0, 0.92, 0.50)
	sp_m.material = sp_mat
	_spark_burst.mesh = sp_m
	_world.add_child(_spark_burst)

	# === GENSHIN SPRING-ARM THIRD-PERSON CAMERA ===
	_cam_pivot = Node3D.new()
	_cam_pivot.position = _player_body.position + Vector3(0, 1.32, 0)
	_world.add_child(_cam_pivot)

	_spring_arm = SpringArm3D.new()
	_spring_arm.spring_length = _cam_dist
	_spring_arm.margin = 0.25
	_spring_arm.collision_mask = 1
	_cam_pivot.add_child(_spring_arm)

	_cam = Camera3D.new()
	_cam.fov = 50.0
	_cam.near = 0.15
	_cam.far = 160.0
	_spring_arm.add_child(_cam)
	_cam_pivot.rotation = Vector3(_cam_pitch, _cam_yaw, 0.0)

func _build_fallback_plaza(accent: Color, is_plaza: bool) -> void:
	# Bright sunlit cobblestone Mondstadt-inspired plaza with animated central fountain!
	var ground_body: StaticBody3D = StaticBody3D.new()
	ground_body.collision_layer = 1
	ground_body.collision_mask = 0
	var g_col: CollisionShape3D = CollisionShape3D.new()
	var g_box: BoxShape3D = BoxShape3D.new()
	g_box.size = Vector3(44, 0.5, 44)
	g_col.shape = g_box
	g_col.position = Vector3(0, -0.25, 0)
	ground_body.add_child(g_col)
	_world.add_child(ground_body)

	var floor_m: MeshInstance3D = MeshInstance3D.new()
	var pm: PlaneMesh = PlaneMesh.new()
	pm.size = Vector2(44, 44)
	floor_m.mesh = pm
	var fmat: StandardMaterial3D = StandardMaterial3D.new()
	fmat.albedo_texture = _make_bright_plaza_tile_texture()
	fmat.albedo_color = Color.WHITE if is_plaza else accent.lerp(Color(0.55, 0.55, 0.65), 0.72)
	fmat.uv1_scale = Vector3(8, 8, 1)
	fmat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	fmat.roughness = 0.78
	floor_m.material_override = fmat
	_world.add_child(floor_m)

	# Stylized Central Fountain with Animated Water Shader!
	var rim_m: MeshInstance3D = MeshInstance3D.new()
	var rt: TorusMesh = TorusMesh.new()
	rt.inner_radius = 2.6
	rt.outer_radius = 3.1
	rim_m.mesh = rt
	rim_m.position = Vector3(0, 0.35, -3.5)
	rim_m.scale = Vector3(1, 1.4, 1)
	var stone_mat: StandardMaterial3D = StandardMaterial3D.new()
	stone_mat.albedo_color = Color(0.86, 0.83, 0.76)
	stone_mat.roughness = 0.72
	rim_m.material_override = stone_mat
	_world.add_child(rim_m)

	var water_m: MeshInstance3D = MeshInstance3D.new()
	var wc: CylinderMesh = CylinderMesh.new()
	wc.top_radius = 2.68
	wc.bottom_radius = 2.68
	wc.height = 0.1
	water_m.mesh = wc
	water_m.position = Vector3(0, 0.44, -3.5)
	var ws: Shader = load("res://shaders/fountain_water.gdshader")
	if ws:
		var wm: ShaderMaterial = ShaderMaterial.new()
		wm.shader = ws
		water_m.material_override = wm
	_world.add_child(water_m)

	# Fountain collision cylinder so player walks cleanly around water!
	var f_body: StaticBody3D = StaticBody3D.new()
	f_body.collision_layer = 1
	var fc_s: CollisionShape3D = CollisionShape3D.new()
	var fc_sh: CylinderShape3D = CylinderShape3D.new()
	fc_sh.radius = 2.95
	fc_sh.height = 1.2
	fc_s.shape = fc_sh
	fc_s.position = Vector3(0, 0.6, -3.5)
	f_body.add_child(fc_s)
	_world.add_child(f_body)

	# Surrounding sunlit European-inspired plaster arch pillars
	var plaster_mat: StandardMaterial3D = StandardMaterial3D.new()
	plaster_mat.albedo_color = Color(0.92, 0.89, 0.82) if is_plaza else Color(0.32, 0.28, 0.38)
	plaster_mat.roughness = 0.75
	var roof_mat: StandardMaterial3D = StandardMaterial3D.new()
	roof_mat.albedo_color = Color(0.70, 0.26, 0.22) if is_plaza else accent.darkened(0.25)
	for px in [-14.0, 14.0]:
		for pz in [-12.0, -4.0, 4.0, 12.0]:
			var p: MeshInstance3D = MeshInstance3D.new()
			var bm: BoxMesh = BoxMesh.new()
			bm.size = Vector3(3.6, 5.2, 4.2)
			p.mesh = bm
			p.position = Vector3(px, 2.6, pz)
			p.material_override = plaster_mat
			_world.add_child(p)
			var roof: MeshInstance3D = MeshInstance3D.new()
			var rm: PrismMesh = PrismMesh.new()
			rm.size = Vector3(4.0, 1.8, 4.6)
			roof.mesh = rm
			roof.position = Vector3(px, 6.1, pz)
			roof.material_override = roof_mat
			_world.add_child(roof)

func _setup_freedom_plaza_materials_and_collision(root_node: Node) -> void:
	var ws: Shader = load("res://shaders/fountain_water.gdshader")
	var water_mat: ShaderMaterial = null
	if ws:
		water_mat = ShaderMaterial.new()
		water_mat.shader = ws
	var stack: Array[Node] = [root_node]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D:
			var mi: MeshInstance3D = cur
			var nm: String = mi.name.to_lower()
			if nm.find("water") >= 0:
				if water_mat:
					mi.material_override = water_mat
				mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			else:
				if mi.mesh:
					for si in range(mi.mesh.get_surface_count()):
						var bm: Material = mi.get_active_material(si)
						if bm is BaseMaterial3D:
							(bm as BaseMaterial3D).texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
				# Auto static collision for walkable ground, fountain basin & buildings
				var skip: bool = (nm.find("sky") >= 0 or nm.find("cloud") >= 0 or nm.find("tree") >= 0 or nm.find("bunting") >= 0 or nm.find("screen") >= 0 or nm.find("light") >= 0)
				if not skip and mi.mesh:
					mi.create_trimesh_collision()
		for ch in cur.get_children():
			stack.append(ch)

func _apply_genshin_cel_and_outline(node: Node) -> void:
	var cel_shader: Shader = load("res://shaders/genshin_cel_toon.gdshader")
	var outline_shader: Shader = load("res://shaders/genshin_outline.gdshader")
	var outline_mat: ShaderMaterial = null
	if outline_shader:
		outline_mat = ShaderMaterial.new()
		outline_mat.shader = outline_shader
		outline_mat.set_shader_parameter("outline_color", Color(0.11, 0.14, 0.24))
		outline_mat.set_shader_parameter("outline_width", 0.0028)

	var stack: Array[Node] = [node]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D:
			var mi: MeshInstance3D = cur
			var nm: String = mi.name.to_lower()
			var is_face: bool = (nm.find("face") >= 0 or nm.find("eye") >= 0)
			if mi.mesh:
				for si in range(mi.mesh.get_surface_count()):
					var base_m: Material = mi.get_active_material(si)
					if base_m is BaseMaterial3D:
						var std: BaseMaterial3D = base_m as BaseMaterial3D
						# Keep alpha-transparent eye highlights/lashes/brows crisp on original material!
						if std.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
							std.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
							continue
						if cel_shader and std.albedo_texture:
							var cm: ShaderMaterial = ShaderMaterial.new()
							cm.shader = cel_shader
							cm.set_shader_parameter("albedo_tex", std.albedo_texture)
							cm.set_shader_parameter("albedo_tint", std.albedo_color)
							if is_face:
								cm.set_shader_parameter("shadow_threshold", 0.08)
								cm.set_shader_parameter("shadow_softness", 0.18)
								cm.set_shader_parameter("shadow_tint", Color(0.90, 0.82, 0.84))
								cm.set_shader_parameter("rim_intensity", 0.12)
							else:
								cm.set_shader_parameter("shadow_threshold", 0.22)
								cm.set_shader_parameter("shadow_softness", 0.08)
								cm.set_shader_parameter("shadow_tint", Color(0.64, 0.70, 0.88))
								cm.set_shader_parameter("rim_intensity", 0.32)
								if outline_mat:
									cm.next_pass = outline_mat
							mi.set_surface_override_material(si, cm)
						else:
							var dup: BaseMaterial3D = std.duplicate() as BaseMaterial3D
							dup.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
							if outline_mat and not is_face:
								dup.next_pass = outline_mat
							mi.set_surface_override_material(si, dup)
		for ch in cur.get_children():
			stack.append(ch)

func _make_slash_ribbon(edge_c: Color, core_c: Color, inner_r: float, outer_r: float) -> Dictionary:
	var mi: MeshInstance3D = MeshInstance3D.new()
	var torus: TorusMesh = TorusMesh.new()
	torus.inner_radius = inner_r
	torus.outer_radius = outer_r
	torus.rings = 44
	torus.ring_segments = 8
	mi.mesh = torus
	mi.scale = Vector3(1.10, 0.06, 1.10)
	var sh: Shader = load("res://shaders/slash_ribbon.gdshader")
	var smat: ShaderMaterial = ShaderMaterial.new()
	smat.shader = sh
	smat.set_shader_parameter("edge_color", edge_c)
	smat.set_shader_parameter("core_color", core_c)
	smat.set_shader_parameter("progress", 0.5)
	mi.material_override = smat
	return {"mesh": mi, "mat": smat}

func _configure_animations(ap: AnimationPlayer) -> void:
	if not ap:
		return
	for loop_name in ["Idle", "Run"]:
		if ap.has_animation(loop_name):
			ap.get_animation(loop_name).loop_mode = Animation.LOOP_LINEAR
	for once_name in ["Dash", "Attack_Slash_1", "Attack_Slash_2"]:
		if ap.has_animation(once_name):
			ap.get_animation(once_name).loop_mode = Animation.LOOP_NONE

func _play_ds_anim(anim_name: String, blend: float = 0.12, speed: float = 1.0, force_restart: bool = false) -> void:
	if active_char_id != "deepseek" or not _ds_anim:
		return
	if not _ds_anim.has_animation(anim_name):
		return
	if force_restart or _ds_anim.current_animation != anim_name:
		if force_restart and _ds_anim.current_animation == anim_name:
			_ds_anim.stop()
		_ds_anim.play(anim_name, blend, speed)
		_last_anim_played = anim_name
	else:
		_ds_anim.speed_scale = speed

func _make_stylized_hero(col: Color, weapon_kind: String) -> Node3D:
	var g: Node3D = Node3D.new()
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = col
	mat.roughness = 0.25
	mat.metallic = 0.45
	var body: MeshInstance3D = MeshInstance3D.new()
	var cm: CapsuleMesh = CapsuleMesh.new()
	cm.radius = 0.28
	cm.height = 1.25
	body.mesh = cm
	body.position.y = 0.95
	body.material_override = mat
	g.add_child(body)
	var w: MeshInstance3D = MeshInstance3D.new()
	var bm: BoxMesh = BoxMesh.new()
	bm.size = Vector3(0.14, 1.35, 0.14) if weapon_kind != "book" else Vector3(0.45, 0.55, 0.12)
	w.mesh = bm
	w.position = Vector3(0.48, 1.15, -0.35)
	var wmat: StandardMaterial3D = StandardMaterial3D.new()
	wmat.albedo_color = UITheme.GOLD
	wmat.emission_enabled = true
	wmat.emission = col
	wmat.emission_energy_multiplier = 1.5
	w.material_override = wmat
	g.add_child(w)
	return g

func _find_anim_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node as AnimationPlayer
	for ch in node.get_children():
		var found: AnimationPlayer = _find_anim_player(ch)
		if found:
			return found
	return null

func _spawn_stage_enemies() -> void:
	enemies.clear()
	var meta: Dictionary = SaveManager.get_stage_meta(stage_id)
	var is_secret: bool = bool(meta["secret"])
	var is_finale: bool = (stage_id == "white_house")

	var mob_positions: Array[Vector3] = [
		Vector3(-4.8, 0.05, 6.2) if _using_freedom_plaza else Vector3(-5.0, 0.05, -2.0),
		Vector3(5.6, 0.05, 4.4) if _using_freedom_plaza else Vector3(5.0, 0.05, -2.0),
		Vector3(-6.4, 0.05, 1.0) if _using_freedom_plaza else Vector3(0.0, 0.05, -3.2)
	]
	for i in range(3):
		var is_angel: bool = (i % 2 == 1)
		var pos: Vector3 = mob_positions[i]
		var ecol: Color = Color(0.95, 0.86, 0.50) if is_angel else Color(0.88, 0.16, 0.28)
		var mob_info: Dictionary = _make_enemy_mesh(ecol, false, is_angel)
		var mob: Node3D = mob_info["root"] as Node3D
		mob.position = pos
		_world.add_child(mob)
		enemies.append({
			"node": mob, "mat": mob_info["mat"], "base_col": ecol,
			"name": "Haloed Seraph" if is_angel else "Crimson Fiend",
			"pos": pos, "vel_y": 0.0, "knock_vel": Vector3.ZERO,
			"hp": 115 if not is_secret else 185, "max_hp": 115 if not is_secret else 185,
			"atk": 6 if not is_secret else 12, "spd": 2.35, "boss": false, "radius": 0.85, "cd": 1.8 + i * 0.45,
			"hit_flash": 0.0
		})

	if is_finale:
		for pair in [["Trump", Vector3(-2.6, 0.05, -6.5), Color(0.98, 0.22, 0.26)], ["JD Vance", Vector3(2.6, 0.05, -6.5), Color(0.24, 0.42, 0.96)]]:
			var bpos: Vector3 = pair[1] as Vector3
			var bcol: Color = pair[2] as Color
			var bi: Dictionary = _make_enemy_mesh(bcol, true, false)
			var bm: Node3D = bi["root"] as Node3D
			bm.position = bpos
			_world.add_child(bm)
			enemies.append({
				"node": bm, "mat": bi["mat"], "base_col": bcol, "name": str(pair[0]),
				"pos": bpos, "vel_y": 0.0, "knock_vel": Vector3.ZERO,
				"hp": 260, "max_hp": 260, "atk": 16, "spd": 3.2, "boss": true, "radius": 1.25, "cd": 1.5,
				"hit_flash": 0.0
			})
	else:
		var bpos: Vector3 = Vector3(0.0, 0.05, 5.2) if _using_freedom_plaza else Vector3(0, 0.05, -6.8)
		var bcol: Color = Color(0.18, 0.95, 0.42) if is_secret else (meta["accent"] as Color)
		var bi: Dictionary = _make_enemy_mesh(bcol, true, false)
		var bm: Node3D = bi["root"] as Node3D
		bm.position = bpos
		_world.add_child(bm)
		var bhp: int = 440 if is_secret else (320 if stage_id == "plaza" else 360)
		enemies.append({
			"node": bm, "mat": bi["mat"], "base_col": bcol, "name": str(meta["boss"]),
			"pos": bpos, "vel_y": 0.0, "knock_vel": Vector3.ZERO,
			"hp": bhp, "max_hp": bhp, "atk": 18 if is_secret else 10, "spd": 3.8 if is_secret else 2.55,
			"boss": true, "radius": 1.25, "cd": 1.85, "hit_flash": 0.0
		})

func _make_enemy_mesh(col: Color, is_boss: bool, halo: bool) -> Dictionary:
	var g: Node3D = Node3D.new()
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = col.darkened(0.35)
	mat.roughness = 0.28
	mat.metallic = 0.72
	var glow_mat: StandardMaterial3D = StandardMaterial3D.new()
	glow_mat.albedo_color = col.lightened(0.25)
	glow_mat.emission_enabled = true
	glow_mat.emission = col
	glow_mat.emission_energy_multiplier = 2.0
	var dark_mat: StandardMaterial3D = StandardMaterial3D.new()
	dark_mat.albedo_color = Color(0.12, 0.13, 0.18)
	dark_mat.metallic = 0.85
	dark_mat.roughness = 0.25
	var sc: float = 1.38 if is_boss else 1.0

	for lx in [-0.18, 0.18]:
		var leg: MeshInstance3D = MeshInstance3D.new()
		var lm: CylinderMesh = CylinderMesh.new()
		lm.top_radius = 0.11 * sc; lm.bottom_radius = 0.06 * sc; lm.height = 0.78 * sc
		leg.mesh = lm; leg.position = Vector3(lx * sc, 0.42 * sc, 0); leg.material_override = dark_mat
		g.add_child(leg)
	var torso: MeshInstance3D = MeshInstance3D.new()
	var tc: CylinderMesh = CylinderMesh.new()
	tc.top_radius = 0.34 * sc; tc.bottom_radius = 0.18 * sc; tc.height = 0.76 * sc; tc.radial_segments = 6
	torso.mesh = tc; torso.position = Vector3(0, 1.16 * sc, 0); torso.material_override = mat
	g.add_child(torso)
	var core: MeshInstance3D = MeshInstance3D.new()
	var cb: BoxMesh = BoxMesh.new()
	cb.size = Vector3(0.18 * sc, 0.22 * sc, 0.12 * sc)
	core.mesh = cb; core.position = Vector3(0, 1.24 * sc, 0.25 * sc); core.rotation_degrees = Vector3(0, 0, 45); core.material_override = glow_mat
	g.add_child(core)
	var head: MeshInstance3D = MeshInstance3D.new()
	var hm: PrismMesh = PrismMesh.new()
	hm.size = Vector3(0.36 * sc, 0.38 * sc, 0.36 * sc)
	head.mesh = hm; head.position = Vector3(0, 1.72 * sc, 0); head.rotation_degrees = Vector3(180, 0, 0); head.material_override = dark_mat
	g.add_child(head)
	var visor: MeshInstance3D = MeshInstance3D.new()
	var vb: BoxMesh = BoxMesh.new()
	vb.size = Vector3(0.28 * sc, 0.06 * sc, 0.16 * sc)
	visor.mesh = vb; visor.position = Vector3(0, 1.74 * sc, 0.14 * sc); visor.material_override = glow_mat
	g.add_child(visor)
	for sx in [-1.0, 1.0]:
		var wing: MeshInstance3D = MeshInstance3D.new()
		var wb: BoxMesh = BoxMesh.new()
		wb.size = Vector3(0.10 * sc, (0.95 if is_boss else 0.58) * sc, 0.22 * sc)
		wing.mesh = wb; wing.position = Vector3(sx * (0.60 if is_boss else 0.44) * sc, 1.56 * sc, -0.22 * sc)
		wing.rotation_degrees = Vector3(14, sx * 22, sx * -32); wing.material_override = glow_mat
		g.add_child(wing)
	if halo or is_boss:
		var ring: MeshInstance3D = MeshInstance3D.new()
		var tm: TorusMesh = TorusMesh.new()
		tm.inner_radius = 0.44 * sc; tm.outer_radius = 0.50 * sc
		ring.mesh = tm; ring.position.y = 2.08 * sc
		var rmat: StandardMaterial3D = StandardMaterial3D.new()
		rmat.albedo_color = UITheme.GOLD; rmat.emission_enabled = true; rmat.emission = UITheme.GOLD; rmat.emission_energy_multiplier = 2.0
		ring.material_override = rmat
		g.add_child(ring)
	return {"root": g, "mat": mat}

func _build_hud() -> void:
	_hud_layer = CanvasLayer.new()
	_hud_layer.layer = 10
	add_child(_hud_layer)

	var root: Control = Control.new()
	root.theme = UITheme.create_theme()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_layer.add_child(root)

	_enemy_bar_layer = Control.new()
	_enemy_bar_layer.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_enemy_bar_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_enemy_bar_layer)

	_dmg_layer = Control.new()
	_dmg_layer.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_dmg_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_dmg_layer)

	# TOP-LEFT: DMC5 Silver Emblem + Health/Devil Gauge
	_vital_bar = GothicDraw.VitalBar.new()
	_vital_bar.position = Vector2(14, 8)
	_vital_bar.size = Vector2(490, 108)
	_vital_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_vital_bar)

	_stage_lbl = Label.new()
	_stage_lbl.position = Vector2(118, 94)
	_stage_lbl.add_theme_font_size_override("font_size", 12)
	_stage_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	UITheme.apply_crisp_outline(_stage_lbl, 3)
	root.add_child(_stage_lbl)

	# TOP-CENTER: Boss Health Bar
	_boss_bar_wrap = Control.new()
	_boss_bar_wrap.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_boss_bar_wrap.offset_left = 492
	_boss_bar_wrap.offset_right = -290
	_boss_bar_wrap.offset_top = 18
	_boss_bar_wrap.offset_bottom = 72
	_boss_bar_wrap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_boss_bar_wrap)

	_boss_name_lbl = Label.new()
	_boss_name_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_boss_name_lbl.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_boss_name_lbl.add_theme_font_size_override("font_size", 13)
	_boss_name_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	UITheme.apply_crisp_outline(_boss_name_lbl, 3)
	_boss_bar_wrap.add_child(_boss_name_lbl)

	var b_bg: Panel = Panel.new()
	b_bg.set_anchors_preset(Control.PRESET_TOP_WIDE)
	b_bg.offset_top = 22
	b_bg.offset_bottom = 36
	var b_sb: StyleBoxFlat = StyleBoxFlat.new()
	b_sb.bg_color = Color(0.08, 0.04, 0.10, 0.90)
	b_sb.border_color = UITheme.GOLD
	b_sb.set_border_width_all(2)
	b_bg.add_theme_stylebox_override("panel", b_sb)
	_boss_bar_wrap.add_child(b_bg)

	_boss_ghost = ColorRect.new()
	_boss_ghost.color = Color(0.99, 0.85, 0.42, 0.85)
	_boss_ghost.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_boss_ghost.offset_left = 2; _boss_ghost.offset_top = 2; _boss_ghost.offset_right = -2; _boss_ghost.offset_bottom = -2
	b_bg.add_child(_boss_ghost)

	_boss_fill = ColorRect.new()
	_boss_fill.color = UITheme.CRIMSON
	_boss_fill.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_boss_fill.offset_left = 2; _boss_fill.offset_top = 2; _boss_fill.offset_right = -2; _boss_fill.offset_bottom = -2
	b_bg.add_child(_boss_fill)

	# TOP-RIGHT: Dynamic Glowing DMC5 Style Rank Emblem
	_style_emblem = GothicDraw.StyleEmblem.new()
	_style_emblem.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_style_emblem.offset_left = -260
	_style_emblem.offset_right = -10
	_style_emblem.offset_top = 4
	_style_emblem.offset_bottom = 192
	_style_emblem.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_style_emblem)

	var util_h: HBoxContainer = HBoxContainer.new()
	util_h.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	util_h.offset_left = -196; util_h.offset_right = -18; util_h.offset_top = 192; util_h.offset_bottom = 226
	util_h.alignment = BoxContainer.ALIGNMENT_END
	util_h.add_theme_constant_override("separation", 6)
	root.add_child(util_h)

	_mute_btn = Button.new()
	_mute_btn.text = I18n.t("hud_mute_on" if AudioSynth.muted else "hud_mute_off")
	UITheme.style_button(_mute_btn, UITheme.STEEL, false, 0.06)
	_mute_btn.add_theme_font_size_override("font_size", 12)
	_mute_btn.pressed.connect(func():
		AudioSynth.toggle_mute()
		_mute_btn.text = I18n.t("hud_mute_on" if AudioSynth.muted else "hud_mute_off")
	)
	util_h.add_child(_mute_btn)

	var ret_b: Button = Button.new()
	ret_b.text = I18n.t("btn_retreat")
	UITheme.style_button(ret_b, UITheme.CRIMSON_DIM, false, 0.06)
	ret_b.add_theme_font_size_override("font_size", 12)
	ret_b.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("combat_exited")
	)
	util_h.add_child(ret_b)

	# BOTTOM-RIGHT: Dual-Diamond Tag Team & Weapon Card
	_tag_card = GothicDraw.TagWeaponCard.new()
	_tag_card.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_tag_card.offset_left = -336; _tag_card.offset_right = -18; _tag_card.offset_top = -94; _tag_card.offset_bottom = -16
	_tag_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_tag_card)

	# BOTTOM-LEFT: Genshin × DMC5 Filigree Skill Ring Buttons + Compact Hint
	var bot_v: VBoxContainer = VBoxContainer.new()
	bot_v.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	bot_v.offset_left = 18; bot_v.offset_right = 780; bot_v.offset_top = -104; bot_v.offset_bottom = -10
	bot_v.add_theme_constant_override("separation", 4)
	root.add_child(bot_v)

	var bh: HBoxContainer = HBoxContainer.new()
	bh.add_theme_constant_override("separation", 10)
	bot_v.add_child(bh)

	var ring_defs: Array = [
		["J", "連斬" if I18n.locale == "zh-TW" else ("連斬" if I18n.locale == "ja" else "Slash"), UITheme.CYAN, "attack"],
		["K", "挑飛" if I18n.locale == "zh-TW" else ("重斬" if I18n.locale == "ja" else "Heavy"), UITheme.CRIMSON, "heavy"],
		["Sp", "空斬" if I18n.locale == "zh-TW" else ("空斬" if I18n.locale == "ja" else "Air"), UITheme.GOLD, "air"],
		["L", "影步" if I18n.locale == "zh-TW" else ("回避" if I18n.locale == "ja" else "Dash"), UITheme.CYAN, "dash"]
	]
	for rd in ring_defs:
		var rb: GothicDraw.SkillRingBtn = GothicDraw.SkillRingBtn.new()
		rb.key_badge = str(rd[0])
		rb.label_short = str(rd[1])
		rb.ring_tint = rd[2] as Color
		var act: String = str(rd[3])
		rb.pressed.connect(func(): _request_action(act))
		bh.add_child(rb)

	var tag_rb: GothicDraw.SkillRingBtn = GothicDraw.SkillRingBtn.new()
	tag_rb.key_badge = "Tab"
	tag_rb.label_short = "瞬切" if I18n.locale == "zh-TW" else ("交代" if I18n.locale == "ja" else "Tag")
	tag_rb.ring_tint = UITheme.GOLD
	tag_rb.disabled = tag_secondary == ""
	tag_rb.pressed.connect(_do_tag_switch)
	bh.add_child(tag_rb)
	_tag_btn = tag_rb

	var hint_bg: PanelContainer = PanelContainer.new()
	hint_bg.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.06, 0.05, 0.12, 0.65), Color(0.75, 0.80, 0.92, 0.35), 4, 4))
	bot_v.add_child(hint_bg)

	var hint: Label = Label.new()
	hint.text = I18n.t("combat_controls")
	hint.add_theme_font_size_override("font_size", 11)
	hint.add_theme_color_override("font_color", Color(0.95, 0.96, 1.0, 0.95))
	UITheme.apply_crisp_outline(hint, 2)
	hint_bg.add_child(hint)

	# RESULT OVERLAY
	_result_panel = PanelContainer.new()
	_result_panel.visible = false
	_result_panel.set_anchors_preset(Control.PRESET_CENTER)
	_result_panel.offset_left = -310; _result_panel.offset_right = 310; _result_panel.offset_top = -145; _result_panel.offset_bottom = 145
	_result_panel.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.06, 0.025, 0.09, 0.97), UITheme.GOLD, 4, 24))
	root.add_child(_result_panel)

	var rv: VBoxContainer = VBoxContainer.new()
	rv.alignment = BoxContainer.ALIGNMENT_CENTER
	rv.add_theme_constant_override("separation", 12)
	_result_panel.add_child(rv)

	_result_rank_lbl = Label.new()
	_result_rank_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_result_rank_lbl.add_theme_font_size_override("font_size", 42)
	_result_rank_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	UITheme.apply_crisp_outline(_result_rank_lbl, 4)
	rv.add_child(_result_rank_lbl)

	_result_lbl = Label.new()
	_result_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_result_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_result_lbl.add_theme_font_size_override("font_size", 18)
	_result_lbl.add_theme_color_override("font_color", UITheme.TEXT_MAIN)
	rv.add_child(_result_lbl)

	var ret_hub: Button = Button.new()
	ret_hub.text = I18n.t("btn_return_hub")
	ret_hub.custom_minimum_size = Vector2(280, 48)
	ret_hub.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	UITheme.style_button(ret_hub, UITheme.CRIMSON, true, 0.08)
	ret_hub.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("combat_exited")
	)
	rv.add_child(ret_hub)

func _refresh_active_hero_model() -> void:
	for k in _hero_models.keys():
		(_hero_models[k] as Node3D).visible = (str(k) == active_char_id)
	if active_char_id == "deepseek":
		_play_ds_anim("Idle", 0.08, 1.0, false)

func _get_camera_relative_input() -> Vector3:
	var f_in: float = 0.0
	var r_in: float = 0.0
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP): f_in += 1.0
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN): f_in -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT): r_in += 1.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT): r_in -= 1.0
	if absf(f_in) < 0.01 and absf(r_in) < 0.01:
		return Vector3.ZERO
	var cam_fwd: Vector3 = Vector3(-sin(_cam_yaw), 0.0, -cos(_cam_yaw))
	var cam_right: Vector3 = Vector3(cos(_cam_yaw), 0.0, -sin(_cam_yaw))
	return (cam_fwd * f_in + cam_right * r_in).normalized()

func _find_soft_lock_dir(max_dist: float = 7.2) -> Vector3:
	var best_d: float = max_dist
	var best_dir: Vector3 = Vector3.ZERO
	for e in enemies:
		var ep: Vector3 = e["pos"]
		var diff: Vector3 = ep - _player_body.position
		diff.y = 0.0
		var d: float = diff.length()
		if d > 0.05 and d < best_d:
			best_d = d
			best_dir = diff.normalized()
	return best_dir

func _request_action(action: String) -> void:
	if stage_over:
		return
	if action == "dash":
		if dash_cd <= 0.0:
			_start_dash()
		else:
			_buffered_action = "dash"
			_buffer_timer = 0.25
		return
	if _state == ActionState.LOCOMOTION or _state_timer >= _cancel_at:
		_execute_action(action)
	else:
		_buffered_action = action
		_buffer_timer = 0.36

func _execute_action(action: String) -> void:
	_buffered_action = ""
	_buffer_timer = 0.0
	var inp: Vector3 = _get_camera_relative_input()
	var aim: Vector3 = inp if inp.length_squared() > 0.01 else _find_soft_lock_dir()
	if aim.length_squared() > 0.01:
		_player_yaw = atan2(-aim.x, -aim.z)
	var fwd: Vector3 = Vector3(-sin(_player_yaw), 0.0, -cos(_player_yaw))
	_vel_xz = Vector3.ZERO

	if action == "attack":
		if _state == ActionState.ATTACK_1 or combo_step == 1:
			_state = ActionState.ATTACK_2
			combo_step = 2
			_state_timer = 0.0; _hit_at = 0.12; _cancel_at = 0.22; _move_cancel_at = 0.38; _state_dur = 0.56
			_hit_pending = true
			_lunge_vel = fwd * 8.2
			_pending_attack = {"reach": 4.2, "dmg": 46, "launch": false, "knock": 2.6, "kind": "light_2", "style": 18.0, "crit": false}
			slash_vfx_dur = 0.24; slash_vfx_timer = 0.24
			AudioSynth.play("slash2")
			_play_ds_anim("Attack_Slash_2", 0.04, 1.95, true)
		else:
			_state = ActionState.ATTACK_1
			combo_step = 1
			_state_timer = 0.0; _hit_at = 0.09; _cancel_at = 0.19; _move_cancel_at = 0.34; _state_dur = 0.50
			_hit_pending = true
			_lunge_vel = fwd * 6.8
			_pending_attack = {"reach": 3.9, "dmg": 34, "launch": false, "knock": 1.8, "kind": "light_1", "style": 15.0, "crit": false}
			slash_vfx_dur = 0.22; slash_vfx_timer = 0.22
			AudioSynth.play("slash")
			_play_ds_anim("Attack_Slash_1", 0.03, 1.95, true)
	elif action == "heavy":
		_state = ActionState.HEAVY
		combo_step = 0
		_state_timer = 0.0; _hit_at = 0.14; _cancel_at = 0.32; _move_cancel_at = 0.44; _state_dur = 0.62
		_hit_pending = true
		_lunge_vel = fwd * 9.8
		_pending_attack = {"reach": 4.8, "dmg": 68, "launch": true, "knock": 3.8, "kind": "heavy", "style": 28.0, "crit": true}
		slash_vfx_dur = 0.28; slash_vfx_timer = 0.28
		shake_timer = 0.12
		AudioSynth.play("heavy")
		_play_ds_anim("Attack_Slash_2", 0.04, 1.70, true)
	elif action == "air":
		if _player_body.is_on_floor() or _player_body.position.y <= 0.12:
			_player_body.velocity.y = JUMP_SPEED
		_state = ActionState.AIR_SLASH
		combo_step = 0
		_state_timer = 0.0; _hit_at = 0.09; _cancel_at = 0.22; _move_cancel_at = 0.36; _state_dur = 0.48
		_hit_pending = true
		_lunge_vel = fwd * 5.8
		_pending_attack = {"reach": 4.4, "dmg": 48, "launch": true, "knock": 2.4, "kind": "aerial", "style": 24.0, "crit": false}
		slash_vfx_dur = 0.24; slash_vfx_timer = 0.24
		AudioSynth.play("slash")
		_play_ds_anim("Attack_Slash_1", 0.04, 2.0, true)

func _start_dash() -> void:
	_buffered_action = ""
	_buffer_timer = 0.0
	var inp: Vector3 = _get_camera_relative_input()
	if inp.length_squared() > 0.01:
		_dash_dir = inp
		_player_yaw = atan2(-inp.x, -inp.z)
	else:
		_dash_dir = Vector3(-sin(_player_yaw), 0.0, -cos(_player_yaw))
	_state = ActionState.DASH
	_state_timer = 0.0; _cancel_at = 0.14; _move_cancel_at = 0.22; _state_dur = 0.26
	_hit_pending = false; _lunge_vel = Vector3.ZERO
	dash_cd = 0.34; dash_invuln = 0.32; combo_step = 0
	AudioSynth.play("dash")
	_play_ds_anim("Dash", 0.03, 2.1, true)
	_add_style("dash", 8.0, false)

func _process(delta: float) -> void:
	if hitstop_timer > 0.0:
		hitstop_timer = maxf(0.0, hitstop_timer - delta)
		_update_camera(delta)
		_update_dmg_popups(delta)
		return

	# Smooth keyboard camera orbit (Q / E)
	if Input.is_key_pressed(KEY_Q): _cam_yaw += delta * 2.1
	if Input.is_key_pressed(KEY_E): _cam_yaw -= delta * 2.1

	dash_cd = maxf(0.0, dash_cd - delta)
	dash_invuln = maxf(0.0, dash_invuln - delta)
	hurt_invuln = maxf(0.0, hurt_invuln - delta)
	slash_vfx_timer = maxf(0.0, slash_vfx_timer - delta)
	shake_timer = maxf(0.0, shake_timer - delta)
	if _buffer_timer > 0.0:
		_buffer_timer -= delta
		if _buffer_timer <= 0.0:
			_buffered_action = ""

	# Animated Slash Ribbon Sweep Progress
	if _slash_arc_a:
		_slash_arc_a.visible = slash_vfx_timer > 0.0 and (_state == ActionState.ATTACK_1 or _state == ActionState.AIR_SLASH or _state == ActionState.HEAVY)
		if _slash_arc_a.visible:
			var u: float = 1.0 - (slash_vfx_timer / maxf(0.05, slash_vfx_dur))
			_slash_mat_a.set_shader_parameter("progress", clampf(u * 1.15, 0.0, 1.0))
			_slash_arc_a.rotation_degrees.y += delta * 680.0
	if _slash_arc_b:
		_slash_arc_b.visible = slash_vfx_timer > 0.0 and (_state == ActionState.ATTACK_2 or _state == ActionState.HEAVY)
		if _slash_arc_b.visible:
			var u2: float = 1.0 - (slash_vfx_timer / maxf(0.05, slash_vfx_dur))
			_slash_mat_b.set_shader_parameter("progress", clampf(u2 * 1.15, 0.0, 1.0))
			_slash_arc_b.rotation_degrees.y -= delta * 700.0
	if _dash_ring:
		_dash_ring.visible = dash_invuln > 0.0
		if _dash_ring.visible:
			_dash_ring.rotation_degrees.y += delta * 420.0

	if style_points > 0.0 and not stage_over:
		style_points = maxf(0.0, style_points - 3.6 * delta)
		_recalc_style_rank(false)

	if not stage_over:
		var inp: Vector3 = _get_camera_relative_input()
		var moving: bool = inp.length_squared() > 0.01

		if _state == ActionState.DASH:
			_state_timer += delta
			var dash_spd: float = lerpf(19.0, 9.0, clampf(_state_timer / maxf(0.01, _state_dur), 0.0, 1.0))
			_vel_xz = _dash_dir * dash_spd
			if _buffered_action != "" and _state_timer >= _cancel_at:
				_execute_action(_buffered_action)
			elif _state_timer >= _state_dur:
				_state = ActionState.LOCOMOTION
		elif _state != ActionState.LOCOMOTION:
			_state_timer += delta
			_vel_xz = _lunge_vel
			_lunge_vel = _lunge_vel.move_toward(Vector3.ZERO, delta * 36.0)
			if _hit_pending and _state_timer >= _hit_at:
				_hit_pending = false
				_strike_enemies(
					float(_pending_attack["reach"]),
					int(_pending_attack["dmg"]),
					bool(_pending_attack["launch"]),
					float(_pending_attack["knock"]),
					str(_pending_attack["kind"]),
					float(_pending_attack["style"]),
					bool(_pending_attack["crit"])
				)
			if _buffered_action != "" and _state_timer >= _cancel_at:
				_execute_action(_buffered_action)
			elif moving and _state_timer >= _move_cancel_at:
				_state = ActionState.LOCOMOTION
				combo_step = 0
			elif _state_timer >= _state_dur:
				_state = ActionState.LOCOMOTION
				combo_step = 0
		else:
			if moving:
				_vel_xz = _vel_xz.move_toward(inp * MAX_RUN_SPEED, RUN_ACCEL * delta)
			else:
				_vel_xz = _vel_xz.move_toward(Vector3.ZERO, RUN_DECEL * delta)

			var spd: float = _vel_xz.length()
			if spd > 0.35:
				var target_yaw: float = atan2(-_vel_xz.x, -_vel_xz.z)
				_player_yaw = lerp_angle(_player_yaw, target_yaw, minf(1.0, delta * 14.0))
				var run_rate: float = lerpf(0.75, 1.48, clampf(spd / MAX_RUN_SPEED, 0.0, 1.25))
				_play_ds_anim("Run", 0.10, run_rate, false)
			else:
				_play_ds_anim("Idle", 0.10, 1.0, false)

		# Apply physics movement via CharacterBody3D.move_and_slide()
		_player_body.velocity.x = _vel_xz.x
		_player_body.velocity.z = _vel_xz.z
		if not _player_body.is_on_floor():
			_player_body.velocity.y -= GRAVITY * delta
		elif _player_body.velocity.y < 0.0:
			_player_body.velocity.y = 0.0
		_player_body.move_and_slide()
		_player_body.position.x = clampf(_player_body.position.x, -_arena_limit, _arena_limit)
		_player_body.position.z = clampf(_player_body.position.z, -_arena_limit, _arena_limit)
		if _player_body.position.y < 0.0:
			_player_body.position.y = 0.0
			_player_body.velocity.y = 0.0

		_player_visual.rotation.y = _player_yaw
		_update_enemies(delta)

	_update_camera(delta)
	_update_hud()
	_update_dmg_popups(delta)
	_sync_accum += delta
	if _sync_accum >= 0.20:
		_sync_accum = 0.0
		_sync_debug()

func _update_camera(delta: float) -> void:
	if not _cam_pivot or not _spring_arm:
		return
	var target_pivot: Vector3 = _player_body.position + Vector3(0.0, 1.32, 0.0)
	if shake_timer > 0.0:
		target_pivot += Vector3(randf_range(-0.14, 0.14), randf_range(-0.10, 0.10), 0.0)
	_cam_pivot.position = _cam_pivot.position.lerp(target_pivot, minf(1.0, delta * 12.0))
	_cam_pivot.rotation = Vector3(_cam_pitch, _cam_yaw, 0.0)
	_spring_arm.spring_length = lerpf(_spring_arm.spring_length, _cam_dist, minf(1.0, delta * 10.0))

func _update_hud() -> void:
	var hc: Color = HERO_COLORS.get(active_char_id, UITheme.CYAN) as Color
	if _vital_bar:
		_vital_bar.hero_name = I18n.t("char_" + active_char_id)
		_vital_bar.hero_color = hc
		_vital_bar.hp_ratio = float(player_hp) / maxf(1.0, float(player_max_hp))
		_vital_bar.hp_text = "%d / %d" % [player_hp, player_max_hp]
		_vital_bar.dt_ratio = dt_gauge / 100.0
		_vital_bar.dt_text = "%s %d%%" % [I18n.t("hud_dt"), int(dt_gauge)]
	if _stage_lbl:
		_stage_lbl.text = "%s   |   %s: %d" % [I18n.t("stage_" + stage_id), I18n.t("hud_enemies"), enemies.size()]

	if _style_emblem:
		var tier: String = STYLE_TIERS[style_rank_idx]
		_style_emblem.rank_letter = tier
		_style_emblem.rank_title = STYLE_TITLES[tier]
		_style_emblem.rank_color = STYLE_COLORS[tier] as Color
		_style_emblem.meter_ratio = fmod(style_points, 20.0) / 20.0 if style_rank_idx < STYLE_TIERS.size() - 1 else 1.0
		_style_emblem.combo_hits = combo_hits
		_style_emblem.orbs = orbs_earned
		_style_emblem.hits_label = I18n.t("hud_hits")
		_style_emblem.orbs_label = I18n.t("hud_orbs")

	if _tag_card:
		var partner: String = tag_secondary if active_char_id == tag_primary else tag_primary
		if tag_secondary == "":
			partner = ""
		_tag_card.primary_name = I18n.t("char_" + active_char_id)
		_tag_card.primary_weapon = I18n.t("weapon_" + active_char_id)
		_tag_card.primary_color = hc
		_tag_card.partner_name = I18n.t("char_" + partner) if partner != "" else ""
		_tag_card.partner_color = HERO_COLORS.get(partner, UITheme.STEEL) as Color
		_tag_card.tag_hint = I18n.t("hud_tag_ready") if partner != "" else I18n.t("hud_tag_solo")

	var active_boss: Dictionary = {}
	for e in enemies:
		if bool(e["boss"]):
			active_boss = e
			break
	if _boss_bar_wrap:
		_boss_bar_wrap.visible = not active_boss.is_empty()
		if not active_boss.is_empty():
			var br: float = clampf(float(active_boss["hp"]) / maxf(1.0, float(active_boss["max_hp"])), 0.0, 1.0)
			_boss_ghost_ratio = move_toward(_boss_ghost_ratio, br, 0.012)
			_boss_name_lbl.text = str(active_boss["name"]).to_upper()
			_boss_fill.anchor_right = br
			_boss_ghost.anchor_right = _boss_ghost_ratio

	if _enemy_bar_layer and _cam:
		for ch in _enemy_bar_layer.get_children():
			ch.queue_free()
		for e in enemies:
			if bool(e["boss"]):
				continue
			var ep: Vector3 = (e["pos"] as Vector3) + Vector3(0, 2.05, 0)
			if _cam.is_position_behind(ep):
				continue
			var sp: Vector2 = _cam.unproject_position(ep)
			var ratio: float = clampf(float(e["hp"]) / maxf(1.0, float(e["max_hp"])), 0.0, 1.0)
			var bg: ColorRect = ColorRect.new()
			bg.position = sp + Vector2(-28, -4)
			bg.size = Vector2(56, 6)
			bg.color = Color(0.05, 0.02, 0.08, 0.85)
			bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
			_enemy_bar_layer.add_child(bg)
			var fg: ColorRect = ColorRect.new()
			fg.position = Vector2(1, 1)
			fg.size = Vector2(54.0 * ratio, 4)
			fg.color = UITheme.CRIMSON
			fg.mouse_filter = Control.MOUSE_FILTER_IGNORE
			bg.add_child(fg)

func _spawn_dmg_popup(world_pos: Vector3, dmg: int, is_crit: bool) -> void:
	if not _dmg_layer:
		return
	var lbl: Label = Label.new()
	lbl.text = "%d%s" % [dmg, "!" if is_crit else ""]
	lbl.add_theme_font_size_override("font_size", 26 if is_crit else 19)
	lbl.add_theme_color_override("font_color", Color(1.0, 0.72, 0.22) if is_crit else Color(0.75, 0.96, 1.0))
	UITheme.apply_crisp_outline(lbl, 4 if is_crit else 3, Color(0.06, 0.02, 0.08, 0.95))
	_dmg_layer.add_child(lbl)
	dmg_popups.append({
		"lbl": lbl,
		"pos": world_pos + Vector3(randf_range(-0.35, 0.35), 1.65, randf_range(-0.3, 0.3)),
		"vel_y": 2.4 if is_crit else 1.7,
		"life": 0.72,
		"max_life": 0.72
	})

func _update_dmg_popups(delta: float) -> void:
	if not _cam:
		return
	for i in range(dmg_popups.size() - 1, -1, -1):
		var p: Dictionary = dmg_popups[i]
		p["life"] = float(p["life"]) - delta
		var lbl: Label = p["lbl"] as Label
		if float(p["life"]) <= 0.0:
			lbl.queue_free()
			dmg_popups.remove_at(i)
			continue
		var wp: Vector3 = p["pos"] as Vector3
		wp.y += float(p["vel_y"]) * delta
		p["pos"] = wp
		p["vel_y"] = maxf(0.2, float(p["vel_y"]) - delta * 3.8)
		if _cam.is_position_behind(wp):
			lbl.visible = false
		else:
			lbl.visible = true
			lbl.position = _cam.unproject_position(wp) - Vector2(24, 12)
			lbl.modulate.a = clampf(float(p["life"]) / float(p["max_life"]) * 1.4, 0.0, 1.0)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP and event.pressed:
			_cam_dist = clampf(_cam_dist - 0.55, 2.8, 7.8)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN and event.pressed:
			_cam_dist = clampf(_cam_dist + 0.55, 2.8, 7.8)
		elif event.button_index == MOUSE_BUTTON_RIGHT:
			if event.pressed:
				_rmb_down = true
				_rmb_drag_dist = 0.0
			else:
				_rmb_down = false
				if _rmb_drag_dist < 8.0 and not stage_over:
					_request_action("heavy")
		elif event.button_index == MOUSE_BUTTON_MIDDLE:
			_mmb_down = event.pressed
		elif event.button_index == MOUSE_BUTTON_LEFT and event.pressed and not stage_over:
			_request_action("attack")
	elif event is InputEventMouseMotion and (_rmb_down or _mmb_down):
		_rmb_drag_dist += event.relative.length()
		_cam_yaw -= event.relative.x * 0.0068
		_cam_pitch = clampf(_cam_pitch - event.relative.y * 0.0052, -0.96, -0.18)
	elif event is InputEventKey and event.pressed and not event.echo and not stage_over:
		if event.keycode == KEY_J: _request_action("attack")
		elif event.keycode == KEY_K: _request_action("heavy")
		elif event.keycode == KEY_SPACE: _request_action("air")
		elif event.keycode == KEY_SHIFT or event.keycode == KEY_L: _request_action("dash")
		elif event.keycode == KEY_TAB or event.keycode == KEY_C: _do_tag_switch()

func _add_style(move_kind: String, base_pts: float, count_hit: bool = true) -> void:
	var mult: float = 1.45 if move_kind != last_move_kind else 0.72
	last_move_kind = move_kind
	style_points = clampf(style_points + base_pts * mult, 0.0, 140.0)
	dt_gauge = clampf(dt_gauge + (6.5 if count_hit else 2.5), 0.0, 100.0)
	if count_hit:
		combo_hits += 1
		if combo_hits > max_combo_hits:
			max_combo_hits = combo_hits
	_recalc_style_rank(count_hit)

func _recalc_style_rank(pop_on_same: bool = false) -> void:
	var prev: int = style_rank_idx
	style_rank_idx = clampi(int(style_points / 20.0), 0, STYLE_TIERS.size() - 1)
	if style_rank_idx > peak_rank_idx:
		peak_rank_idx = style_rank_idx
	if style_rank_idx > prev:
		AudioSynth.play("style_up")
		if _style_emblem: _style_emblem.trigger_rank_pop(true)
	elif pop_on_same and _style_emblem:
		_style_emblem.trigger_rank_pop(false)

func _do_tag_switch() -> void:
	if tag_secondary == "" or stage_over:
		return
	active_char_id = tag_secondary if active_char_id == tag_primary else tag_primary
	_refresh_active_hero_model()
	_state = ActionState.LOCOMOTION
	_state_timer = 0.0
	AudioSynth.play("tag")
	slash_vfx_dur = 0.28; slash_vfx_timer = 0.28
	_strike_enemies(4.8, 38, true, 3.0, "tag_swap", 24.0, true)
	_sync_debug()

func _strike_enemies(reach: float, dmg: int, launch: bool, knock: float, move_kind: String, style_gain: float, is_crit: bool = false) -> void:
	var hit_any: bool = false
	for i in range(enemies.size() - 1, -1, -1):
		var e: Dictionary = enemies[i]
		var epos: Vector3 = e["pos"]
		var diff: Vector3 = epos - _player_body.position
		diff.y = 0.0
		if diff.length() <= reach + float(e["radius"]):
			hit_any = true
			e["hp"] = int(e["hp"]) - dmg
			e["hit_flash"] = 0.14
			_spawn_dmg_popup(epos, dmg, is_crit or launch)
			if _spark_burst:
				_spark_burst.global_position = epos + Vector3(0, 1.15, 0)
				_spark_burst.restart()
			var kdir: Vector3 = diff.normalized() if diff.length() > 0.05 else Vector3(0, 0, -1)
			e["knock_vel"] = kdir * knock * (0.45 if bool(e["boss"]) else 1.0)
			if launch:
				e["vel_y"] = 6.2 if not bool(e["boss"]) else 2.4
			if int(e["hp"]) <= 0:
				orbs_earned += 220 if bool(e["boss"]) else 55
				(e["node"] as Node3D).queue_free()
				enemies.remove_at(i)
	if hit_any:
		AudioSynth.play("hit_confirm")
		hitstop_timer = 0.042 if launch else 0.022
		shake_timer = maxf(shake_timer, 0.10 if launch else 0.05)
		_add_style(move_kind, style_gain, true)
		_sync_debug()
	if enemies.is_empty() and not stage_over:
		_finish_stage(true)

func _update_enemies(delta: float) -> void:
	var ppos: Vector3 = _player_body.position
	for e in enemies:
		var epos: Vector3 = e["pos"]
		var kv: Vector3 = e["knock_vel"]
		if kv.length_squared() > 0.01:
			epos += kv * delta
			e["knock_vel"] = kv.move_toward(Vector3.ZERO, delta * 18.0)

		var hf: float = float(e["hit_flash"])
		if hf > 0.0:
			hf = maxf(0.0, hf - delta)
			e["hit_flash"] = hf
			var mat: StandardMaterial3D = e["mat"] as StandardMaterial3D
			var bc: Color = e["base_col"] as Color
			mat.albedo_color = Color.WHITE if hf > 0.04 else bc.darkened(0.35)
			mat.emission_enabled = hf > 0.04
			mat.emission = Color(1.0, 0.92, 0.72)

		var to_p: Vector3 = ppos - epos
		to_p.y = 0.0
		var d: float = to_p.length()
		var min_sep: float = float(e["radius"]) + 1.05
		if d > min_sep + 0.35:
			epos += to_p.normalized() * float(e["spd"]) * delta
		elif d < min_sep:
			var push_dir: Vector3 = (-to_p.normalized()) if d > 0.001 else Vector3(0, 0, -1)
			epos += push_dir * (min_sep - d)

		epos.x = clampf(epos.x, -_arena_limit + 1.0, _arena_limit - 1.0)
		epos.z = clampf(epos.z, -_arena_limit + 1.0, _arena_limit - 1.0)
		var vy: float = float(e["vel_y"])
		if epos.y > 0.05 or vy > 0.0:
			vy -= 20.0 * delta
			epos.y = maxf(0.05, epos.y + vy * delta)
			if epos.y <= 0.05: vy = 0.0
		e["vel_y"] = vy
		e["pos"] = epos
		var enode: Node3D = e["node"] as Node3D
		enode.position = epos
		if d > 0.1:
			enode.rotation.y = atan2(to_p.x, to_p.z)

		e["cd"] = float(e["cd"]) - delta
		if float(e["cd"]) <= 0.0 and d <= 2.15:
			e["cd"] = 1.95
			if dash_invuln <= 0.0 and hurt_invuln <= 0.0:
				player_hp = maxi(0, player_hp - int(e["atk"]))
				hurt_invuln = 0.65
				style_points = maxf(0.0, style_points - 20.0)
				combo_hits = 0
				_recalc_style_rank(false)
				shake_timer = 0.14
				AudioSynth.play("hit")
				if player_hp <= 0:
					_finish_stage(false)

func _finish_stage(won: bool) -> void:
	stage_over = true
	AudioSynth.play("victory" if won else "hit")
	var peak_str: String = STYLE_TIERS[peak_rank_idx]
	if won:
		var newly_rescued: String = SaveManager.record_stage_clear(stage_id, peak_str, orbs_earned)
		_result_rank_lbl.text = peak_str
		_result_rank_lbl.add_theme_color_override("font_color", STYLE_COLORS[peak_str] as Color)
		var txt: String = I18n.tf("stage_cleared", [peak_str, max_combo_hits, orbs_earned])
		if newly_rescued != "":
			txt += "\n\n" + I18n.tf("stage_rescued_msg", [I18n.t("char_" + newly_rescued)])
		_result_lbl.text = txt
	else:
		_result_rank_lbl.text = "DEFEAT"
		_result_rank_lbl.add_theme_color_override("font_color", UITheme.CRIMSON)
		_result_lbl.text = I18n.t("stage_failed")
	_result_panel.visible = true
	_sync_debug({"stageCleared": won, "peakRank": peak_str})

func _sync_debug(extra: Dictionary = {}) -> void:
	var pp: Vector3 = _player_body.position if _player_body else Vector3.ZERO
	var payload: Dictionary = {
		"stageId": stage_id,
		"freedomPlazaLoaded": _using_freedom_plaza,
		"activeChar": active_char_id,
		"styleRank": STYLE_TIERS[style_rank_idx],
		"comboHits": combo_hits,
		"maxComboHits": max_combo_hits,
		"enemiesLeft": enemies.size(),
		"playerHp": player_hp,
		"dtGauge": int(dt_gauge),
		"playerPos": [snappedf(pp.x, 0.01), snappedf(pp.y, 0.01), snappedf(pp.z, 0.01)],
		"playerYawDeg": snappedf(rad_to_deg(_player_yaw), 0.1),
		"camYawDeg": snappedf(rad_to_deg(_cam_yaw), 0.1),
		"animName": _last_anim_played,
		"actionState": _state
	}
	for k in extra.keys():
		payload[k] = extra[k]
	SaveManager.sync_web_debug(payload)
