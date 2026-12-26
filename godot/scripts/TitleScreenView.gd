extends Control

signal slot_entered(slot_num: int)

var _world: Node3D = null
var _cam: Camera3D = null
var _hud_layer: CanvasLayer = null
var _drive_lbl: Label = null
var _show_slots_drawer: bool = false
var _t: float = 0.0

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_genshin_plaza_showcase()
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

func _build_genshin_plaza_showcase() -> void:
	_world = Node3D.new()
	add_child(_world)

	# Genshin Mondstadt golden-afternoon sunlit sky & crisp balanced exposure!
	var env_node: WorldEnvironment = WorldEnvironment.new()
	var env: Environment = Environment.new()
	var sky_mat: ProceduralSkyMaterial = ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.18, 0.50, 0.90)
	sky_mat.sky_horizon_color = Color(0.76, 0.89, 0.98)
	sky_mat.ground_bottom_color = Color(0.55, 0.64, 0.52)
	sky_mat.ground_horizon_color = Color(0.80, 0.90, 0.96)
	var sky: Sky = Sky.new()
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.58, 0.66, 0.82)
	env.ambient_light_energy = 0.25
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = 0.74
	env.fog_enabled = false
	env.glow_enabled = false
	env_node.environment = env
	_world.add_child(env_node)

	var sun: DirectionalLight3D = DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-34, 38, 0)
	sun.light_color = Color(1.0, 0.90, 0.76)
	sun.light_energy = 0.82
	sun.shadow_enabled = true
	sun.shadow_opacity = 0.44
	_world.add_child(sun)

	# Real Blender 5.3 Freedom Plaza + Animated Fountain Water!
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
				if cur is MeshInstance3D:
					var mi: MeshInstance3D = cur
					if mi.name.to_lower().find("water") >= 0 and wmat:
						mi.material_override = wmat
					elif mi.mesh:
						for si in range(mi.mesh.get_surface_count()):
							var bm: Material = mi.get_active_material(si)
							if bm is BaseMaterial3D:
								(bm as BaseMaterial3D).texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
				for ch in cur.get_children():
					stack.append(ch)

	# Heroine DeepSeek v2.2 standing heroically on sunlit cobblestone square in front of fountain
	var ds_scene: PackedScene = load("res://assets/models/deepseek.glb")
	if ds_scene:
		var ds: Node3D = ds_scene.instantiate() as Node3D
		ds.position = Vector3(0.0, 0.0, 9.2)
		ds.rotation_degrees.y = -18.0
		_preserve_v22_materials(ds)
		_world.add_child(ds)
		var ap: AnimationPlayer = _find_ap(ds)
		if ap and ap.has_animation("Idle"):
			ap.get_animation("Idle").loop_mode = Animation.LOOP_LINEAR
			ap.play("Idle")

	# Soft circular golden & sky-blue floating starlight dust (ZERO pink boxes!)
	var dust_gold: CPUParticles3D = CPUParticles3D.new()
	dust_gold.position = Vector3(0.0, 1.8, 7.6)
	dust_gold.amount = 36
	dust_gold.lifetime = 6.2
	dust_gold.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	dust_gold.emission_box_extents = Vector3(7.5, 2.2, 6.5)
	dust_gold.direction = Vector3(0.35, 0.25, 0.1)
	dust_gold.spread = 32.0
	dust_gold.gravity = Vector3(0, -0.02, 0)
	dust_gold.initial_velocity_min = 0.20
	dust_gold.initial_velocity_max = 0.55
	dust_gold.scale_amount_min = 0.55
	dust_gold.scale_amount_max = 1.25
	dust_gold.mesh = ParticleFX.make_billboard_quad(Color(1.0, 0.92, 0.62, 0.85), 0.17, true)
	_world.add_child(dust_gold)

	var dust_cyan: CPUParticles3D = CPUParticles3D.new()
	dust_cyan.position = Vector3(0.0, 1.4, 8.8)
	dust_cyan.amount = 18
	dust_cyan.lifetime = 5.4
	dust_cyan.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	dust_cyan.emission_box_extents = Vector3(4.2, 1.6, 3.6)
	dust_cyan.direction = Vector3(-0.2, 0.35, 0.1)
	dust_cyan.spread = 40.0
	dust_cyan.gravity = Vector3(0, 0.02, 0)
	dust_cyan.initial_velocity_min = 0.18
	dust_cyan.initial_velocity_max = 0.45
	dust_cyan.scale_amount_min = 0.5
	dust_cyan.scale_amount_max = 1.15
	dust_cyan.mesh = ParticleFX.make_billboard_quad(Color(0.55, 0.90, 1.0, 0.72), 0.16, false)
	_world.add_child(dust_cyan)

	_cam = Camera3D.new()
	_cam.fov = 44.0
	_world.add_child(_cam)
	_update_orbit_camera()

