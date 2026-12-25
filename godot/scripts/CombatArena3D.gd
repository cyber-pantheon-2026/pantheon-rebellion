extends Control

signal combat_exited()

var stage_id: String = "plaza"

# 3D Scene Nodes
var _world: Node3D = null
var _cam: Camera3D = null
var _player_root: Node3D = null
var _hero_models: Dictionary = {} # char_id -> Node3D
var _ds_anim: AnimationPlayer = null
var _slash_arc: MeshInstance3D = null
var _dash_ring: MeshInstance3D = null

# Combat Physics & DMC3 State
var active_char_id: String = "deepseek"
var tag_primary: String = "deepseek"
var tag_secondary: String = ""
var player_pos: Vector3 = Vector3(0, 0, 5.5)
var player_vel_y: float = 0.0
var player_yaw: float = 0.0
var player_hp: int = 160
var player_max_hp: int = 160
var atk_cd: float = 0.0
var atk_anim_timer: float = 0.0
var combo_step: int = 0
var dash_cd: float = 0.0
var dash_invuln: float = 0.0
var slash_vfx_timer: float = 0.0
var shake_timer: float = 0.0

# DMC3 Style Rank System (D -> C -> B -> A -> S -> SS -> SSS)
const STYLE_TIERS: Array[String] = ["D", "C", "B", "A", "S", "SS", "SSS"]
const STYLE_NAMES: Dictionary = {
	"D": "D · DISMAL",
	"C": "C · CRAZY!",
	"B": "B · BADASS!",
	"A": "A · APOCALYPTIC!",
	"S": "S · SAVAGE!!",
	"SS": "SS · SICK SKILLS!!",
	"SSS": "SSS · SMOKIN' SEXY STYLE!!!"
}
var style_points: float = 0.0
var style_rank_idx: int = 0
var peak_rank_idx: int = 0
var combo_hits: int = 0
var last_move_kind: String = ""
var orbs_earned: int = 0
var stage_over: bool = false

# 3D Enemies
var enemies: Array = [] # [{node, pos, vel_y, hp, max_hp, atk, spd, boss, radius, cd, hit_flash}]

# HUD Controls
var _hp_lbl: Label = null
var _style_lbl: Label = null
var _combo_lbl: Label = null
var _boss_lbl: Label = null
var _tag_btn: Button = null
var _result_panel: PanelContainer = null
var _result_lbl: Label = null

func _ready() -> void:
	var s: Dictionary = SaveManager.get_slot()
	tag_primary = str(s["tag_primary"])
	tag_secondary = str(s["tag_secondary"])
	active_char_id = tag_primary

	_build_3d_world()
	_build_hud()
	_spawn_stage_enemies()
	_refresh_active_hero_model()
	SaveManager.sync_web_debug({
		"stageId": stage_id,
		"activeChar": active_char_id,
		"styleRank": STYLE_TIERS[style_rank_idx],
		"enemiesLeft": enemies.size()
	})

