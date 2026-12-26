extends Control

signal combat_exited()

var stage_id: String = "plaza"

# Direct Root-Viewport 3D Scene (NO blurry locked 1280x720 SubViewport!)
var _world: Node3D = null
var _cam: Camera3D = null
var _player_root: Node3D = null
var _hero_models: Dictionary = {}
var _ds_anim: AnimationPlayer = null
var _slash_arc_a: MeshInstance3D = null
var _slash_arc_b: MeshInstance3D = null
var _dash_ring: MeshInstance3D = null
var _impact_ring: MeshInstance3D = null
var _hud_layer: CanvasLayer = null

# Combat Physics & DMC3 Action State Machine
enum ActionState { LOCOMOTION, ATTACK_1, ATTACK_2, HEAVY, AIR_SLASH, DASH }
var _state: int = ActionState.LOCOMOTION
var _state_timer: float = 0.0
var _cancel_at: float = 0.0
var _move_cancel_at: float = 0.0
var _state_dur: float = 0.0
var _hit_pending: bool = false
var _hit_at: float = 0.0
var _pending_attack: Dictionary = {}

# Input Buffering so rapid combos NEVER drop clicks!
var _buffered_action: String = ""
var _buffer_timer: float = 0.0

var active_char_id: String = "deepseek"
var tag_primary: String = "deepseek"
var tag_secondary: String = ""
var player_pos: Vector3 = Vector3(0, 0, 5.5)
var player_vel_y: float = 0.0
var player_yaw: float = 0.0
var dash_dir: Vector3 = Vector3(0, 0, -1)
var attack_lunge_vel: Vector3 = Vector3.ZERO
var player_hp: int = 160
var player_max_hp: int = 160
var dt_gauge: float = 40.0 # 0..100
var combo_step: int = 0
var dash_cd: float = 0.0
var dash_invuln: float = 0.0
var hurt_invuln: float = 0.0
var slash_vfx_timer: float = 0.0
var impact_vfx_timer: float = 0.0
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

# DMC3 Style Rank System (D -> C -> B -> A -> S -> SS -> SSS)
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
	"D": Color(0.68, 0.72, 0.82),
	"C": Color(0.28, 0.86, 0.98),
	"B": Color(0.32, 0.95, 0.62),
	"A": Color(0.98, 0.78, 0.28),
	"S": Color(1.0, 0.48, 0.18),
	"SS": Color(0.98, 0.22, 0.42),
	"SSS": Color(1.0, 0.16, 0.72)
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

# 3D Enemies
var enemies: Array = []

# Gothic HUD Widgets
var _vital_bar: GothicDraw.VitalBar = null
var _style_emblem: GothicDraw.StyleEmblem = null
var _tag_card: GothicDraw.TagWeaponCard = null
var _stage_lbl: Label = null
var _boss_bar_wrap: Control = null
var _boss_name_lbl: Label = null
var _boss_fill: ColorRect = null
var _boss_ghost: ColorRect = null
var _boss_ghost_ratio: float = 1.0
var _enemy_bar_layer: Control = null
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

func _make_arena_floor_texture(accent: Color) -> ImageTexture:
	# Procedural crisp dark obsidian gothic stone tile + glowing geometric rune grid
	var sz: int = 512
	var img: Image = Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	var base_a: Color = Color(0.068, 0.056, 0.098)
	var base_b: Color = Color(0.052, 0.042, 0.082)
	var mortar: Color = Color(0.024, 0.018, 0.038)
	var line_c: Color = Color(accent.r, accent.g, accent.b, 0.95).darkened(0.28)
	for y in range(sz):
		for x in range(sz):
			var tx: int = x % 128
			var ty: int = y % 128
			var checker: bool = (((x / 128) + (y / 128)) % 2) == 0
			var c: Color = base_a if checker else base_b
			# Subtle diagonal marble grain
			var n: float = sin(float(x) * 0.08 + float(y) * 0.05) * 0.010 + cos(float(x) * 0.03 - float(y) * 0.09) * 0.008
			c = Color(clampf(c.r + n, 0.0, 1.0), clampf(c.g + n, 0.0, 1.0), clampf(c.b + n * 1.3, 0.0, 1.0), 1.0)
			if tx < 3 or ty < 3:
				c = mortar
			elif tx == 4 or ty == 4:
				c = line_c.lerp(c, 0.58)
			# Crisp outer tile bevel accent
			if (x < 6 or x >= sz - 6 or y < 6 or y >= sz - 6):
				c = c.lerp(accent.darkened(0.32), 0.35)
			img.set_pixel(x, y, c)
	return ImageTexture.create_from_image(img)