func _preserve_v22_materials(node: Node) -> void:
	var stack: Array[Node] = [node]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D:
			var mi: MeshInstance3D = cur
			if mi.mesh:
				for si in range(mi.mesh.get_surface_count()):
					var base_m: Material = mi.get_active_material(si)
					if base_m is BaseMaterial3D:
						var std: BaseMaterial3D = base_m as BaseMaterial3D
						std.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
						if std.emission_enabled and (mi.name == "Face" or mi.name == "Body"):
							std.emission_energy_multiplier = minf(std.emission_energy_multiplier, 0.38)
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

func _update_orbit_camera() -> void:
	if not _cam:
		return
	var ang: float = sin(_t * 0.24) * 0.44
	var radius: float = 4.65
	var center: Vector3 = Vector3(0.0, 1.18, 8.2)
	_cam.position = Vector3(sin(ang) * radius, 1.62 + sin(_t * 0.35) * 0.08, 9.2 + cos(ang) * radius)
	_cam.look_at(center)

func _process(delta: float) -> void:
	_t += delta
	_update_orbit_camera()

func _make_glass_style(bg_a: float = 0.56, border_col: Color = Color(0.96, 0.84, 0.52, 0.72), radius: int = 12, pad: int = 16) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = Color(0.07, 0.10, 0.18, bg_a)
	sb.border_color = border_col
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(radius)
	sb.shadow_color = Color(0.02, 0.04, 0.08, 0.34)
	sb.shadow_size = 12
	sb.shadow_offset = Vector2(0, 4)
	sb.content_margin_left = pad
	sb.content_margin_right = pad
	sb.content_margin_top = pad
	sb.content_margin_bottom = pad
	return sb

func _style_glass_btn(btn: Button, primary: bool = false, accent: Color = Color(0.96, 0.80, 0.38)) -> void:
	var n_bg: Color = Color(0.11, 0.16, 0.28, 0.80) if not primary else Color(0.10, 0.22, 0.36, 0.88)
	var h_bg: Color = Color(0.18, 0.26, 0.42, 0.90) if not primary else Color(0.14, 0.34, 0.52, 0.95)
	var p_bg: Color = Color(0.08, 0.12, 0.22, 0.95)
	btn.add_theme_stylebox_override("normal", _make_glass_style(n_bg.a, accent if primary else Color(0.82, 0.88, 0.98, 0.52), 20, 12))
	btn.add_theme_stylebox_override("hover", _make_glass_style(h_bg.a, accent.lightened(0.25), 20, 12))
	btn.add_theme_stylebox_override("pressed", _make_glass_style(p_bg.a, accent, 20, 12))
	btn.add_theme_stylebox_override("disabled", _make_glass_style(0.32, Color(0.55, 0.60, 0.72, 0.3), 20, 12))
	btn.add_theme_color_override("font_color", Color(0.98, 0.99, 1.0))
	btn.add_theme_color_override("font_hover_color", Color(1.0, 0.94, 0.72))
	btn.add_theme_color_override("font_outline_color", Color(0.04, 0.06, 0.14, 0.92))
	btn.add_theme_constant_override("outline_size", 2)