func _build_3d_world() -> void:
	var vp_cont: SubViewportContainer = SubViewportContainer.new()
	vp_cont.set_anchors_preset(Control.PRESET_FULL_RECT)
	vp_cont.stretch = true
	add_child(vp_cont)

	var vp: SubViewport = SubViewport.new()
	vp.size = Vector2i(1280, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp_cont.add_child(vp)

	_world = Node3D.new()
	vp.add_child(_world)

	var meta: Dictionary = SaveManager.get_stage_meta(stage_id)
	var accent: Color = meta["accent"] as Color

	var env_node: WorldEnvironment = WorldEnvironment.new()
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = accent.darkened(0.88)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.36, 0.38, 0.50)
	env.ambient_light_energy = 1.05
	env_node.environment = env
	_world.add_child(env_node)

	var sun: DirectionalLight3D = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48, 32, 0)
	sun.light_energy = 1.45
	_world.add_child(sun)

	var accent_light: OmniLight3D = OmniLight3D.new()
	accent_light.position = Vector3(0, 6.5, -2.0)
	accent_light.light_color = accent
	accent_light.light_energy = 3.5
	accent_light.omni_range = 26.0
	_world.add_child(accent_light)

	# Heavy-Metal Gothic Arena Floor + Neon Boundary Rails
	var floor_m: MeshInstance3D = MeshInstance3D.new()
	var pm: PlaneMesh = PlaneMesh.new()
	pm.size = Vector2(24, 24)
	floor_m.mesh = pm
	var fmat: StandardMaterial3D = StandardMaterial3D.new()
	fmat.albedo_color = Color(0.085, 0.07, 0.125)
	fmat.roughness = 0.34
	fmat.metallic = 0.28
	floor_m.material_override = fmat
	_world.add_child(floor_m)

	var rail_mat: StandardMaterial3D = StandardMaterial3D.new()
	rail_mat.albedo_color = accent
	rail_mat.emission_enabled = true
	rail_mat.emission = accent
	rail_mat.emission_energy_multiplier = 1.6
	for side in [
		[Vector3(0, 0.12, -11.5), Vector3(23.2, 0.24, 0.22)],
		[Vector3(0, 0.12, 11.5), Vector3(23.2, 0.24, 0.22)],
		[Vector3(-11.5, 0.12, 0), Vector3(0.22, 0.24, 23.2)],
		[Vector3(11.5, 0.12, 0), Vector3(0.22, 0.24, 23.2)]
	]:
		var r: MeshInstance3D = MeshInstance3D.new()
		var bm: BoxMesh = BoxMesh.new()
		bm.size = side[1] as Vector3
		r.mesh = bm
		r.position = side[0] as Vector3
		r.material_override = rail_mat
		_world.add_child(r)

	# Gothic Steel Pillars in 4 corners
	var pil_mat: StandardMaterial3D = StandardMaterial3D.new()
	pil_mat.albedo_color = Color(0.16, 0.14, 0.22)
	pil_mat.metallic = 0.65
	pil_mat.roughness = 0.3
	for px in [-9.5, 9.5]:
		for pz in [-9.5, 9.5]:
			var p: MeshInstance3D = MeshInstance3D.new()
			var cm: CylinderMesh = CylinderMesh.new()
			cm.top_radius = 0.45; cm.bottom_radius = 0.6; cm.height = 6.0
			p.mesh = cm
			p.position = Vector3(px, 3.0, pz)
			p.material_override = pil_mat
			_world.add_child(p)

	# Player Root + Real Blender 5.3 DeepSeek GLB + Stylized Placeholder Tag-Team Heroes
	_player_root = Node3D.new()
	_player_root.position = player_pos
	_world.add_child(_player_root)

	var ds_scene: PackedScene = load("res://assets/models/deepseek.glb")
	if ds_scene:
		var ds_node: Node3D = ds_scene.instantiate() as Node3D
		ds_node.rotation_degrees.y = 180.0 # Face forward (-Z)
		_apply_metal_rim(ds_node, Color(0.18, 0.88, 1.0), Color(1.0, 0.18, 0.36))
		_player_root.add_child(ds_node)
		_hero_models["deepseek"] = ds_node
		_ds_anim = _find_anim_player(ds_node)
		if _ds_anim and _ds_anim.has_animation("Idle"):
			_ds_anim.play("Idle")
	else:
		_hero_models["deepseek"] = _make_stylized_hero(Color(0.18, 0.88, 1.0), "blade")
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

	# Glowing 3D Slash Crescent Mesh
	_slash_arc = MeshInstance3D.new()
	var torus: TorusMesh = TorusMesh.new()
	torus.inner_radius = 1.15; torus.outer_radius = 1.85
	_slash_arc.mesh = torus
	_slash_arc.position = Vector3(0, 1.05, -0.55)
	_slash_arc.scale = Vector3(1.1, 0.14, 1.1)
	var smat: StandardMaterial3D = StandardMaterial3D.new()
	smat.albedo_color = Color(0.18, 0.92, 1.0)
	smat.emission_enabled = true
	smat.emission = Color(0.18, 0.92, 1.0)
	smat.emission_energy_multiplier = 2.6
	_slash_arc.material_override = smat
	_slash_arc.visible = false
	_player_root.add_child(_slash_arc)

	# Glowing Shadow Dash Ring
	_dash_ring = MeshInstance3D.new()
	var dt: TorusMesh = TorusMesh.new()
	dt.inner_radius = 0.65; dt.outer_radius = 0.92
	_dash_ring.mesh = dt
	_dash_ring.position = Vector3(0, 0.12, 0)
	var dmat: StandardMaterial3D = StandardMaterial3D.new()
	dmat.albedo_color = UITheme.CRIMSON
	dmat.emission_enabled = true
	dmat.emission = UITheme.CRIMSON
	dmat.emission_energy_multiplier = 2.4
	_dash_ring.material_override = dmat
	_dash_ring.visible = false
	_player_root.add_child(_dash_ring)

	# Hero Rim Fill Light so Blender 5.3 DeepSeek pops in dark heavy-metal arena
	var hero_light: OmniLight3D = OmniLight3D.new()
	hero_light.position = Vector3(0, 2.2, 1.6)
	hero_light.light_color = Color(0.75, 0.92, 1.0)
	hero_light.light_energy = 2.2
	hero_light.omni_range = 8.0
	_player_root.add_child(hero_light)

	_cam = Camera3D.new()
	_world.add_child(_cam)
	_cam.position = player_pos + Vector3(1.6, 3.0, 5.2)
	_cam.look_at(player_pos + Vector3(0, 1.15, -1.4))