func _build_3d_world() -> void:
	_world = Node3D.new()
	add_child(_world)

	var meta: Dictionary = SaveManager.get_stage_meta(stage_id)
	var accent: Color = meta["accent"] as Color

	var env_node: WorldEnvironment = WorldEnvironment.new()
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = accent.darkened(0.90)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.40, 0.42, 0.56)
	env.ambient_light_energy = 1.10
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 1.08
	env.fog_enabled = true
	env.fog_light_color = accent.darkened(0.84)
	env.fog_density = 0.018
	env_node.environment = env
	_world.add_child(env_node)

	# Crisp 3-Point DMC3 Heavy-Metal Lighting
	var key_sun: DirectionalLight3D = DirectionalLight3D.new()
	key_sun.rotation_degrees = Vector3(-42, 30, 0)
	key_sun.light_color = Color(0.95, 0.96, 1.0)
	key_sun.light_energy = 1.55
	key_sun.shadow_enabled = true
	_world.add_child(key_sun)

	var rim_back: DirectionalLight3D = DirectionalLight3D.new()
	rim_back.rotation_degrees = Vector3(-24, -148, 0)
	rim_back.light_color = accent.lerp(Color.WHITE, 0.25)
	rim_back.light_energy = 0.85
	_world.add_child(rim_back)

	var arena_light: OmniLight3D = OmniLight3D.new()
	arena_light.position = Vector3(0, 9.2, -3.5)
	arena_light.light_color = accent
	arena_light.light_energy = 1.65
	arena_light.omni_range = 24.0
	_world.add_child(arena_light)

	# Textured Gothic Tile Floor (gives sharp motion reference & spatial depth!)
	var floor_m: MeshInstance3D = MeshInstance3D.new()
	var pm: PlaneMesh = PlaneMesh.new()
	pm.size = Vector2(24, 24)
	floor_m.mesh = pm
	var fmat: StandardMaterial3D = StandardMaterial3D.new()
	fmat.albedo_texture = _make_arena_floor_texture(accent)
	fmat.uv1_scale = Vector3(4, 4, 1)
	fmat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	fmat.roughness = 0.36
	fmat.metallic = 0.32
	floor_m.material_override = fmat
	_world.add_child(floor_m)

	# Center glowing ritual seal ring on floor
	var seal: MeshInstance3D = MeshInstance3D.new()
	var st_mesh: TorusMesh = TorusMesh.new()
	st_mesh.inner_radius = 4.6
	st_mesh.outer_radius = 4.78
	seal.mesh = st_mesh
	seal.position = Vector3(0, 0.02, 0)
	seal.scale = Vector3(1, 0.15, 1)
	var seal_mat: StandardMaterial3D = StandardMaterial3D.new()
	seal_mat.albedo_color = accent
	seal_mat.emission_enabled = true
	seal_mat.emission = accent
	seal_mat.emission_energy_multiplier = 1.4
	seal.material_override = seal_mat
	_world.add_child(seal)

	# Outer Heavy-Metal Boundary Rails
	var rail_mat: StandardMaterial3D = StandardMaterial3D.new()
	rail_mat.albedo_color = accent
	rail_mat.emission_enabled = true
	rail_mat.emission = accent
	rail_mat.emission_energy_multiplier = 1.8
	for side in [
		[Vector3(0, 0.14, -11.5), Vector3(23.4, 0.28, 0.24)],
		[Vector3(0, 0.14, 11.5), Vector3(23.4, 0.28, 0.24)],
		[Vector3(-11.5, 0.14, 0), Vector3(0.24, 0.28, 23.4)],
		[Vector3(11.5, 0.14, 0), Vector3(0.24, 0.28, 23.4)]
	]:
		var r: MeshInstance3D = MeshInstance3D.new()
		var bm: BoxMesh = BoxMesh.new()
		bm.size = side[1] as Vector3
		r.mesh = bm
		r.position = side[0] as Vector3
		r.material_override = rail_mat
		_world.add_child(r)

	# Gothic Steel Colonnade Pillars & Cross Beams around Arena
	var pil_mat: StandardMaterial3D = StandardMaterial3D.new()
	pil_mat.albedo_color = Color(0.14, 0.12, 0.20)
	pil_mat.metallic = 0.72
	pil_mat.roughness = 0.28
	var cap_mat: StandardMaterial3D = StandardMaterial3D.new()
	cap_mat.albedo_color = UITheme.GOLD.darkened(0.25)
	cap_mat.metallic = 0.85
	cap_mat.roughness = 0.22
	for px in [-10.2, 10.2]:
		for pz in [-10.2, -3.4, 3.4, 10.2]:
			var p: MeshInstance3D = MeshInstance3D.new()
			var cm: CylinderMesh = CylinderMesh.new()
			cm.top_radius = 0.36
			cm.bottom_radius = 0.50
			cm.height = 7.2
			p.mesh = cm
			p.position = Vector3(px, 3.6, pz)
			p.material_override = pil_mat
			_world.add_child(p)
			var cap: MeshInstance3D = MeshInstance3D.new()
			var cb: BoxMesh = BoxMesh.new()
			cb.size = Vector3(1.1, 0.32, 1.1)
			cap.mesh = cb
			cap.position = Vector3(px, 0.16, pz)
			cap.material_override = cap_mat
			_world.add_child(cap)
	# Dramatic gothic archway beam across north backdrop
	var arch_bar: MeshInstance3D = MeshInstance3D.new()
	var ab: BoxMesh = BoxMesh.new()
	ab.size = Vector3(22.0, 0.55, 0.65)
	arch_bar.mesh = ab
	arch_bar.position = Vector3(0, 7.2, -10.2)
	arch_bar.material_override = pil_mat
	_world.add_child(arch_bar)
	var arch_glow: MeshInstance3D = MeshInstance3D.new()
	var ag: BoxMesh = BoxMesh.new()
	ag.size = Vector3(16.0, 0.14, 0.72)
	arch_glow.mesh = ag
	arch_glow.position = Vector3(0, 6.85, -10.2)
	arch_glow.material_override = rail_mat
	_world.add_child(arch_glow)

	# Rising Heavy-Metal Ember Particles (CPUParticles3D — rock-solid on WebGL2!)
	var embers: CPUParticles3D = CPUParticles3D.new()
	embers.position = Vector3(0, 0.5, -2.0)
	embers.amount = 36
	embers.lifetime = 3.8
	embers.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	embers.emission_box_extents = Vector3(11.0, 0.5, 11.0)
	embers.direction = Vector3(0, 1, 0)
	embers.spread = 22.0
	embers.gravity = Vector3(0, 0.15, 0)
	embers.initial_velocity_min = 0.6
	embers.initial_velocity_max = 1.6
	embers.scale_amount_min = 0.6
	embers.scale_amount_max = 1.4
	var em_mesh: BoxMesh = BoxMesh.new()
	em_mesh.size = Vector3(0.06, 0.14, 0.06)
	var em_mat: StandardMaterial3D = StandardMaterial3D.new()
	em_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	em_mat.albedo_color = accent.lerp(UITheme.GOLD, 0.35)
	em_mesh.material = em_mat
	embers.mesh = em_mesh
	_world.add_child(embers)

	# Player Root + Blender 5.3 DeepSeek GLB (2K Porcelain + 5 NLA animations!)
	_player_root = Node3D.new()
	_player_root.position = player_pos
	_world.add_child(_player_root)

	var ds_scene: PackedScene = load("res://assets/models/deepseek.glb")
	if ds_scene:
		var ds_node: Node3D = ds_scene.instantiate() as Node3D
		# New deepseek.glb has DeepSeek_Root rotated -180° (faces +Z in glTF).
		# Rotate wrapper +180° so DeepSeek faces -Z (away from chase camera, into W movement!).
		ds_node.rotation_degrees.y = 180.0
		_apply_sharp_textures_and_rim(ds_node, Color(0.18, 0.90, 1.0), Color(0.98, 0.16, 0.36))
		_player_root.add_child(ds_node)
		_hero_models["deepseek"] = ds_node
		_ds_anim = _find_anim_player(ds_node)
		_configure_animations(_ds_anim)
	else:
		_hero_models["deepseek"] = _make_stylized_hero(Color(0.18, 0.90, 1.0), "blade")
		_player_root.add_child(_hero_models["deepseek"])

	for pair in [
		["gemini", Color(0.75, 0.42, 1.0), "wand"],
		["chatgpt", Color(0.95, 0.96, 1.0), "lance"],
		["claude", Color(0.96, 0.52, 0.22), "book"],
		["grok", Color(0.95, 0.20, 0.48), "guns"],
		["muse", Color(0.98, 0.82, 0.32), "harp"]
	]:
		var hm: Node3D = _make_stylized_hero(pair[1] as Color, str(pair[2]))
		hm.visible = false
		_player_root.add_child(hm)
		_hero_models[str(pair[0])] = hm

	# Dual Cross-Slash Crescent VFX (crisp energy ribbons instead of thick spinning donut)
	_slash_arc_a = _make_slash_ribbon(Color(0.18, 0.92, 1.0), 1.45, 1.80)
	_slash_arc_a.position = Vector3(0, 1.05, -0.52)
	_slash_arc_a.rotation_degrees = Vector3(14, 0, -24)
	_slash_arc_a.visible = false
	_player_root.add_child(_slash_arc_a)

	_slash_arc_b = _make_slash_ribbon(UITheme.CRIMSON_BRIGHT, 1.25, 1.62)
	_slash_arc_b.position = Vector3(0, 1.02, -0.46)
	_slash_arc_b.rotation_degrees = Vector3(-16, 40, 26)
	_slash_arc_b.visible = false
	_player_root.add_child(_slash_arc_b)

	# Glowing Shadow Dash Ring
	_dash_ring = MeshInstance3D.new()
	var dt: TorusMesh = TorusMesh.new()
	dt.inner_radius = 0.62
	dt.outer_radius = 0.84
	_dash_ring.mesh = dt
	_dash_ring.position = Vector3(0, 0.14, 0)
	_dash_ring.scale = Vector3(1.0, 0.25, 1.0)
	var dmat: StandardMaterial3D = StandardMaterial3D.new()
	dmat.albedo_color = Color(0.18, 0.90, 1.0)
	dmat.emission_enabled = true
	dmat.emission = UITheme.CYAN
	dmat.emission_energy_multiplier = 2.6
	_dash_ring.material_override = dmat
	_dash_ring.visible = false
	_player_root.add_child(_dash_ring)

	# Expanding Hit Impact Wave
	_impact_ring = MeshInstance3D.new()
	var it: TorusMesh = TorusMesh.new()
	it.inner_radius = 0.90
	it.outer_radius = 1.08
	_impact_ring.mesh = it
	_impact_ring.position = Vector3(0, 0.9, -1.2)
	_impact_ring.scale = Vector3(1.0, 0.15, 1.0)
	var imat: StandardMaterial3D = StandardMaterial3D.new()
	imat.albedo_color = UITheme.GOLD
	imat.emission_enabled = true
	imat.emission = UITheme.GOLD
	imat.emission_energy_multiplier = 2.8
	imat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_impact_ring.material_override = imat
	_impact_ring.visible = false
	_player_root.add_child(_impact_ring)

	# Soft Hero Fill Light so porcelain details stay razor sharp
	var hero_light: OmniLight3D = OmniLight3D.new()
	hero_light.position = Vector3(0.4, 2.2, 1.8)
	hero_light.light_color = Color(0.84, 0.94, 1.0)
	hero_light.light_energy = 1.75
	hero_light.omni_range = 7.5
	_player_root.add_child(hero_light)

	_cam = Camera3D.new()
	_cam.fov = 52.0
	_cam.near = 0.2
	_cam.far = 120.0
	_world.add_child(_cam)
	_cam.position = player_pos + Vector3(1.15, 2.75, 4.9)
	_cam.look_at(player_pos + Vector3(0, 1.15, -1.6))

