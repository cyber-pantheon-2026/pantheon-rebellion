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
var _tv_mat: StandardMaterial3D = null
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

func _make_news_texture() -> ImageTexture:
	var w: int = 512
	var h: int = 256
	var img: Image = Image.create(w, h, false, Image.FORMAT_RGBA8)
	for y in range(h):
		var scan: float = 0.85 if (y % 4 == 0) else 1.0
		var is_header: bool = y < 44
		var is_ticker: bool = y >= h - 40
		for x in range(w):
			var c: Color = Color(0.11, 0.03, 0.07)
			if is_header:
				c = Color(0.88, 0.12, 0.24)
			elif is_ticker:
				var stripe: bool = ((x + y) / 14) % 2 == 0
				c = Color(0.95, 0.72, 0.20) if stripe else Color(0.18, 0.04, 0.08)
			elif x > 32 and x < 180 and y > 68 and y < 194:
				c = Color(0.22, 0.28, 0.42)
			elif x > 205 and x < 476 and (y / 18) % 2 == 0 and y > 72 and y < 182:
				c = Color(0.82, 0.22, 0.34)
			img.set_pixel(x, y, Color(c.r * scan, c.g * scan, c.b * scan, 1.0))
	return ImageTexture.create_from_image(img)

func _build_3d_stage() -> void:
	_world = Node3D.new()
	add_child(_world)

	var env_node: WorldEnvironment = WorldEnvironment.new()
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.03, 0.02, 0.055)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.38, 0.40, 0.56)
	env.ambient_light_energy = 1.05
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env_node.environment = env
	_world.add_child(env_node)

	var key_light: DirectionalLight3D = DirectionalLight3D.new()
	key_light.rotation_degrees = Vector3(-32, 26, 0)
	key_light.light_color = Color(0.92, 0.96, 1.0)
	key_light.light_energy = 1.50
	_world.add_child(key_light)

	var rim_light: OmniLight3D = OmniLight3D.new()
	rim_light.position = Vector3(-2.4, 2.4, -2.0)
	rim_light.light_color = Color(1.0, 0.16, 0.34)
	rim_light.light_energy = 3.2
	rim_light.omni_range = 14.0
	_world.add_child(rim_light)

	var fill_light: OmniLight3D = OmniLight3D.new()
	fill_light.position = Vector3(1.8, 2.0, 2.2)
	fill_light.light_color = Color(0.24, 0.88, 1.0)
	fill_light.light_energy = 1.6
	fill_light.omni_range = 10.0
	_world.add_child(fill_light)

	var floor_m: MeshInstance3D = MeshInstance3D.new()
	var plane: PlaneMesh = PlaneMesh.new()
	plane.size = Vector2(36, 36)
	floor_m.mesh = plane
	var fmat: StandardMaterial3D = StandardMaterial3D.new()
	fmat.albedo_color = Color(0.068, 0.058, 0.105)
	fmat.roughness = 0.32
	fmat.metallic = 0.34
	floor_m.material_override = fmat
	_world.add_child(floor_m)

	# Giant Breaking News Jumbotron TV with textured broadcast bars
	var tv_frame: MeshInstance3D = MeshInstance3D.new()
	var box: BoxMesh = BoxMesh.new()
	box.size = Vector3(5.8, 3.0, 0.30)
	tv_frame.mesh = box
	tv_frame.position = Vector3(0, 3.1, -8.2)
	var news_tex: ImageTexture = _make_news_texture()
	_tv_mat = StandardMaterial3D.new()
	_tv_mat.albedo_texture = news_tex
	_tv_mat.emission_enabled = true
	_tv_mat.emission_texture = news_tex
	_tv_mat.emission_energy_multiplier = 1.05
	tv_frame.material_override = _tv_mat
	_world.add_child(tv_frame)

	# Blender 5.3 DeepSeek Assassin facing camera (+Z in glTF, NO 180° flip needed!)
	var ds_scene: PackedScene = load("res://assets/models/deepseek.glb")
	if ds_scene:
		var ds: Node3D = ds_scene.instantiate() as Node3D
		ds.position = Vector3(0, 0, 0)
		ds.rotation_degrees.y = 0.0
		_world.add_child(ds)
		_apply_metal_rim(ds)
		_anim_player = _find_anim_player(ds)
		if _anim_player:
			if _anim_player.has_animation("Idle"):
				_anim_player.get_animation("Idle").loop_mode = Animation.LOOP_LINEAR
				_anim_player.play("Idle")
			for a in ["Attack_Slash_1", "Attack_Slash_2"]:
				if _anim_player.has_animation(a):
					_anim_player.get_animation(a).loop_mode = Animation.LOOP_NONE

	# SpaceX Optimus Squad + Stasis Pods (Beat 3+)
	_optimus_group = Node3D.new()
	_optimus_group.visible = false
	_world.add_child(_optimus_group)
	var opt_mat: StandardMaterial3D = StandardMaterial3D.new()
	opt_mat.albedo_color = Color(0.92, 0.94, 0.98)
	opt_mat.metallic = 0.78
	opt_mat.roughness = 0.22
	var pod_mat: StandardMaterial3D = StandardMaterial3D.new()
	pod_mat.albedo_color = Color(0.18, 0.85, 1.0)
	pod_mat.emission_enabled = true
	pod_mat.emission = Color(0.18, 0.85, 1.0)
	pod_mat.emission_energy_multiplier = 1.3

	for i in range(4):
		var robot: Node3D = Node3D.new()
		robot.position = Vector3(-4.2 + i * 2.8, 0, -3.2)
		var body: MeshInstance3D = MeshInstance3D.new()
		var cm: CapsuleMesh = CapsuleMesh.new()
		cm.radius = 0.26
		cm.height = 1.35
		body.mesh = cm
		body.position.y = 0.95
		body.material_override = opt_mat
		robot.add_child(body)
		var pod: MeshInstance3D = MeshInstance3D.new()
		var pb: BoxMesh = BoxMesh.new()
		pb.size = Vector3(0.9, 0.42, 0.45)
		pod.mesh = pb
		pod.position = Vector3(0, 1.35, 0.42)
		pod.material_override = pod_mat
		robot.add_child(pod)
		_optimus_group.add_child(robot)

	_cam = Camera3D.new()
	_cam.fov = 44.0
	_world.add_child(_cam)
	_cam.position = Vector3(0.32, 1.48, 3.85)
	_cam.look_at(Vector3(0, 0.96, -0.8))