func _make_stylized_hero(col: Color, weapon_kind: String) -> Node3D:
	var g: Node3D = Node3D.new()
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = col
	mat.roughness = 0.25
	mat.metallic = 0.4
	var body: MeshInstance3D = MeshInstance3D.new()
	var cm: CapsuleMesh = CapsuleMesh.new()
	cm.radius = 0.28; cm.height = 1.25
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

func _apply_metal_rim(node: Node, rim_c: Color, accent_c: Color) -> void:
	var rim_shader: Shader = load("res://shaders/metal_cel_rim.gdshader")
	if not rim_shader:
		return
	var rim_mat: ShaderMaterial = ShaderMaterial.new()
	rim_mat.shader = rim_shader
	rim_mat.set_shader_parameter("rim_color", rim_c)
	rim_mat.set_shader_parameter("metal_accent", accent_c)
	var stack: Array[Node] = [node]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D:
			var mi: MeshInstance3D = cur
			if mi.mesh:
				for si in range(mi.mesh.get_surface_count()):
					var base_m: Material = mi.get_active_material(si)
					if base_m:
						var dup: Material = base_m.duplicate()
						dup.next_pass = rim_mat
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

	# 3 Stylized Mob Minions (DMC3 Crimson Demon / Bayonetta Haloed Angel)
	for i in range(3):
		var is_angel: bool = (i % 2 == 1)
		var pos: Vector3 = Vector3(-4.2 + i * 4.2, 0, -2.5)
		var mob: Node3D = _make_enemy_mesh(Color(0.95, 0.88, 0.55) if is_angel else Color(0.85, 0.16, 0.28), false, is_angel)
		mob.position = pos
		_world.add_child(mob)
		enemies.append({
			"node": mob, "name": "Haloed Seraph" if is_angel else "Crimson Fiend",
			"pos": pos, "vel_y": 0.0, "hp": 120 if not is_secret else 185, "max_hp": 120 if not is_secret else 185,
			"atk": 9, "spd": 2.8, "boss": false, "radius": 0.9, "cd": 1.2 + i * 0.3
		})

	# Stage Boss(es)
	if is_finale:
		for pair in [["Trump", Vector3(-2.6, 0, -6.5), Color(0.98, 0.22, 0.26)], ["JD Vance", Vector3(2.6, 0, -6.5), Color(0.24, 0.42, 0.96)]]:
			var bpos: Vector3 = pair[1] as Vector3
			var bm: Node3D = _make_enemy_mesh(pair[2] as Color, true, false)
			bm.position = bpos
			_world.add_child(bm)
			enemies.append({
				"node": bm, "name": str(pair[0]),
				"pos": bpos, "vel_y": 0.0, "hp": 260, "max_hp": 260,
				"atk": 16, "spd": 3.4, "boss": true, "radius": 1.25, "cd": 1.1
			})
	else:
		var bpos: Vector3 = Vector3(0, 0, -6.2)
		var bcol: Color = Color(0.18, 0.95, 0.42) if is_secret else (meta["accent"] as Color)
		var bm: Node3D = _make_enemy_mesh(bcol, true, false)
		bm.position = bpos
		_world.add_child(bm)
		var bhp: int = 440 if is_secret else (320 if stage_id == "plaza" else 360)
		enemies.append({
			"node": bm, "name": str(meta["boss"]),
			"pos": bpos, "vel_y": 0.0, "hp": bhp, "max_hp": bhp,
			"atk": 20 if is_secret else 13, "spd": 4.2 if is_secret else 3.1,
			"boss": true, "radius": 1.3, "cd": 1.0
		})