func _make_slash_ribbon(col: Color, inner_r: float, outer_r: float) -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	var torus: TorusMesh = TorusMesh.new()
	torus.inner_radius = inner_r
	torus.outer_radius = outer_r
	torus.rings = 40
	torus.ring_segments = 10
	mi.mesh = torus
	mi.scale = Vector3(1.08, 0.08, 1.08)
	var smat: StandardMaterial3D = StandardMaterial3D.new()
	smat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	smat.albedo_color = Color(col.r, col.g, col.b, 0.92)
	smat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	smat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mi.material_override = smat
	return mi

func _configure_animations(ap: AnimationPlayer) -> void:
	if not ap:
		return
	for loop_name in ["Idle", "Run"]:
		if ap.has_animation(loop_name):
			var anim: Animation = ap.get_animation(loop_name)
			anim.loop_mode = Animation.LOOP_LINEAR
	for once_name in ["Dash", "Attack_Slash_1", "Attack_Slash_2"]:
		if ap.has_animation(once_name):
			var anim: Animation = ap.get_animation(once_name)
			anim.loop_mode = Animation.LOOP_NONE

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

func _apply_sharp_textures_and_rim(node: Node, rim_c: Color, accent_c: Color) -> void:
	var rim_shader: Shader = load("res://shaders/metal_cel_rim.gdshader")
	var body_rim: ShaderMaterial = null
	var face_rim: ShaderMaterial = null
	if rim_shader:
		body_rim = ShaderMaterial.new()
		body_rim.shader = rim_shader
		body_rim.set_shader_parameter("rim_color", rim_c)
		body_rim.set_shader_parameter("metal_accent", accent_c)
		body_rim.set_shader_parameter("rim_power", 3.6)
		body_rim.set_shader_parameter("rim_intensity", 0.58)
		face_rim = ShaderMaterial.new()
		face_rim.shader = rim_shader
		face_rim.set_shader_parameter("rim_color", rim_c)
		face_rim.set_shader_parameter("metal_accent", Color(0.95, 0.72, 0.80))
		face_rim.set_shader_parameter("rim_power", 4.6)
		face_rim.set_shader_parameter("rim_intensity", 0.22)
	var stack: Array[Node] = [node]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D:
			var mi: MeshInstance3D = cur
			var is_face: bool = mi.name.to_lower().find("face") >= 0
			if mi.mesh:
				for si in range(mi.mesh.get_surface_count()):
					var base_m: Material = mi.get_active_material(si)
					if base_m:
						var dup: Material = base_m.duplicate()
						if dup is BaseMaterial3D:
							(dup as BaseMaterial3D).texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
						if body_rim:
							dup.next_pass = face_rim if is_face else body_rim
						mi.set_surface_override_material(si, dup)
		for ch in cur.get_children():
			stack.append(ch)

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

	for i in range(3):
		var is_angel: bool = (i % 2 == 1)
		var pos: Vector3 = Vector3(-5.0 + i * 5.0, 0, -2.4 - (1.4 if i == 1 else 0.0))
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
		for pair in [["Trump", Vector3(-2.6, 0, -6.5), Color(0.98, 0.22, 0.26)], ["JD Vance", Vector3(2.6, 0, -6.5), Color(0.24, 0.42, 0.96)]]:
			var bpos: Vector3 = pair[1] as Vector3
			var bcol: Color = pair[2] as Color
			var bi: Dictionary = _make_enemy_mesh(bcol, true, false)
			var bm: Node3D = bi["root"] as Node3D
			bm.position = bpos
			_world.add_child(bm)
			enemies.append({
				"node": bm, "mat": bi["mat"], "base_col": bcol, "name": str(pair[0]),
				"pos": bpos, "vel_y": 0.0, "knock_vel": Vector3.ZERO,
				"hp": 260, "max_hp": 260, "atk": 16, "spd": 3.4, "boss": true, "radius": 1.25, "cd": 1.1,
				"hit_flash": 0.0
			})
	else:
		var bpos: Vector3 = Vector3(0, 0, -6.8)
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
			"boss": true, "radius": 1.25, "cd": 1.75, "hit_flash": 0.0
		})

