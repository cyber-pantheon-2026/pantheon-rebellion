extends Control

signal slot_entered(slot_num: int)

var _world: Node3D = null
var _hud_layer: CanvasLayer = null
var _hero_pivot: Node3D = null
var _drive_lbl: Label = null
var _t: float = 0.0

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_3d_showcase()
	I18n.locale_changed.connect(_rebuild)
	SaveManager.slots_changed.connect(func(): _rebuild(""))
	SaveManager.drive_status_changed.connect(_on_drive_msg)
	_rebuild("")

func _exit_tree() -> void:
	if I18n.locale_changed.is_connected(_rebuild):
		I18n.locale_changed.disconnect(_rebuild)
	if SaveManager.drive_status_changed.is_connected(_on_drive_msg):
		SaveManager.drive_status_changed.disconnect(_on_drive_msg)
	if _world and is_instance_valid(_world):
		_world.queue_free()
	if _hud_layer and is_instance_valid(_hud_layer):
		_hud_layer.queue_free()

func _on_drive_msg(msg: String) -> void:
	if _drive_lbl and is_instance_valid(_drive_lbl):
		_drive_lbl.text = msg

func _build_3d_showcase() -> void:
	_world = Node3D.new()
	add_child(_world)

	var env_node: WorldEnvironment = WorldEnvironment.new()
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.032, 0.016, 0.048)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.38, 0.40, 0.56)
	env.ambient_light_energy = 1.05
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env_node.environment = env
	_world.add_child(env_node)

	var key_light: DirectionalLight3D = DirectionalLight3D.new()
	key_light.rotation_degrees = Vector3(-28, 32, 0)
	key_light.light_color = Color(0.95, 0.96, 1.0)
	key_light.light_energy = 1.65
	_world.add_child(key_light)

	var red_rim: OmniLight3D = OmniLight3D.new()
	red_rim.position = Vector3(-0.6, 1.8, -1.5)
	red_rim.light_color = UITheme.CRIMSON
	red_rim.light_energy = 3.8
	red_rim.omni_range = 10.0
	_world.add_child(red_rim)

	var cyan_fill: OmniLight3D = OmniLight3D.new()
	cyan_fill.position = Vector3(2.8, 1.6, 1.8)
	cyan_fill.light_color = UITheme.CYAN
	cyan_fill.light_energy = 2.0
	cyan_fill.omni_range = 9.0
	_world.add_child(cyan_fill)

	# Dark obsidian stage pedestal under DeepSeek on the right side
	var pedestal: MeshInstance3D = MeshInstance3D.new()
	var cm: CylinderMesh = CylinderMesh.new()
	cm.top_radius = 1.15
	cm.bottom_radius = 1.35
	cm.height = 0.22
	pedestal.mesh = cm
	pedestal.position = Vector3(1.12, -0.11, 0)
	var pmat: StandardMaterial3D = StandardMaterial3D.new()
	pmat.albedo_color = Color(0.08, 0.05, 0.12)
	pmat.metallic = 0.72
	pmat.roughness = 0.26
	pedestal.material_override = pmat
	_world.add_child(pedestal)

	var ring: MeshInstance3D = MeshInstance3D.new()
	var tm: TorusMesh = TorusMesh.new()
	tm.inner_radius = 1.12
	tm.outer_radius = 1.18
	ring.mesh = tm
	ring.position = Vector3(1.12, 0.02, 0)
	ring.scale = Vector3(1, 0.25, 1)
	var rmat: StandardMaterial3D = StandardMaterial3D.new()
	rmat.albedo_color = UITheme.CRIMSON
	rmat.emission_enabled = true
	rmat.emission = UITheme.CRIMSON
	rmat.emission_energy_multiplier = 2.0
	ring.material_override = rmat
	_world.add_child(ring)

	_hero_pivot = Node3D.new()
	_hero_pivot.position = Vector3(1.12, 0, 0)
	_world.add_child(_hero_pivot)

	var ds_scene: PackedScene = load("res://assets/models/deepseek.glb")
	if ds_scene:
		var ds: Node3D = ds_scene.instantiate() as Node3D
		ds.rotation_degrees.y = -18.0
		_apply_rim(ds)
		_hero_pivot.add_child(ds)
		var ap: AnimationPlayer = _find_ap(ds)
		if ap and ap.has_animation("Idle"):
			ap.get_animation("Idle").loop_mode = Animation.LOOP_LINEAR
			ap.play("Idle")

	var embers: CPUParticles3D = CPUParticles3D.new()
	embers.position = Vector3(1.1, 0.2, -0.4)
	embers.amount = 28
	embers.lifetime = 4.2
	embers.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	embers.emission_box_extents = Vector3(2.4, 0.3, 1.8)
	embers.direction = Vector3(0, 1, 0)
	embers.spread = 20.0
	embers.gravity = Vector3(0, 0.12, 0)
	embers.initial_velocity_min = 0.35
	embers.initial_velocity_max = 1.0
	var em: BoxMesh = BoxMesh.new()
	em.size = Vector3(0.035, 0.09, 0.035)
	var emm: StandardMaterial3D = StandardMaterial3D.new()
	emm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	emm.albedo_color = UITheme.CRIMSON_BRIGHT
	em.material = emm
	embers.mesh = em
	_world.add_child(embers)

	var cam: Camera3D = Camera3D.new()
	cam.fov = 42.0
	_world.add_child(cam)
	cam.position = Vector3(0.18, 1.24, 3.65)
	cam.look_at(Vector3(0.15, 0.96, 0.0))