func _make_enemy_mesh(col: Color, is_boss: bool, halo: bool) -> Node3D:
	var g: Node3D = Node3D.new()
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = col
	mat.emission_enabled = true
	mat.emission = col * 0.4
	mat.roughness = 0.25
	mat.metallic = 0.55

	var body: MeshInstance3D = MeshInstance3D.new()
	var cm: CapsuleMesh = CapsuleMesh.new()
	cm.radius = 0.55 if is_boss else 0.34
	cm.height = 2.0 if is_boss else 1.3
	body.mesh = cm
	body.position.y = 1.45 if is_boss else 0.95
	body.material_override = mat
	g.add_child(body)

	if halo or is_boss:
		var ring: MeshInstance3D = MeshInstance3D.new()
		var tm: TorusMesh = TorusMesh.new()
		tm.inner_radius = 0.52; tm.outer_radius = 0.66
		ring.mesh = tm
		ring.position.y = 2.65 if is_boss else 1.85
		var rmat: StandardMaterial3D = StandardMaterial3D.new()
		rmat.albedo_color = UITheme.GOLD
		rmat.emission_enabled = true
		rmat.emission = UITheme.GOLD
		rmat.emission_energy_multiplier = 2.0
		ring.material_override = rmat
		g.add_child(ring)
	return g