func _make_enemy_mesh(col: Color, is_boss: bool, halo: bool) -> Dictionary:
	# Sleek Gothic Mecha-Angel / Demon Knight silhouette (tapered armor plates + glowing visor + blade wings)
	var g: Node3D = Node3D.new()
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = col.darkened(0.42)
	mat.emission_enabled = true
	mat.emission = col * 0.25
	mat.roughness = 0.26
	mat.metallic = 0.78

	var glow_mat: StandardMaterial3D = StandardMaterial3D.new()
	glow_mat.albedo_color = col.lightened(0.25)
	glow_mat.emission_enabled = true
	glow_mat.emission = col
	glow_mat.emission_energy_multiplier = 2.0

	var dark_mat: StandardMaterial3D = StandardMaterial3D.new()
	dark_mat.albedo_color = Color(0.08, 0.07, 0.12)
	dark_mat.metallic = 0.85
	dark_mat.roughness = 0.24

	var sc: float = 1.38 if is_boss else 1.0

	# Armored Legs (floating mecha stance)
	for lx in [-0.18, 0.18]:
		var leg: MeshInstance3D = MeshInstance3D.new()
		var lm: CylinderMesh = CylinderMesh.new()
		lm.top_radius = 0.11 * sc
		lm.bottom_radius = 0.06 * sc
		lm.height = 0.78 * sc
		leg.mesh = lm
		leg.position = Vector3(lx * sc, 0.42 * sc, 0)
		leg.material_override = dark_mat
		g.add_child(leg)

	# Tapered Torso Breastplate
	var torso: MeshInstance3D = MeshInstance3D.new()
	var tm_c: CylinderMesh = CylinderMesh.new()
	tm_c.top_radius = 0.34 * sc
	tm_c.bottom_radius = 0.18 * sc
	tm_c.height = 0.76 * sc
	tm_c.radial_segments = 6
	torso.mesh = tm_c
	torso.position = Vector3(0, 1.16 * sc, 0)
	torso.material_override = mat
	g.add_child(torso)

	# Glowing Core Diamond on Chest
	var core: MeshInstance3D = MeshInstance3D.new()
	var cb: BoxMesh = BoxMesh.new()
	cb.size = Vector3(0.18 * sc, 0.22 * sc, 0.12 * sc)
	core.mesh = cb
	core.position = Vector3(0, 1.24 * sc, 0.25 * sc)
	core.rotation_degrees = Vector3(0, 0, 45)
	core.material_override = glow_mat
	g.add_child(core)

	# Angular Helm + Glowing Visor Eye Strip
	var head: MeshInstance3D = MeshInstance3D.new()
	var hm: PrismMesh = PrismMesh.new()
	hm.size = Vector3(0.36 * sc, 0.38 * sc, 0.36 * sc)
	head.mesh = hm
	head.position = Vector3(0, 1.72 * sc, 0)
	head.rotation_degrees = Vector3(180, 0, 0)
	head.material_override = dark_mat
	g.add_child(head)

	var visor: MeshInstance3D = MeshInstance3D.new()
	var vb: BoxMesh = BoxMesh.new()
	vb.size = Vector3(0.28 * sc, 0.06 * sc, 0.16 * sc)
	visor.mesh = vb
	visor.position = Vector3(0, 1.74 * sc, 0.14 * sc)
	visor.material_override = glow_mat
	g.add_child(visor)

	# Sharp Swept Shoulder Pauldrons & Floating Blade Wings
	for sx in [-1.0, 1.0]:
		var pauldron: MeshInstance3D = MeshInstance3D.new()
		var pb: BoxMesh = BoxMesh.new()
		pb.size = Vector3(0.34 * sc, 0.12 * sc, 0.34 * sc)
		pauldron.mesh = pb
		pauldron.position = Vector3(sx * 0.44 * sc, 1.44 * sc, 0)
		pauldron.rotation_degrees = Vector3(0, 0, sx * -28.0)
		pauldron.material_override = mat
		g.add_child(pauldron)

		var wing: MeshInstance3D = MeshInstance3D.new()
		var wb: BoxMesh = BoxMesh.new()
		wb.size = Vector3(0.10 * sc, (0.95 if is_boss else 0.58) * sc, 0.22 * sc)
		wing.mesh = wb
		wing.position = Vector3(sx * (0.62 if is_boss else 0.46) * sc, 1.56 * sc, -0.24 * sc)
		wing.rotation_degrees = Vector3(14, sx * 22, sx * -32)
		wing.material_override = glow_mat
		g.add_child(wing)

	if halo or is_boss:
		var ring: MeshInstance3D = MeshInstance3D.new()
		var tm: TorusMesh = TorusMesh.new()
		tm.inner_radius = 0.44 * sc
		tm.outer_radius = 0.50 * sc
		ring.mesh = tm
		ring.position.y = 2.08 * sc
		var rmat: StandardMaterial3D = StandardMaterial3D.new()
		rmat.albedo_color = UITheme.GOLD
		rmat.emission_enabled = true
		rmat.emission = UITheme.GOLD
		rmat.emission_energy_multiplier = 2.0
		ring.material_override = rmat
		g.add_child(ring)

	return {"root": g, "mat": mat}

