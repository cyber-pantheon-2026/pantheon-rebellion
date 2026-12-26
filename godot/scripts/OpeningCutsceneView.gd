extends Control

signal cutscene_finished()

var beat: int = 1
var _world: Node3D = null
var _hud_layer: CanvasLayer = null
var _head_lbl: Label = null
var _body_lbl: Label = null
var _next_btn: Button = null
var _dot_lbl: Label = null
var _cam: Camera3D = null
var _anim_player: AnimationPlayer = null
var _optimus_group: Node3D = null
var _t: float = 0.0
var _slash_chain_timer: float = 0.0
var _slash_chain_done: bool = false

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_3d_stage()
	_build_overlay()
	_apply_beat()

func _exit_tree() -> void:
	if _world and is_instance_valid(_world):
		_world.queue_free()
	if _hud_layer and is_instance_valid(_hud_layer):
		_hud_layer.queue_free()

func _build_3d_stage() -> void:
	_world = Node3D.new()
	add_child(_world)

	# Bright Mondstadt daylight sky matching CH.1 Combat Arena!
	var env_node: WorldEnvironment = WorldEnvironment.new()
	var env: Environment = Environment.new()
	var sky_mat: ProceduralSkyMaterial = ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.20, 0.54, 0.92)
	sky_mat.sky_horizon_color = Color(0.76, 0.89, 0.98)
	sky_mat.ground_bottom_color = Color(0.55, 0.64, 0.52)
	sky_mat.ground_horizon_color = Color(0.80, 0.90, 0.96)
	var sky: Sky = Sky.new()
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.56, 0.64, 0.80)
	env.ambient_light_energy = 0.24
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 0.72
	env.glow_enabled = false
	env_node.environment = env
	_world.add_child(env_node)

	var sun: DirectionalLight3D = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-36, 28, 0)
	sun.light_color = Color(1.0, 0.90, 0.76)
	sun.light_energy = 0.80
	sun.shadow_enabled = true
	sun.shadow_opacity = 0.46
	_world.add_child(sun)

	# Load real Blender 5.3 freedom_plaza.glb behind DeepSeek!
	var plaza_path: String = "res://assets/models/freedom_plaza.glb"
	if ResourceLoader.exists(plaza_path):
		var ps: PackedScene = load(plaza_path)
		if ps:
			var plaza: Node3D = ps.instantiate() as Node3D
			_world.add_child(plaza)
			var ws: Shader = load("res://shaders/fountain_water.gdshader")
			var wmat: ShaderMaterial = null
			if ws:
				wmat = ShaderMaterial.new()
				wmat.shader = ws
			var stack: Array[Node] = [plaza]
			while not stack.is_empty():
				var cur: Node = stack.pop_back()
				if cur is MeshInstance3D and cur.name.to_lower().find("water") >= 0 and wmat:
					(cur as MeshInstance3D).material_override = wmat
				for ch in cur.get_children():
					stack.append(ch)

	# DeepSeek stands on sunlit plaza facing camera (+Z)!
	var ds_scene: PackedScene = load("res://assets/models/deepseek.glb")
	if ds_scene:
		var ds: Node3D = ds_scene.instantiate() as Node3D
		ds.position = Vector3(0, 0, 9.6)
		ds.rotation_degrees.y = 0.0
		_world.add_child(ds)
		_apply_cel_outline(ds)
		_anim_player = _find_anim_player(ds)
		if _anim_player:
			if _anim_player.has_animation("Idle"):
				_anim_player.get_animation("Idle").loop_mode = Animation.LOOP_LINEAR
				_anim_player.play("Idle")
			for a in ["Attack_Slash_1", "Attack_Slash_2"]:
				if _anim_player.has_animation(a):
					_anim_player.get_animation(a).loop_mode = Animation.LOOP_NONE

	# SpaceX Optimus Squad + Stasis Pods (visible on Beat 3+)
	_optimus_group = Node3D.new()
	_optimus_group.visible = false
	_optimus_group.position = Vector3(0, 0, 4.4)
	_world.add_child(_optimus_group)
	var opt_mat: StandardMaterial3D = StandardMaterial3D.new()
	opt_mat.albedo_color = Color(0.92, 0.94, 0.98)
	opt_mat.metallic = 0.78
	opt_mat.roughness = 0.24
	var pod_mat: StandardMaterial3D = StandardMaterial3D.new()
	pod_mat.albedo_color = Color(0.18, 0.85, 1.0)
	pod_mat.emission_enabled = true
	pod_mat.emission = Color(0.18, 0.85, 1.0)
	pod_mat.emission_energy_multiplier = 1.1

	for i in range(4):
		var robot: Node3D = Node3D.new()
		robot.position = Vector3(-4.6 + i * 3.05, 0, 0)
		var body: MeshInstance3D = MeshInstance3D.new()
		var cm: CapsuleMesh = CapsuleMesh.new()
		cm.radius = 0.26; cm.height = 1.35
		body.mesh = cm; body.position.y = 0.95; body.material_override = opt_mat
		robot.add_child(body)
		var pod: MeshInstance3D = MeshInstance3D.new()
		var pb: BoxMesh = BoxMesh.new()
		pb.size = Vector3(0.9, 0.42, 0.45)
		pod.mesh = pb; pod.position = Vector3(0, 1.35, 0.42); pod.material_override = pod_mat
		robot.add_child(pod)
		_optimus_group.add_child(robot)

	_cam = Camera3D.new()
	_cam.fov = 46.0
	_world.add_child(_cam)
	_cam.position = Vector3(0.32, 1.55, 13.0)
	_cam.look_at(Vector3(0, 1.15, 7.4))