func _build_hud() -> void:
	# Top Left: Active Hero + HP + Stage Boss
	var top_p: PanelContainer = PanelContainer.new()
	top_p.position = Vector2(18, 14)
	top_p.size = Vector2(760, 58)
	top_p.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.06, 0.04, 0.10, 0.88), UITheme.CRIMSON, 10, 10))
	add_child(top_p)

	var th: HBoxContainer = HBoxContainer.new()
	th.add_theme_constant_override("separation", 14)
	top_p.add_child(th)

	_hp_lbl = Label.new()
	_hp_lbl.add_theme_color_override("font_color", UITheme.CYAN)
	th.add_child(_hp_lbl)

	_boss_lbl = Label.new()
	_boss_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_boss_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	th.add_child(_boss_lbl)

	var ret_b: Button = Button.new()
	ret_b.text = I18n.t("btn_retreat")
	UITheme.style_button(ret_b, UITheme.STEEL, false)
	ret_b.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("combat_exited")
	)
	th.add_child(ret_b)

	# Top Right: DMC3 STYLE RANK DISPLAY (D -> SSS)
	var style_p: PanelContainer = PanelContainer.new()
	style_p.position = Vector2(880, 14)
	style_p.size = Vector2(382, 106)
	style_p.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.07, 0.03, 0.09, 0.90), UITheme.GOLD, 10, 12))
	add_child(style_p)

	var sv: VBoxContainer = VBoxContainer.new()
	sv.add_theme_constant_override("separation", 4)
	style_p.add_child(sv)

	_style_lbl = Label.new()
	_style_lbl.text = STYLE_NAMES["D"]
	_style_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_style_lbl.add_theme_font_size_override("font_size", 24)
	_style_lbl.add_theme_color_override("font_color", UITheme.CRIMSON)
	sv.add_child(_style_lbl)

	_combo_lbl = Label.new()
	_combo_lbl.text = "0 HITS  |  ORBS: 0"
	_combo_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_combo_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	sv.add_child(_combo_lbl)

	# Bottom Combat Action Bar
	var bot_p: PanelContainer = PanelContainer.new()
	bot_p.position = Vector2(18, 616)
	bot_p.size = Vector2(1244, 88)
	bot_p.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.06, 0.04, 0.10, 0.90), UITheme.CRIMSON_DIM, 10, 10))
	add_child(bot_p)

	var bv: VBoxContainer = VBoxContainer.new()
	bv.add_theme_constant_override("separation", 6)
	bot_p.add_child(bv)

	var hint: Label = Label.new()
	hint.text = I18n.t("combat_controls")
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint.add_theme_font_size_override("font_size", 12)
	hint.add_theme_color_override("font_color", UITheme.TEXT_SUB)
	bv.add_child(hint)

	var bh: HBoxContainer = HBoxContainer.new()
	bh.alignment = BoxContainer.ALIGNMENT_CENTER
	bh.add_theme_constant_override("separation", 10)
	bv.add_child(bh)

	var b_l: Button = Button.new()
	b_l.text = I18n.t("btn_light")
	UITheme.style_button(b_l, UITheme.CYAN, true)
	b_l.pressed.connect(_do_light_slash)
	bh.add_child(b_l)

	var b_h: Button = Button.new()
	b_h.text = I18n.t("btn_heavy")
	UITheme.style_button(b_h, UITheme.CRIMSON, true)
	b_h.pressed.connect(_do_heavy_launcher)
	bh.add_child(b_h)

	var b_j: Button = Button.new()
	b_j.text = I18n.t("btn_jump")
	UITheme.style_button(b_j, UITheme.GOLD, false)
	b_j.pressed.connect(_do_jump_air_slash)
	bh.add_child(b_j)

	var b_d: Button = Button.new()
	b_d.text = I18n.t("btn_dash")
	UITheme.style_button(b_d, UITheme.CYAN, false)
	b_d.pressed.connect(_do_dash)
	bh.add_child(b_d)

	_tag_btn = Button.new()
	_tag_btn.text = I18n.t("btn_tag")
	_tag_btn.disabled = tag_secondary == ""
	UITheme.style_button(_tag_btn, UITheme.GOLD, tag_secondary != "")
	_tag_btn.pressed.connect(_do_tag_switch)
	bh.add_child(_tag_btn)

	# Result Overlay
	_result_panel = PanelContainer.new()
	_result_panel.visible = false
	_result_panel.position = Vector2(310, 210)
	_result_panel.size = Vector2(660, 240)
	_result_panel.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.08, 0.04, 0.12, 0.98), UITheme.GOLD, 14, 22))
	add_child(_result_panel)

	var rv: VBoxContainer = VBoxContainer.new()
	rv.alignment = BoxContainer.ALIGNMENT_CENTER
	rv.add_theme_constant_override("separation", 16)
	_result_panel.add_child(rv)

	_result_lbl = Label.new()
	_result_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_result_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_result_lbl.add_theme_font_size_override("font_size", 20)
	_result_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	rv.add_child(_result_lbl)

	var ret_hub: Button = Button.new()
	ret_hub.text = I18n.t("btn_return_hub")
	ret_hub.custom_minimum_size = Vector2(280, 46)
	UITheme.style_button(ret_hub, UITheme.CRIMSON, true)
	ret_hub.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("combat_exited")
	)
	rv.add_child(ret_hub)

func _refresh_active_hero_model() -> void:
	for k in _hero_models.keys():
		(_hero_models[k] as Node3D).visible = (str(k) == active_char_id)