func _build_hud() -> void:
	_hud_layer = CanvasLayer.new()
	_hud_layer.layer = 10
	add_child(_hud_layer)

	var root: Control = Control.new()
	root.theme = UITheme.create_theme()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_layer.add_child(root)

	# Projected floating mini-HP bars layer behind main HUD
	_enemy_bar_layer = Control.new()
	_enemy_bar_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_enemy_bar_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_enemy_bar_layer)

	# TOP-LEFT: DMC3 Metallic Sword-Hilt HP & Devil Gauge
	_vital_bar = GothicDraw.VitalBar.new()
	_vital_bar.position = Vector2(18, 12)
	_vital_bar.size = Vector2(468, 82)
	_vital_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_vital_bar)

	# Stage tag compact pill beneath VitalBar
	_stage_lbl = Label.new()
	_stage_lbl.position = Vector2(82, 92)
	_stage_lbl.add_theme_font_size_override("font_size", 12)
	_stage_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	UITheme.apply_crisp_outline(_stage_lbl, 2)
	root.add_child(_stage_lbl)

	# TOP-CENTER: Boss Health Bar (visible while boss alive)
	_boss_bar_wrap = Control.new()
	_boss_bar_wrap.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_boss_bar_wrap.offset_left = 468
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
	b_sb.bg_color = Color(0.08, 0.02, 0.06, 0.92)
	b_sb.border_color = UITheme.GOLD
	b_sb.set_border_width_all(1)
	b_bg.add_theme_stylebox_override("panel", b_sb)
	_boss_bar_wrap.add_child(b_bg)

	_boss_ghost = ColorRect.new()
	_boss_ghost.color = Color(0.99, 0.85, 0.42, 0.80)
	_boss_ghost.set_anchors_preset(Control.PRESET_FULL_RECT)
	_boss_ghost.offset_left = 2; _boss_ghost.offset_top = 2; _boss_ghost.offset_right = -2; _boss_ghost.offset_bottom = -2
	b_bg.add_child(_boss_ghost)

	_boss_fill = ColorRect.new()
	_boss_fill.color = UITheme.CRIMSON
	_boss_fill.set_anchors_preset(Control.PRESET_FULL_RECT)
	_boss_fill.offset_left = 2; _boss_fill.offset_top = 2; _boss_fill.offset_right = -2; _boss_fill.offset_bottom = -2
	b_bg.add_child(_boss_fill)

	# TOP-RIGHT: Dynamic Glowing DMC3 Style Rank Emblem (D -> SSS)
	_style_emblem = GothicDraw.StyleEmblem.new()
	_style_emblem.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_style_emblem.offset_left = -280
	_style_emblem.offset_right = -12
	_style_emblem.offset_top = 8
	_style_emblem.offset_bottom = 178
	_style_emblem.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_style_emblem)

	# Utility Buttons (top-right edge above/below style)
	var util_h: HBoxContainer = HBoxContainer.new()
	util_h.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	util_h.offset_left = -200
	util_h.offset_right = -18
	util_h.offset_top = 180
	util_h.offset_bottom = 214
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

	# BOTTOM-RIGHT: Dual-Diamond Tag Team & Weapon Indicator
	_tag_card = GothicDraw.TagWeaponCard.new()
	_tag_card.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_tag_card.offset_left = -336
	_tag_card.offset_right = -18
	_tag_card.offset_top = -94
	_tag_card.offset_bottom = -16
	_tag_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(_tag_card)

	# BOTTOM-LEFT: Sleek Minimal Gothic Combat Action Strip (backed by subtle dark pill for crisp readability)
	var bot_strip: PanelContainer = PanelContainer.new()
	bot_strip.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	bot_strip.offset_left = 18
	bot_strip.offset_right = 768
	bot_strip.offset_top = -84
	bot_strip.offset_bottom = -12
	bot_strip.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.04, 0.02, 0.075, 0.80), UITheme.CRIMSON_DIM, 2, 8))
	root.add_child(bot_strip)

	var bot_v: VBoxContainer = VBoxContainer.new()
	bot_v.add_theme_constant_override("separation", 5)
	bot_strip.add_child(bot_v)

	var bh: HBoxContainer = HBoxContainer.new()
	bh.add_theme_constant_override("separation", 8)
	bot_v.add_child(bh)

	var b_l: Button = Button.new()
	b_l.text = I18n.t("btn_light")
	UITheme.style_button(b_l, UITheme.CYAN, true, 0.08)
	b_l.pressed.connect(func(): _request_action("attack"))
	bh.add_child(b_l)

	var b_h: Button = Button.new()
	b_h.text = I18n.t("btn_heavy")
	UITheme.style_button(b_h, UITheme.CRIMSON, true, 0.08)
	b_h.pressed.connect(func(): _request_action("heavy"))
	bh.add_child(b_h)

	var b_j: Button = Button.new()
	b_j.text = I18n.t("btn_jump")
	UITheme.style_button(b_j, UITheme.GOLD, false, 0.08)
	b_j.pressed.connect(func(): _request_action("air"))
	bh.add_child(b_j)

	var b_d: Button = Button.new()
	b_d.text = I18n.t("btn_dash")
	UITheme.style_button(b_d, UITheme.CYAN, false, 0.08)
	b_d.pressed.connect(func(): _request_action("dash"))
	bh.add_child(b_d)

	_tag_btn = Button.new()
	_tag_btn.text = I18n.t("btn_tag")
	_tag_btn.disabled = tag_secondary == ""
	UITheme.style_button(_tag_btn, UITheme.GOLD, tag_secondary != "", 0.08)
	_tag_btn.pressed.connect(_do_tag_switch)
	bh.add_child(_tag_btn)

	var hint: Label = Label.new()
	hint.text = I18n.t("combat_controls")
	hint.add_theme_font_size_override("font_size", 11)
	hint.add_theme_color_override("font_color", Color(0.84, 0.80, 0.92, 0.88))
	UITheme.apply_crisp_outline(hint, 2)
	bot_v.add_child(hint)

	# RESULT OVERLAY (Centered Gothic Banner)
	_result_panel = PanelContainer.new()
	_result_panel.visible = false
	_result_panel.set_anchors_preset(Control.PRESET_CENTER)
	_result_panel.offset_left = -310
	_result_panel.offset_right = 310
	_result_panel.offset_top = -145
	_result_panel.offset_bottom = 145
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