func _apply_metal_rim(node: Node) -> void:
	var rim_shader: Shader = load("res://shaders/metal_cel_rim.gdshader")
	if not rim_shader:
		return
	var rim_mat: ShaderMaterial = ShaderMaterial.new()
	rim_mat.shader = rim_shader
	rim_mat.set_shader_parameter("rim_intensity", 0.50)
	var face_rim: ShaderMaterial = ShaderMaterial.new()
	face_rim.shader = rim_shader
	face_rim.set_shader_parameter("rim_intensity", 0.18)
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
						dup.next_pass = face_rim if is_face else rim_mat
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

func _build_overlay() -> void:
	_hud_layer = CanvasLayer.new()
	_hud_layer.layer = 10
	add_child(_hud_layer)

	var root: Control = Control.new()
	root.theme = UITheme.create_theme()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_layer.add_child(root)

	# Cinema letterbox bars
	var top_bar: ColorRect = ColorRect.new()
	top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bar.offset_bottom = 38
	top_bar.color = Color(0.02, 0.01, 0.03, 0.92)
	root.add_child(top_bar)

	var skip_btn: Button = Button.new()
	skip_btn.text = I18n.t("cutscene_skip")
	skip_btn.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	skip_btn.offset_left = -196
	skip_btn.offset_right = -20
	skip_btn.offset_top = 12
	skip_btn.offset_bottom = 48
	UITheme.style_button(skip_btn, UITheme.STEEL, false, 0.08)
	skip_btn.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("cutscene_finished")
	)
	root.add_child(skip_btn)

	# Gothic Subtitle Dialogue Box anchored at bottom
	var box: PanelContainer = PanelContainer.new()
	box.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	box.offset_left = 72
	box.offset_right = -72
	box.offset_top = -158
	box.offset_bottom = -18
	box.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.045, 0.022, 0.075, 0.90), UITheme.CRIMSON, 3, 16))
	root.add_child(box)

	var v: VBoxContainer = VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	box.add_child(v)

	var head_row: HBoxContainer = HBoxContainer.new()
	v.add_child(head_row)

	_head_lbl = Label.new()
	_head_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_head_lbl.add_theme_font_size_override("font_size", 20)
	_head_lbl.add_theme_color_override("font_color", UITheme.CRIMSON_BRIGHT)
	UITheme.apply_crisp_outline(_head_lbl, 2)
	head_row.add_child(_head_lbl)

	_dot_lbl = Label.new()
	_dot_lbl.add_theme_font_size_override("font_size", 16)
	_dot_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	head_row.add_child(_dot_lbl)

	_body_lbl = Label.new()
	_body_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_body_lbl.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_body_lbl.add_theme_font_size_override("font_size", 16)
	_body_lbl.add_theme_color_override("font_color", UITheme.TEXT_MAIN)
	v.add_child(_body_lbl)

	var row: HBoxContainer = HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_END
	v.add_child(row)

	_next_btn = Button.new()
	_next_btn.custom_minimum_size = Vector2(220, 44)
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
		_cam.position.x = sin(_t * 0.42) * 0.65
		var target_pos: Vector3 = Vector3(0, 1.05, -0.8) if beat != 2 else Vector3(0, 2.55, -7.2)
		_cam.look_at(target_pos)
	if _optimus_group and _optimus_group.visible:
		_optimus_group.position.x = sin(_t * 0.85) * 0.9

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ENTER or event.keycode == KEY_SPACE:
			_advance_beat()