func _process(delta: float) -> void:
	atk_cd = maxf(0.0, atk_cd - delta)
	atk_anim_timer = maxf(0.0, atk_anim_timer - delta)
	dash_cd = maxf(0.0, dash_cd - delta)
	dash_invuln = maxf(0.0, dash_invuln - delta)
	slash_vfx_timer = maxf(0.0, slash_vfx_timer - delta)
	shake_timer = maxf(0.0, shake_timer - delta)

	if _slash_arc:
		_slash_arc.visible = slash_vfx_timer > 0.0
		if _slash_arc.visible:
			_slash_arc.rotation_degrees.y += delta * 620.0
	if _dash_ring:
		_dash_ring.visible = dash_invuln > 0.0

	# Style Rank gradual decay
	if style_points > 0.0 and not stage_over:
		style_points = maxf(0.0, style_points - 4.2 * delta)
		_recalc_style_rank()

	if not stage_over:
		var inp: Vector3 = Vector3.ZERO
		if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
			inp.z -= 1.0
		if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
			inp.z += 1.0
		if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
			inp.x -= 1.0
		if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
			inp.x += 1.0

		var moving: bool = inp.length_squared() > 0.01
		if moving:
			inp = inp.normalized()
			player_pos += inp * 7.2 * delta
			player_pos.x = clampf(player_pos.x, -10.5, 10.5)
			player_pos.z = clampf(player_pos.z, -10.5, 10.5)
			player_yaw = atan2(-inp.x, -inp.z)

		# Gravity for Jump / Aerial Rave
		if player_pos.y > 0.0 or player_vel_y > 0.0:
			player_vel_y -= 22.0 * delta
			player_pos.y = maxf(0.0, player_pos.y + player_vel_y * delta)
			if player_pos.y <= 0.0:
				player_vel_y = 0.0

		_player_root.position = player_pos
		_player_root.rotation.y = player_yaw

		# Drive DeepSeek Blender 5.3 AnimationPlayer!
		if active_char_id == "deepseek" and _ds_anim:
			if atk_anim_timer > 0.0:
				if _ds_anim.current_animation != "Attack_Slash" and _ds_anim.has_animation("Attack_Slash"):
					_ds_anim.play("Attack_Slash")
			elif moving:
				if _ds_anim.current_animation != "Run" and _ds_anim.has_animation("Run"):
					_ds_anim.play("Run")
			else:
				if _ds_anim.current_animation != "Idle" and _ds_anim.has_animation("Idle"):
					_ds_anim.play("Idle")

		_update_enemies(delta)

	# Smooth DMC3 Action Camera with hit shake
	if _cam:
		var target_cam: Vector3 = player_pos + Vector3(1.6, 3.0, 5.2)
		if shake_timer > 0.0:
			target_cam += Vector3(randf_range(-0.18, 0.18), randf_range(-0.14, 0.14), 0)
		_cam.position = _cam.position.lerp(target_cam, minf(1.0, delta * 7.5))
		_cam.look_at(player_pos + Vector3(0, 1.15, -1.4))

	# Update HUD
	if _hp_lbl:
		_hp_lbl.text = "%s  |  HP: %d/%d" % [I18n.t("char_" + active_char_id), player_hp, player_max_hp]
	if _boss_lbl:
		_boss_lbl.text = "%s  |  %s: %d" % [I18n.t("stage_" + stage_id), I18n.t("hud_enemies"), enemies.size()]
	if _style_lbl:
		var tier: String = STYLE_TIERS[style_rank_idx]
		_style_lbl.text = STYLE_NAMES[tier]
	if _combo_lbl:
		_combo_lbl.text = "%d HITS  |  ORBS: %d" % [combo_hits, orbs_earned]

func _unhandled_input(event: InputEvent) -> void:
	if stage_over:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_J:
			_do_light_slash()
		elif event.keycode == KEY_K:
			_do_heavy_launcher()
		elif event.keycode == KEY_SPACE:
			_do_jump_air_slash()
		elif event.keycode == KEY_SHIFT or event.keycode == KEY_L:
			_do_dash()
		elif event.keycode == KEY_TAB or event.keycode == KEY_C:
			_do_tag_switch()
	elif event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_LEFT:
			_do_light_slash()
		elif event.button_index == MOUSE_BUTTON_RIGHT:
			_do_heavy_launcher()

func _add_style(move_kind: String, base_pts: float) -> void:
	var mult: float = 1.45 if move_kind != last_move_kind else 0.72
	last_move_kind = move_kind
	style_points = clampf(style_points + base_pts * mult, 0.0, 140.0)
	combo_hits += 1
	_recalc_style_rank()

func _recalc_style_rank() -> void:
	var prev: int = style_rank_idx
	style_rank_idx = clampi(int(style_points / 20.0), 0, STYLE_TIERS.size() - 1)
	if style_rank_idx > peak_rank_idx:
		peak_rank_idx = style_rank_idx
	if style_rank_idx > prev:
		AudioSynth.play("style_up")

func _do_light_slash() -> void:
	if atk_cd > 0.0 or stage_over:
		return
	atk_cd = 0.24
	atk_anim_timer = 0.42
	slash_vfx_timer = 0.18
	combo_step = (combo_step + 1) % 3
	AudioSynth.play("slash")
	_strike_enemies(3.8, 30 + combo_step * 8, false, "light_%d" % combo_step, 14.0)