func _get_input_dir() -> Vector3:
	var inp: Vector3 = Vector3.ZERO
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
		inp.z -= 1.0
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
		inp.z += 1.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		inp.x -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		inp.x += 1.0
	return inp.normalized() if inp.length_squared() > 0.01 else Vector3.ZERO

func _find_soft_lock_dir(max_dist: float = 6.2) -> Vector3:
	var best_d: float = max_dist
	var best_dir: Vector3 = Vector3.ZERO
	for e in enemies:
		var ep: Vector3 = e["pos"]
		var diff: Vector3 = ep - player_pos
		diff.y = 0.0
		var d: float = diff.length()
		if d > 0.05 and d < best_d:
			best_d = d
			best_dir = diff.normalized()
	return best_dir

func _request_action(action: String) -> void:
	if stage_over:
		return
	# Dash Cancel works IMMEDIATELY during ANY attack recovery or active frame!
	if action == "dash":
		if dash_cd <= 0.0:
			_start_dash()
		else:
			_buffered_action = "dash"
			_buffer_timer = 0.25
		return

	if _state == ActionState.LOCOMOTION:
		_execute_action(action)
	elif _state_timer >= _cancel_at:
		_execute_action(action)
	else:
		_buffered_action = action
		_buffer_timer = 0.36