func _rebuild(_loc: String) -> void:
	if _hud_layer and is_instance_valid(_hud_layer):
		_hud_layer.queue_free()
	_hud_layer = CanvasLayer.new()
	_hud_layer.layer = 10
	add_child(_hud_layer)

	var root: Control = Control.new()
	root.theme = UITheme.create_theme()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_layer.add_child(root)

	# Smooth vertical bottom gradient scrim (NO hard horizontal seam!)
	var bot_grad: Gradient = Gradient.new()
	bot_grad.colors = PackedColorArray([Color(0.04, 0.07, 0.16, 0.0), Color(0.04, 0.07, 0.16, 0.48)])
	var bot_tex: GradientTexture2D = GradientTexture2D.new()
	bot_tex.gradient = bot_grad
	bot_tex.fill_from = Vector2(0.0, 0.0)
	bot_tex.fill_to = Vector2(0.0, 1.0)
	var bot_scrim: TextureRect = TextureRect.new()
	bot_scrim.texture = bot_tex
	bot_scrim.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bot_scrim.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	bot_scrim.offset_top = -210
	bot_scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(bot_scrim)

	# Smooth radial vignette in upper-left so title text pops sharply over bright sunlit roofs
	var ul_grad: Gradient = Gradient.new()
	ul_grad.colors = PackedColorArray([Color(0.04, 0.07, 0.18, 0.56), Color(0.04, 0.07, 0.18, 0.0)])
	var ul_tex: GradientTexture2D = GradientTexture2D.new()
	ul_tex.gradient = ul_grad
	ul_tex.fill = GradientTexture2D.FILL_RADIAL
	ul_tex.fill_from = Vector2(0.0, 0.0)
	ul_tex.fill_to = Vector2(0.9, 0.85)
	var ul_scrim: TextureRect = TextureRect.new()
	ul_scrim.texture = ul_tex
	ul_scrim.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	ul_scrim.set_anchors_preset(Control.PRESET_TOP_LEFT)
	ul_scrim.offset_right = 560
	ul_scrim.offset_bottom = 260
	ul_scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(ul_scrim)

	# Top-right minimal glass language pills
	var lang_h: HBoxContainer = HBoxContainer.new()
	lang_h.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	lang_h.offset_left = -286; lang_h.offset_right = -24; lang_h.offset_top = 18; lang_h.offset_bottom = 56
	lang_h.alignment = BoxContainer.ALIGNMENT_END
	lang_h.add_theme_constant_override("separation", 6)
	root.add_child(lang_h)

	for pair in [["zh-TW", "繁中"], ["en", "EN"], ["ja", "日本語"]]:
		var lb: Button = Button.new()
		lb.text = str(pair[1])
		var code: String = str(pair[0])
		_style_glass_btn(lb, I18n.locale == code, Color(0.96, 0.82, 0.44))
		lb.pressed.connect(func():
			AudioSynth.play("click")
			I18n.set_locale(code)
		)
		lang_h.add_child(lb)

	# Floating Elegant Logo anchored upper-left over sunlit sky (zero ugly solid box!)
	var logo_v: VBoxContainer = VBoxContainer.new()
	logo_v.position = Vector2(46, 36)
	logo_v.add_theme_constant_override("separation", 2)
	logo_v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(logo_v)

	var en_tag: Label = Label.new()
	en_tag.text = "CYBER PANTHEON  ·  " + I18n.t("title_en_sub")
	en_tag.add_theme_font_size_override("font_size", 12)
	en_tag.add_theme_color_override("font_color", Color(1.0, 0.90, 0.62))
	UITheme.apply_crisp_outline(en_tag, 3, Color(0.05, 0.08, 0.18, 0.92))
	logo_v.add_child(en_tag)

	var title_l: Label = Label.new()
	title_l.text = I18n.t("title")
	title_l.add_theme_font_size_override("font_size", 54)
	title_l.add_theme_color_override("font_color", Color(0.99, 0.98, 1.0))
	UITheme.apply_crisp_outline(title_l, 6, Color(0.06, 0.10, 0.24, 0.94))
	logo_v.add_child(title_l)

	var sub_l: Label = Label.new()
	sub_l.text = I18n.t("subtitle")
	sub_l.add_theme_font_size_override("font_size", 14)
	sub_l.add_theme_color_override("font_color", Color(0.86, 0.94, 1.0))
	UITheme.apply_crisp_outline(sub_l, 3, Color(0.04, 0.08, 0.20, 0.92))
	logo_v.add_child(sub_l)

	# Bottom-center minimal floating Genshin-style CTA Buttons
	var cta_row: HBoxContainer = HBoxContainer.new()
	cta_row.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	cta_row.offset_top = -98; cta_row.offset_bottom = -32
	cta_row.alignment = BoxContainer.ALIGNMENT_CENTER
	cta_row.add_theme_constant_override("separation", 16)
	root.add_child(cta_row)

	var play_main: Button = Button.new()
	var s_cur: Dictionary = SaveManager.get_slot(SaveManager.active_slot)
	play_main.text = I18n.tf("btn_play_slot", [SaveManager.active_slot]) if bool(s_cur["initialized"]) else (
		"踏入自由廣場" if I18n.locale == "zh-TW" else ("Enter Freedom Plaza" if I18n.locale == "en" else "自由広場へ出撃")
	)
	play_main.custom_minimum_size = Vector2(246, 54)
	play_main.add_theme_font_size_override("font_size", 19)
	_style_glass_btn(play_main, true, Color(0.98, 0.82, 0.42))
	play_main.pressed.connect(func():
		AudioSynth.play("slash")
		emit_signal("slot_entered", SaveManager.active_slot)
	)
	cta_row.add_child(play_main)

	var slots_toggle: Button = Button.new()
	slots_toggle.text = "存檔與雲端" if I18n.locale == "zh-TW" else ("Slots & Drive" if I18n.locale == "en" else "セーブ管理")
	slots_toggle.custom_minimum_size = Vector2(160, 50)
	slots_toggle.add_theme_font_size_override("font_size", 15)
	_style_glass_btn(slots_toggle, _show_slots_drawer, Color(0.45, 0.86, 1.0))
	slots_toggle.pressed.connect(func():
		AudioSynth.play("click")
		_show_slots_drawer = not _show_slots_drawer
		_rebuild("")
	)
	cta_row.add_child(slots_toggle)

	# Floating frosted-glass 3-slot drawer (only visible when toggled!)
	if _show_slots_drawer:
		var center: CenterContainer = CenterContainer.new()
		center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		root.add_child(center)

		var drawer: PanelContainer = PanelContainer.new()
		drawer.custom_minimum_size = Vector2(680, 0)
		drawer.add_theme_stylebox_override("panel", _make_glass_style(0.84, Color(0.96, 0.84, 0.50, 0.88), 16, 22))
		center.add_child(drawer)

		var dv: VBoxContainer = VBoxContainer.new()
		dv.add_theme_constant_override("separation", 12)
		drawer.add_child(dv)

		var dh_top: HBoxContainer = HBoxContainer.new()
		dv.add_child(dh_top)

		var dt: Label = Label.new()
		dt.text = I18n.t("slot_title")
		dt.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		dt.add_theme_font_size_override("font_size", 16)
		dt.add_theme_color_override("font_color", Color(0.98, 0.88, 0.58))
		dh_top.add_child(dt)

		var close_b: Button = Button.new()
		close_b.text = "X"
		_style_glass_btn(close_b, false, Color(0.96, 0.82, 0.44))
		close_b.pressed.connect(func():
			AudioSynth.play("click")
			_show_slots_drawer = false
			_rebuild("")
		)
		dh_top.add_child(close_b)

		for slot_num in [1, 2, 3]:
			var s: Dictionary = SaveManager.get_slot(slot_num)
			var is_cur: bool = SaveManager.active_slot == slot_num
			var card: PanelContainer = PanelContainer.new()
			card.add_theme_stylebox_override("panel", _make_glass_style(0.72, Color(0.38, 0.88, 1.0) if is_cur else Color(0.75, 0.80, 0.92, 0.35), 10, 12))
			dv.add_child(card)
			var row: HBoxContainer = HBoxContainer.new()
			row.add_theme_constant_override("separation", 10)
			card.add_child(row)
			var iv: VBoxContainer = VBoxContainer.new()
			iv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			row.add_child(iv)
			var hl: Label = Label.new()
			hl.text = ("> " if is_cur else "· ") + I18n.tf("slot_label", [slot_num])
			hl.add_theme_font_size_override("font_size", 16)
			hl.add_theme_color_override("font_color", Color(0.45, 0.92, 1.0) if is_cur else Color(0.98, 0.88, 0.58))
			iv.add_child(hl)
			var il: Label = Label.new()
			if bool(s["initialized"]):
				il.text = I18n.tf("slot_summary", [(s["cleared_stages"] as Array).size(), (s["unlocked_chars"] as Array).size(), int(s["red_orbs"])])
				il.add_theme_color_override("font_color", Color.WHITE)
			else:
				il.text = I18n.t("slot_empty")
				il.add_theme_color_override("font_color", Color(0.78, 0.84, 0.94))
			il.add_theme_font_size_override("font_size", 12)
			iv.add_child(il)

			var pb: Button = Button.new()
			pb.text = I18n.tf("btn_play_slot", [slot_num])
			_style_glass_btn(pb, true, Color(0.96, 0.80, 0.38))
			pb.pressed.connect(func():
				AudioSynth.play("slash")
				emit_signal("slot_entered", slot_num)
			)
			row.add_child(pb)

			var cb: Button = Button.new()
			cb.text = I18n.t("btn_reset_slot")
			cb.disabled = not bool(s["initialized"])
			_style_glass_btn(cb, false, Color(0.82, 0.88, 0.98))
			cb.pressed.connect(func():
				AudioSynth.play("click")
				SaveManager.clear_slot(slot_num)
			)
			row.add_child(cb)

		var dr_sep: HSeparator = HSeparator.new()
		dv.add_child(dr_sep)
		var dr_h: HBoxContainer = HBoxContainer.new()
		dr_h.add_theme_constant_override("separation", 10)
		dv.add_child(dr_h)
		var d_meta: VBoxContainer = VBoxContainer.new()
		d_meta.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		dr_h.add_child(d_meta)
		var dt_l: Label = Label.new()
		dt_l.text = I18n.t("drive_title")
		dt_l.add_theme_font_size_override("font_size", 13)
		dt_l.add_theme_color_override("font_color", Color(0.55, 0.92, 1.0))
		d_meta.add_child(dt_l)
		_drive_lbl = Label.new()
		_drive_lbl.text = I18n.t("drive_ready")
		_drive_lbl.add_theme_font_size_override("font_size", 11)
		_drive_lbl.add_theme_color_override("font_color", Color(0.82, 0.88, 0.96))
		d_meta.add_child(_drive_lbl)
		var up_b: Button = Button.new()
		up_b.text = I18n.t("btn_drive_upload")
		_style_glass_btn(up_b, true, Color(0.45, 0.88, 1.0))
		up_b.pressed.connect(func(): AudioSynth.play("click"); SaveManager.trigger_drive_upload())
		dr_h.add_child(up_b)
		var dl_b: Button = Button.new()
		dl_b.text = I18n.t("btn_drive_restore")
		_style_glass_btn(dl_b, false, Color(0.96, 0.82, 0.44))
		dl_b.pressed.connect(func(): AudioSynth.play("click"); SaveManager.trigger_drive_restore())
		dr_h.add_child(dl_b)

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ENTER or event.keycode == KEY_KP_ENTER:
			AudioSynth.play("slash")
			emit_signal("slot_entered", SaveManager.active_slot)