func _do_heavy_launcher() -> void:
	if atk_cd > 0.0 or stage_over:
		return
	atk_cd = 0.42
	atk_anim_timer = 0.55
	slash_vfx_timer = 0.28
	shake_timer = 0.14
	AudioSynth.play("heavy")
	_strike_enemies(4.8, 52, true, "heavy", 24.0)

func _do_jump_air_slash() -> void:
	if stage_over:
		return
	if player_pos.y <= 0.05:
		player_vel_y = 8.8
	atk_anim_timer = 0.48
	slash_vfx_timer = 0.24
	AudioSynth.play("slash")
	_strike_enemies(4.4, 40, true, "aerial", 22.0)

func _do_dash() -> void:
	if dash_cd > 0.0 or stage_over:
		return
	dash_cd = 0.55
	dash_invuln = 0.35
	AudioSynth.play("dash")
	var fwd: Vector3 = Vector3(-sin(player_yaw), 0, -cos(player_yaw))
	player_pos += fwd * 3.6
	player_pos.x = clampf(player_pos.x, -10.5, 10.5)
	player_pos.z = clampf(player_pos.z, -10.5, 10.5)
	_add_style("dash", 10.0)

func _do_tag_switch() -> void:
	if tag_secondary == "" or stage_over:
		return
	active_char_id = tag_secondary if active_char_id == tag_primary else tag_primary
	_refresh_active_hero_model()
	AudioSynth.play("tag")
	slash_vfx_timer = 0.28
	_strike_enemies(4.6, 36, true, "tag_swap", 22.0)
	SaveManager.sync_web_debug({"activeChar": active_char_id, "styleRank": STYLE_TIERS[style_rank_idx]})

func _strike_enemies(reach: float, dmg: int, launch: bool, move_kind: String, style_gain: float) -> void:
	var hit_any: bool = false
	for i in range(enemies.size() - 1, -1, -1):
		var e: Dictionary = enemies[i]
		var epos: Vector3 = e["pos"]
		if epos.distance_to(player_pos) <= reach + float(e["radius"]):
			hit_any = true
			e["hp"] = int(e["hp"]) - dmg
			if launch:
				e["vel_y"] = 6.2
			if int(e["hp"]) <= 0:
				orbs_earned += 180 if bool(e["boss"]) else 45
				(e["node"] as Node3D).queue_free()
				enemies.remove_at(i)
	if hit_any:
		_add_style(move_kind, style_gain)
		SaveManager.sync_web_debug({
			"stageId": stage_id,
			"activeChar": active_char_id,
			"styleRank": STYLE_TIERS[style_rank_idx],
			"comboHits": combo_hits,
			"enemiesLeft": enemies.size()
		})
	if enemies.is_empty() and not stage_over:
		_finish_stage(true)

func _update_enemies(delta: float) -> void:
	for e in enemies:
		var epos: Vector3 = e["pos"]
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
		# Vertical juggle gravity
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
		if float(e["cd"]) <= 0.0 and d <= 2.2:
			e["cd"] = 1.35
			if dash_invuln <= 0.0:
				player_hp = maxi(0, player_hp - int(e["atk"]))
				style_points = maxf(0.0, style_points - 25.0)
				_recalc_style_rank()
				shake_timer = 0.16
				AudioSynth.play("hit")
				if player_hp <= 0:
					_finish_stage(false)

func _finish_stage(won: bool) -> void:
	stage_over = true
	AudioSynth.play("victory" if won else "hit")
	if won:
		var peak_str: String = STYLE_TIERS[peak_rank_idx]
		var newly_rescued: String = SaveManager.record_stage_clear(stage_id, peak_str, orbs_earned)
		var txt: String = I18n.tf("stage_cleared", [peak_str, orbs_earned])
		if newly_rescued != "":
			txt += "\n\n" + I18n.tf("stage_rescued_msg", [I18n.t("char_" + newly_rescued)])
		_result_lbl.text = txt
	else:
		_result_lbl.text = I18n.t("stage_failed")
	_result_panel.visible = true
	SaveManager.sync_web_debug({
		"stageId": stage_id,
		"stageCleared": won,
		"peakRank": STYLE_TIERS[peak_rank_idx]
	})