func _execute_action(action: String) -> void:
	_buffered_action = ""
	_buffer_timer = 0.0
	var inp: Vector3 = _get_input_dir()
	var aim: Vector3 = inp if inp.length_squared() > 0.01 else _find_soft_lock_dir()
	if aim.length_squared() > 0.01:
		player_yaw = atan2(-aim.x, -aim.z)
	var fwd: Vector3 = Vector3(-sin(player_yaw), 0, -cos(player_yaw))

	if action == "attack":
		if _state == ActionState.ATTACK_1 or combo_step == 1:
			# Combo Slash 2 — Reverse-grip cross slash!
			_state = ActionState.ATTACK_2
			combo_step = 2
			_state_timer = 0.0
			_hit_at = 0.14
			_cancel_at = 0.24
			_move_cancel_at = 0.42
			_state_dur = 0.62
			_hit_pending = true
			attack_lunge_vel = fwd * 7.8
			_pending_attack = {"reach": 4.2, "dmg": 44, "launch": false, "knock": 2.4, "kind": "light_2", "style": 18.0}
			slash_vfx_timer = 0.22
			_slash_arc_b.rotation_degrees = Vector3(-12, 32, 28)
			AudioSynth.play("slash2")
			_play_ds_anim("Attack_Slash_2", 0.06, 1.85, true)
		else:
			# Combo Slash 1 — Fast diagonal opening slash!
			_state = ActionState.ATTACK_1
			combo_step = 1
			_state_timer = 0.0
			_hit_at = 0.11
			_cancel_at = 0.20
			_move_cancel_at = 0.38
			_state_dur = 0.56
			_hit_pending = true
			attack_lunge_vel = fwd * 6.4
			_pending_attack = {"reach": 3.9, "dmg": 34, "launch": false, "knock": 1.6, "kind": "light_1", "style": 15.0}
			slash_vfx_timer = 0.20
			_slash_arc_a.rotation_degrees = Vector3(14, -10, -24)
			AudioSynth.play("slash")
			_play_ds_anim("Attack_Slash_1", 0.05, 1.85, true)
	elif action == "heavy":
		_state = ActionState.HEAVY
		combo_step = 0
		_state_timer = 0.0
		_hit_at = 0.16
		_cancel_at = 0.34
		_move_cancel_at = 0.48
		_state_dur = 0.68
		_hit_pending = true
		attack_lunge_vel = fwd * 9.2
		_pending_attack = {"reach": 4.8, "dmg": 60, "launch": true, "knock": 3.6, "kind": "heavy", "style": 26.0}
		slash_vfx_timer = 0.28
		impact_vfx_timer = 0.26
		shake_timer = 0.12
		AudioSynth.play("heavy")
		_play_ds_anim("Attack_Slash_2", 0.05, 1.60, true)
	elif action == "air":
		if player_pos.y <= 0.05:
			player_vel_y = 9.2
		_state = ActionState.AIR_SLASH
		combo_step = 0
		_state_timer = 0.0
		_hit_at = 0.10
		_cancel_at = 0.24
		_move_cancel_at = 0.40
		_state_dur = 0.52
		_hit_pending = true
		attack_lunge_vel = fwd * 5.2
		_pending_attack = {"reach": 4.4, "dmg": 44, "launch": true, "knock": 2.2, "kind": "aerial", "style": 24.0}
		slash_vfx_timer = 0.24
		AudioSynth.play("slash")
		_play_ds_anim("Attack_Slash_1", 0.06, 1.95, true)

func _start_dash() -> void:
	_buffered_action = ""
	_buffer_timer = 0.0
	var inp: Vector3 = _get_input_dir()
	if inp.length_squared() > 0.01:
		dash_dir = inp
		player_yaw = atan2(-inp.x, -inp.z)
	else:
		dash_dir = Vector3(-sin(player_yaw), 0, -cos(player_yaw))
	_state = ActionState.DASH
	_state_timer = 0.0
	_cancel_at = 0.14
	_move_cancel_at = 0.22
	_state_dur = 0.26
	_hit_pending = false
	attack_lunge_vel = Vector3.ZERO
	dash_cd = 0.36
	dash_invuln = 0.32
	combo_step = 0
	AudioSynth.play("dash")
	_play_ds_anim("Dash", 0.04, 2.0, true)
	_add_style("dash", 8.0, false)