func _apply_rim(node: Node) -> void:
	var rim_shader: Shader = load("res://shaders/metal_cel_rim.gdshader")
	if not rim_shader:
		return
	var body_rim: ShaderMaterial = ShaderMaterial.new()
	body_rim.shader = rim_shader
	body_rim.set_shader_parameter("rim_intensity", 0.56)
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
						dup.next_pass = face_rim if is_face else body_rim
						mi.set_surface_override_material(si, dup)
		for ch in cur.get_children():
			stack.append(ch)

func _find_ap(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node as AnimationPlayer
	for ch in node.get_children():
		var r: AnimationPlayer = _find_ap(ch)
		if r:
			return r
	return null

func _process(delta: float) -> void:
	_t += delta
	if _hero_pivot:
		_hero_pivot.rotation.y = sin(_t * 0.45) * 0.34

func _rebuild(_loc: String) -> void:
	if _hud_layer and is_instance_valid(_hud_layer):
		_hud_layer.queue_free()
	_hud_layer = CanvasLayer.new()
	_hud_layer.layer = 10
	add_child(_hud_layer)

	var root: Control = Control.new()
	root.theme = UITheme.create_theme()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_layer.add_child(root)

	# Atmospheric left dark gradient + crimson rose-window halo
	var backdrop: GothicDraw.GothicBackdrop = GothicDraw.GothicBackdrop.new()
	backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	backdrop.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(backdrop)

	# Language switcher pinned top-right
	var lang_h: HBoxContainer = HBoxContainer.new()
	lang_h.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	lang_h.offset_left = -280
	lang_h.offset_right = -24
	lang_h.offset_top = 18
	lang_h.offset_bottom = 54
	lang_h.alignment = BoxContainer.ALIGNMENT_END
	lang_h.add_theme_constant_override("separation", 6)
	root.add_child(lang_h)

	for pair in [["zh-TW", "繁體中文"], ["en", "English"], ["ja", "日本語"]]:
		var lb: Button = Button.new()
		lb.text = str(pair[1])
		var code: String = str(pair[0])
		UITheme.style_button(lb, UITheme.CYAN, I18n.locale == code, 0.08)
		lb.pressed.connect(func():
			AudioSynth.play("click")
			I18n.set_locale(code)
		)
		lang_h.add_child(lb)

	# Left Column: Heavy-Metal Logo, 3 Gothic Save Slots & Drive Snapshot Bar
	var col_v: VBoxContainer = VBoxContainer.new()
	col_v.set_anchors_preset(Control.PRESET_LEFT_WIDE)
	col_v.offset_left = 44
	col_v.offset_right = 770
	col_v.offset_top = 42
	col_v.offset_bottom = -28
	col_v.add_theme_constant_override("separation", 14)
	root.add_child(col_v)

	# Brand Logo Block
	var logo_v: VBoxContainer = VBoxContainer.new()
	logo_v.add_theme_constant_override("separation", 2)
	col_v.add_child(logo_v)

	var en_sub: Label = Label.new()
	en_sub.text = "[ " + I18n.t("title_en_sub") + " ]"
	en_sub.add_theme_font_size_override("font_size", 13)
	en_sub.add_theme_color_override("font_color", UITheme.GOLD)
	UITheme.apply_crisp_outline(en_sub, 2)
	logo_v.add_child(en_sub)

	var title_l: Label = Label.new()
	title_l.text = I18n.t("title")
	title_l.add_theme_font_size_override("font_size", 52)
	title_l.add_theme_color_override("font_color", UITheme.CRIMSON_BRIGHT)
	UITheme.apply_crisp_outline(title_l, 5, Color(0.03, 0.0, 0.05, 0.98))
	logo_v.add_child(title_l)

	var sub_l: Label = Label.new()
	sub_l.text = I18n.t("subtitle")
	sub_l.add_theme_font_size_override("font_size", 15)
	sub_l.add_theme_color_override("font_color", UITheme.CYAN)
	UITheme.apply_crisp_outline(sub_l, 2)
	logo_v.add_child(sub_l)

	var sep_line: ColorRect = ColorRect.new()
	sep_line.custom_minimum_size = Vector2(0, 3)
	sep_line.color = UITheme.CRIMSON
	col_v.add_child(sep_line)

	# 3-Slot Local Save Cards
	var st_lbl: Label = Label.new()
	st_lbl.text = I18n.t("slot_title")
	st_lbl.add_theme_font_size_override("font_size", 14)
	st_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	UITheme.apply_crisp_outline(st_lbl, 2)
	col_v.add_child(st_lbl)

	var slot_v: VBoxContainer = VBoxContainer.new()
	slot_v.size_flags_vertical = Control.SIZE_EXPAND_FILL
	slot_v.add_theme_constant_override("separation", 10)
	col_v.add_child(slot_v)

	for slot_num in [1, 2, 3]:
		var s: Dictionary = SaveManager.get_slot(slot_num)
		var is_cur: bool = SaveManager.active_slot == slot_num
		var card: PanelContainer = PanelContainer.new()
		card.add_theme_stylebox_override("panel", UITheme.make_panel(
			Color(0.075, 0.038, 0.115, 0.92) if is_cur else Color(0.055, 0.030, 0.088, 0.86),
			UITheme.CYAN if is_cur else UITheme.CRIMSON_DIM,
			2, 12
		))
		slot_v.add_child(card)

		var row: HBoxContainer = HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		card.add_child(row)

		var info_v: VBoxContainer = VBoxContainer.new()
		info_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		info_v.add_theme_constant_override("separation", 3)
		row.add_child(info_v)

		var head_l: Label = Label.new()
		head_l.text = ("> " if is_cur else "· ") + I18n.tf("slot_label", [slot_num])
		head_l.add_theme_font_size_override("font_size", 18)
		head_l.add_theme_color_override("font_color", UITheme.CYAN if is_cur else UITheme.GOLD)
		info_v.add_child(head_l)

		var info_l: Label = Label.new()
		if bool(s["initialized"]):
			info_l.text = I18n.tf("slot_summary", [
				(s["cleared_stages"] as Array).size(),
				(s["unlocked_chars"] as Array).size(),
				int(s["red_orbs"])
			])
			info_l.add_theme_color_override("font_color", UITheme.TEXT_MAIN)
		else:
			info_l.text = I18n.t("slot_empty")
			info_l.add_theme_color_override("font_color", UITheme.TEXT_SUB)
		info_l.add_theme_font_size_override("font_size", 13)
		info_v.add_child(info_l)

		var play_b: Button = Button.new()
		play_b.text = I18n.tf("btn_play_slot", [slot_num])
		play_b.custom_minimum_size = Vector2(148, 42)
		UITheme.style_button(play_b, UITheme.CRIMSON, true, 0.10)
		play_b.pressed.connect(func():
			AudioSynth.play("slash")
			emit_signal("slot_entered", slot_num)
		)
		row.add_child(play_b)

		var clr_b: Button = Button.new()
		clr_b.text = I18n.t("btn_reset_slot")
		clr_b.disabled = not bool(s["initialized"])
		clr_b.custom_minimum_size = Vector2(76, 42)
		UITheme.style_button(clr_b, UITheme.STEEL, false, 0.08)
		clr_b.pressed.connect(func():
			AudioSynth.play("click")
			SaveManager.clear_slot(slot_num)
		)
		row.add_child(clr_b)

	# Compact Independent Google Drive 3-Slot Snapshot Bar
	var drive_panel: PanelContainer = PanelContainer.new()
	drive_panel.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.05, 0.032, 0.082, 0.90), UITheme.CYAN, 2, 12))
	col_v.add_child(drive_panel)

	var dh: HBoxContainer = HBoxContainer.new()
	dh.add_theme_constant_override("separation", 10)
	drive_panel.add_child(dh)

	var d_meta: VBoxContainer = VBoxContainer.new()
	d_meta.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dh.add_child(d_meta)

	var dt_l: Label = Label.new()
	dt_l.text = I18n.t("drive_title")
	dt_l.add_theme_font_size_override("font_size", 14)
	dt_l.add_theme_color_override("font_color", UITheme.CYAN)
	d_meta.add_child(dt_l)

	_drive_lbl = Label.new()
	_drive_lbl.text = I18n.t("drive_ready")
	_drive_lbl.add_theme_font_size_override("font_size", 12)
	_drive_lbl.add_theme_color_override("font_color", UITheme.TEXT_SUB)
	d_meta.add_child(_drive_lbl)

	var up_b: Button = Button.new()
	up_b.text = I18n.t("btn_drive_upload")
	UITheme.style_button(up_b, UITheme.CYAN, true, 0.08)
	up_b.pressed.connect(func():
		AudioSynth.play("click")
		SaveManager.trigger_drive_upload()
	)
	dh.add_child(up_b)

	var dl_b: Button = Button.new()
	dl_b.text = I18n.t("btn_drive_restore")
	UITheme.style_button(dl_b, UITheme.GOLD, false, 0.08)
	dl_b.pressed.connect(func():
		AudioSynth.play("click")
		SaveManager.trigger_drive_restore()
	)
	dh.add_child(dl_b)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ENTER or event.keycode == KEY_KP_ENTER:
			AudioSynth.play("slash")
			emit_signal("slot_entered", SaveManager.active_slot)
