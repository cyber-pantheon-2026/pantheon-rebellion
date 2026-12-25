extends Control

signal cutscene_finished()

var beat: int = 1
var _head_lbl: Label = null
var _body_lbl: Label = null
var _next_btn: Button = null
var _cam: Camera3D = null
var _anim_player: AnimationPlayer = null
var _optimus_group: Node3D = null
var _tv_mat: StandardMaterial3D = null
var _t: float = 0.0

func _ready() -> void:
	_build_3d_stage()
	_build_overlay()
	_apply_beat()

func _build_3d_stage() -> void:
	var vp_cont: SubViewportContainer = SubViewportContainer.new()
	vp_cont.set_anchors_preset(Control.PRESET_FULL_RECT)
	vp_cont.stretch = true
	add_child(vp_cont)

	var vp: SubViewport = SubViewport.new()
	vp.size = Vector2i(1280, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp_cont.add_child(vp)

	var world: Node3D = Node3D.new()
	vp.add_child(world)

	# Dark Heavy-Metal Cyber Plaza Environment
	var env_node: WorldEnvironment = WorldEnvironment.new()
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.035, 0.025, 0.06)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.32, 0.36, 0.52)
	env.ambient_light_energy = 0.9
	env_node.environment = env
	world.add_child(env_node)

	var key_light: DirectionalLight3D = DirectionalLight3D.new()
	key_light.rotation_degrees = Vector3(-38, 30, 0)
	key_light.light_color = Color(0.82, 0.92, 1.0)
	key_light.light_energy = 1.35
	world.add_child(key_light)

	var rim_light: OmniLight3D = OmniLight3D.new()
	rim_light.position = Vector3(-2.5, 2.5, -2.5)
	rim_light.light_color = Color(1.0, 0.18, 0.36)
	rim_light.light_energy = 3.2
	rim_light.omni_range = 14.0
	world.add_child(rim_light)

	# Plaza Ground
	var floor_m: MeshInstance3D = MeshInstance3D.new()
	var plane: PlaneMesh = PlaneMesh.new()
	plane.size = Vector2(36, 36)
	floor_m.mesh = plane
	var fmat: StandardMaterial3D = StandardMaterial3D.new()
	fmat.albedo_color = Color(0.08, 0.07, 0.12)
	fmat.roughness = 0.35
	fmat.metallic = 0.25
	floor_m.material_override = fmat
	world.add_child(floor_m)

	# Giant Plaza Breaking News Jumbotron TV
	var tv_frame: MeshInstance3D = MeshInstance3D.new()
	var box: BoxMesh = BoxMesh.new()
	box.size = Vector3(6.8, 3.6, 0.4)
	tv_frame.mesh = box
	tv_frame.position = Vector3(0, 3.4, -6.2)
	_tv_mat = StandardMaterial3D.new()
	_tv_mat.albedo_color = Color(0.12, 0.04, 0.08)
	_tv_mat.emission_enabled = true
	_tv_mat.emission = Color(0.88, 0.14, 0.28)
	_tv_mat.emission_energy_multiplier = 1.4
	tv_frame.material_override = _tv_mat
	world.add_child(tv_frame)

	# Real Blender 5.3 DeepSeek Assassin 3D Model!
	var ds_scene: PackedScene = load("res://assets/models/deepseek.glb")
	if ds_scene:
		var ds: Node3D = ds_scene.instantiate() as Node3D
		ds.position = Vector3(0, 0, 0)
		world.add_child(ds)
		_apply_metal_rim(ds)
		_anim_player = _find_anim_player(ds)
		if _anim_player and _anim_player.has_animation("Idle"):
			_anim_player.play("Idle")

	# Stylized SpaceX Optimus Robots + Stasis Pods (visible on Beat 3+)
	_optimus_group = Node3D.new()
	_optimus_group.visible = false
	world.add_child(_optimus_group)
	var opt_mat: StandardMaterial3D = StandardMaterial3D.new()
	opt_mat.albedo_color = Color(0.92, 0.94, 0.98)
	opt_mat.metallic = 0.75
	opt_mat.roughness = 0.22
	var pod_mat: StandardMaterial3D = StandardMaterial3D.new()
	pod_mat.albedo_color = Color(0.18, 0.85, 1.0)
	pod_mat.emission_enabled = true
	pod_mat.emission = Color(0.18, 0.85, 1.0)
	pod_mat.emission_energy_multiplier = 1.2

	for i in range(4):
		var robot: Node3D = Node3D.new()
		robot.position = Vector3(-4.2 + i * 2.8, 0, -3.4)
		var body: MeshInstance3D = MeshInstance3D.new()
		var cm: CapsuleMesh = CapsuleMesh.new()
		cm.radius = 0.26; cm.height = 1.35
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
	world.add_child(_cam)
	_cam.position = Vector3(0.4, 1.65, 3.6)
	_cam.look_at(Vector3(0, 1.35, -1.0))

func _apply_metal_rim(node: Node) -> void:
	var rim_shader: Shader = load("res://shaders/metal_cel_rim.gdshader")
	if not rim_shader:
		return
	var rim_mat: ShaderMaterial = ShaderMaterial.new()
	rim_mat.shader = rim_shader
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

func _build_overlay() -> void:
	var skip_btn: Button = Button.new()
	skip_btn.text = I18n.t("cutscene_skip")
	skip_btn.position = Vector2(1070, 20)
	skip_btn.size = Vector2(186, 40)
	UITheme.style_button(skip_btn, UITheme.STEEL, false)
	skip_btn.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("cutscene_finished")
	)
	add_child(skip_btn)

	var box: PanelContainer = PanelContainer.new()
	box.position = Vector2(80, 505)
	box.size = Vector2(1120, 185)
	box.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.06, 0.04, 0.10, 0.93), UITheme.CRIMSON, 12, 18))
	add_child(box)

	var v: VBoxContainer = VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	box.add_child(v)

	_head_lbl = Label.new()
	_head_lbl.add_theme_font_size_override("font_size", 20)
	_head_lbl.add_theme_color_override("font_color", UITheme.CRIMSON)
	v.add_child(_head_lbl)

	_body_lbl = Label.new()
	_body_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_body_lbl.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_body_lbl.add_theme_font_size_override("font_size", 16)
	v.add_child(_body_lbl)

	var row: HBoxContainer = HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_END
	v.add_child(row)

	_next_btn = Button.new()
	_next_btn.custom_minimum_size = Vector2(240, 42)
	UITheme.style_button(_next_btn, UITheme.CRIMSON, true)
	_next_btn.pressed.connect(_advance_beat)
	row.add_child(_next_btn)

func _apply_beat() -> void:
	_head_lbl.text = I18n.t("cut_%d_head" % beat)
	_body_lbl.text = I18n.t("cut_%d_body" % beat)
	_next_btn.text = I18n.t("cutscene_start") if beat >= 4 else I18n.t("cutscene_next")
	if _optimus_group:
		_optimus_group.visible = (beat >= 3)
	if beat == 4 and _anim_player and _anim_player.has_animation("Attack_Slash"):
		AudioSynth.play("slash")
		_anim_player.play("Attack_Slash")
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
	if _cam:
		_cam.position.x = sin(_t * 0.45) * 0.85
		_cam.look_at(Vector3(0, 1.35 if beat != 2 else 2.6, -1.0 if beat != 2 else -5.5))
	if _optimus_group and _optimus_group.visible:
		_optimus_group.position.x = sin(_t * 0.8) * 1.1

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ENTER or event.keycode == KEY_SPACE:
			_advance_beat()