func _process(delta: float) -> void:
	if hitstop_timer > 0.0:
		hitstop_timer = maxf(0.0, hitstop_timer - delta)
		_update_camera(delta)
		return

	dash_cd = maxf(0.0, dash_cd - delta)
	dash_invuln = maxf(0.0, dash_invuln - delta)
	hurt_invuln = maxf(0.0, hurt_invuln - delta)
	slash_vfx_timer = maxf(0.0, slash_vfx_timer - delta)
	impact_vfx_timer = maxf(0.0, impact_vfx_timer - delta)
	shake_timer = maxf(0.0, shake_timer - delta)
	if _buffer_timer > 0.0:
		_buffer_timer -= delta
		if _buffer_timer <= 0.0:
			_buffered_action = ""

	# Animated Dual Slash Arcs & Impact Wave
	if _slash_arc_a:
		_slash_arc_a.visible = slash_vfx_timer > 0.0 and (_state == ActionState.ATTACK_1 or _state == ActionState.AIR_SLASH or _state == ActionState.HEAVY)
		if _slash_arc_a.visible:
			_slash_arc_a.rotation_degrees.y += delta * 760.0
	if _slash_arc_b:
		_slash_arc_b.visible = slash_vfx_timer > 0.0 and (_state == ActionState.ATTACK_2 or _state == ActionState.HEAVY)
		if _slash_arc_b.visible:
			_slash_arc_b.rotation_degrees.y -= delta * 780.0
	if _dash_ring:
		_dash_ring.visible = dash_invuln > 0.0
		if _dash_ring.visible:
			_dash_ring.rotation_degrees.y += delta * 420.0
	if _impact_ring:
		_impact_ring.visible = impact_vfx_timer > 0.0
		if _impact_ring.visible:
			var sc: float = 1.0 + (0.26 - impact_vfx_timer) * 6.5
			_impact_ring.scale = Vector3(sc, 0.14, sc)

	# Style Rank gradual decay
	if style_points > 0.0 and not stage_over:
		style_points = maxf(0.0, style_points - 3.6 * delta)
		_recalc_style_rank(false)

	if not stage_over:
		var inp: Vector3 = _get_input_dir()
		var moving: bool = inp.length_squared() > 0.01

		if _state == ActionState.DASH:
			_state_timer += delta
			var dash_spd: float = lerpf(19.5, 8.5, clampf(_state_timer / maxf(0.01, _state_dur), 0.0, 1.0))
			player_pos += dash_dir * dash_spd * delta
			if _buffered_action != "" and _state_timer >= _cancel_at:
				_execute_action(_buffered_action)
			elif _state_timer >= _state_dur:
				_state = ActionState.LOCOMOTION
		elif _state != ActionState.LOCOMOTION:
			_state_timer += delta
			player_pos += attack_lunge_vel * delta
			attack_lunge_vel = attack_lunge_vel.move_toward(Vector3.ZERO, delta * 34.0)

			if _hit_pending and _state_timer >= _hit_at:
				_hit_pending = false
				_strike_enemies(
					float(_pending_attack["reach"]),
					int(_pending_attack["dmg"]),
					bool(_pending_attack["launch"]),
					float(_pending_attack["knock"]),
					str(_pending_attack["kind"]),
					float(_pending_attack["style"])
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
				player_pos += inp * 7.8 * delta
				var target_yaw: float = atan2(-inp.x, -inp.z)
				player_yaw = lerp_angle(player_yaw, target_yaw, minf(1.0, delta * 15.0))
				_play_ds_anim("Run", 0.12, 1.25, false)
			else:
				_play_ds_anim("Idle", 0.16, 1.0, false)

		player_pos.x = clampf(player_pos.x, -10.5, 10.5)
		player_pos.z = clampf(player_pos.z, -10.5, 10.5)

		if player_pos.y > 0.0 or player_vel_y > 0.0:
			player_vel_y -= 23.0 * delta
			player_pos.y = maxf(0.0, player_pos.y + player_vel_y * delta)
			if player_pos.y <= 0.0:
				player_vel_y = 0.0

		_player_root.position = player_pos
		_player_root.rotation.y = player_yaw
		_update_enemies(delta)

	_update_camera(delta)
	_update_hud()
	_sync_accum += delta
	if _sync_accum >= 0.20:
		_sync_accum = 0.0
		_sync_debug()

func _update_camera(delta: float) -> void:
	if not _cam:
		return
	var target_cam: Vector3 = player_pos + Vector3(0.95, 2.75, 4.95)
	if shake_timer > 0.0:
		target_cam += Vector3(randf_range(-0.18, 0.18), randf_range(-0.12, 0.12), 0.0)
	_cam.position = _cam.position.lerp(target_cam, minf(1.0, delta * 8.2))
	_cam.look_at(player_pos + Vector3(0.0, 1.18, -1.6))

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

	# Boss bar updates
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

	# Projected floating mini-HP bars for non-boss enemies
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

func _unhandled_input(event: InputEvent) -> void:
	if stage_over:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_J:
			_request_action("attack")
		elif event.keycode == KEY_K:
			_request_action("heavy")
		elif event.keycode == KEY_SPACE:
			_request_action("air")
		elif event.keycode == KEY_SHIFT or event.keycode == KEY_L:
			_request_action("dash")
		elif event.keycode == KEY_TAB or event.keycode == KEY_C:
			_do_tag_switch()
	elif event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_LEFT:
			_request_action("attack")
		elif event.button_index == MOUSE_BUTTON_RIGHT:
			_request_action("heavy")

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
		if _style_emblem:
			_style_emblem.trigger_rank_pop(true)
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
	slash_vfx_timer = 0.28
	impact_vfx_timer = 0.22
	_strike_enemies(4.8, 38, true, 3.0, "tag_swap", 24.0)
	_sync_debug()

func _strike_enemies(reach: float, dmg: int, launch: bool, knock: float, move_kind: String, style_gain: float) -> void:
	var hit_any: bool = false
	for i in range(enemies.size() - 1, -1, -1):
		var e: Dictionary = enemies[i]
		var epos: Vector3 = e["pos"]
		var diff: Vector3 = epos - player_pos
		diff.y = 0.0
		if diff.length() <= reach + float(e["radius"]):
			hit_any = true
			e["hp"] = int(e["hp"]) - dmg
			e["hit_flash"] = 0.14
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
		hitstop_timer = 0.042 if launch else 0.024
		shake_timer = maxf(shake_timer, 0.10 if launch else 0.05)
		impact_vfx_timer = maxf(impact_vfx_timer, 0.18)
		_add_style(move_kind, style_gain, true)
		_sync_debug()
	if enemies.is_empty() and not stage_over:
		_finish_stage(true)

func _update_enemies(delta: float) -> void:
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
			mat.albedo_color = Color.WHITE if hf > 0.04 else bc.darkened(0.42)
			mat.emission = Color(1.0, 0.92, 0.72) if hf > 0.04 else bc * 0.25
			mat.emission_energy_multiplier = 2.6 if hf > 0.04 else 1.0

		var to_p: Vector3 = player_pos - epos
		to_p.y = 0.0
		var d: float = to_p.length()
		var min_sep: float = float(e["radius"]) + 1.05
		if d > min_sep + 0.35:
			epos += to_p.normalized() * float(e["spd"]) * delta
		elif d < min_sep:
			var push_dir: Vector3 = (-to_p.normalized()) if d > 0.001 else Vector3(0, 0, -1)
			epos += push_dir * (min_sep - d)

		epos.x = clampf(epos.x, -10.5, 10.5)
		epos.z = clampf(epos.z, -10.5, 10.5)

		var vy: float = float(e["vel_y"])
		if epos.y > 0.0 or vy > 0.0:
			vy -= 20.0 * delta
			epos.y = maxf(0.0, epos.y + vy * delta)
			if epos.y <= 0.0:
				vy = 0.0
		e["vel_y"] = vy
		e["pos"] = epos
		(e["node"] as Node3D).position = epos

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
	var payload: Dictionary = {
		"stageId": stage_id,
		"activeChar": active_char_id,
		"styleRank": STYLE_TIERS[style_rank_idx],
		"comboHits": combo_hits,
		"maxComboHits": max_combo_hits,
		"enemiesLeft": enemies.size(),
		"playerHp": player_hp,
		"dtGauge": int(dt_gauge),
		"playerPos": [snappedf(player_pos.x, 0.01), snappedf(player_pos.y, 0.01), snappedf(player_pos.z, 0.01)],
		"playerYawDeg": snappedf(rad_to_deg(player_yaw), 0.1),
		"animName": _last_anim_played,
		"actionState": _state
	}
	for k in extra.keys():
		payload[k] = extra[k]
	SaveManager.sync_web_debug(payload)