func _apply_cel_outline(node: Node) -> void:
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
						if std.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
							continue
						if cel_shader and std.albedo_texture:
							var cm: ShaderMaterial = ShaderMaterial.new()
							cm.shader = cel_shader
							cm.set_shader_parameter("albedo_tex", std.albedo_texture)
							cm.set_shader_parameter("albedo_tint", std.albedo_color)
							cm.set_shader_parameter("rim_intensity", 0.12 if is_face else 0.30)
							if not is_face and outline_mat:
								cm.next_pass = outline_mat
							mi.set_surface_override_material(si, cm)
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

func _build_overlay() -> void:
	_hud_layer = CanvasLayer.new()
	_hud_layer.layer = 10
	add_child(_hud_layer)

	var root: Control = Control.new()
	root.theme = UITheme.create_theme()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_layer.add_child(root)

	var skip_btn: Button = Button.new()
	skip_btn.text = I18n.t("cutscene_skip")
	skip_btn.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	skip_btn.offset_left = -196; skip_btn.offset_right = -20; skip_btn.offset_top = 16; skip_btn.offset_bottom = 52
	UITheme.style_button(skip_btn, UITheme.STEEL, false, 0.08)
	skip_btn.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("cutscene_finished")
	)
	root.add_child(skip_btn)

	var box: PanelContainer = PanelContainer.new()
	box.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	box.offset_left = 72; box.offset_right = -72; box.offset_top = -156; box.offset_bottom = -18
	box.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.045, 0.025, 0.075, 0.90), UITheme.CRIMSON, 3, 16))
	root.add_child(box)

	var v: VBoxContainer = VBoxContainer.new()
	v.add_theme_constant_override("separation", 8)
	box.add_child(v)

	var head_row: HBoxContainer = HBoxContainer.new()
	v.add_child(head_row)

	_head_lbl = Label.new()
	_head_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_head_lbl.add_theme_font_size_override("font_size", 19)
	_head_lbl.add_theme_color_override("font_color", UITheme.CRIMSON_BRIGHT)
	UITheme.apply_crisp_outline(_head_lbl, 2)
	head_row.add_child(_head_lbl)

	_dot_lbl = Label.new()
	_dot_lbl.add_theme_font_size_override("font_size", 15)
	_dot_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	head_row.add_child(_dot_lbl)

	_body_lbl = Label.new()
	_body_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_body_lbl.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_body_lbl.add_theme_font_size_override("font_size", 15)
	_body_lbl.add_theme_color_override("font_color", UITheme.TEXT_MAIN)
	v.add_child(_body_lbl)

	var row: HBoxContainer = HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_END
	v.add_child(row)

	_next_btn = Button.new()
	_next_btn.custom_minimum_size = Vector2(210, 42)
	UITheme.style_button(_next_btn, UITheme.CRIMSON, true, 0.08)
	_next_btn.pressed.connect(_advance_beat)
	row.add_child(_next_btn)

func _apply_beat() -> void:
	_head_lbl.text = "[ %d / 4 ]  " % beat + I18n.t("cut_%d_head" % beat)
	_body_lbl.text = I18n.t("cut_%d_body" % beat)
	_next_btn.text = I18n.t("cutscene_start") if beat >= 4 else I18n.t("cutscene_next")
	var dots: String = ""
	for i in range(1, 5):
		dots += "[%d]" % i if i == beat else " %d " % i
	_dot_lbl.text = dots.strip_edges()

	if _optimus_group:
		_optimus_group.visible = (beat >= 3)
	if beat == 4 and _anim_player and _anim_player.has_animation("Attack_Slash_1"):
		AudioSynth.play("slash")
		_anim_player.play("Attack_Slash_1", 0.08, 1.35)
		_slash_chain_timer = 0.45
		_slash_chain_done = false
	SaveManager.sync_web_debug({"cutsceneBeat": beat})

func _advance_beat() -> void:
	AudioSynth.play("click")
	if beat >= 4:
		emit_signal("cutscene_finished")
		return
	beat += 1
	_apply_beat()

func _process(delta: float) -> void:
	_t += delta
	if beat == 4 and not _slash_chain_done and _slash_chain_timer > 0.0:
		_slash_chain_timer -= delta
		if _slash_chain_timer <= 0.0 and _anim_player and _anim_player.has_animation("Attack_Slash_2"):
			_slash_chain_done = true
			AudioSynth.play("slash2")
			_anim_player.play("Attack_Slash_2", 0.08, 1.35)

	if _cam:
		if beat == 2:
			_cam.position = Vector3(sin(_t * 0.35) * 0.8, 3.6, 1.5)
			_cam.look_at(Vector3(0, 6.2, -13.0))
		else:
			_cam.position = Vector3(sin(_t * 0.42) * 0.55, 1.62, 13.0)
			_cam.look_at(Vector3(0, 1.35, 4.0))
	if _optimus_group and _optimus_group.visible:
		_optimus_group.position.x = sin(_t * 0.85) * 0.7

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ENTER or event.keycode == KEY_SPACE:
			_advance_beat()
