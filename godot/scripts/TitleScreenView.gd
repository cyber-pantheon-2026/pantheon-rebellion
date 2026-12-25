extends Control

signal slot_entered(slot_num: int)

var _drive_lbl: Label = null

func _ready() -> void:
	I18n.locale_changed.connect(_rebuild)
	SaveManager.slots_changed.connect(func(): _rebuild(""))
	SaveManager.drive_status_changed.connect(_on_drive_msg)
	_rebuild("")

func _exit_tree() -> void:
	if I18n.locale_changed.is_connected(_rebuild):
		I18n.locale_changed.disconnect(_rebuild)
	if SaveManager.drive_status_changed.is_connected(_on_drive_msg):
		SaveManager.drive_status_changed.disconnect(_on_drive_msg)

func _on_drive_msg(msg: String) -> void:
	if _drive_lbl and is_instance_valid(_drive_lbl):
		_drive_lbl.text = msg

func _rebuild(_loc: String) -> void:
	for ch in get_children():
		ch.queue_free()

	var bg: ColorRect = ColorRect.new()
	bg.color = UITheme.BG_VOID
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)

	var margin: MarginContainer = MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	margin.add_theme_constant_override("margin_left", 40)
	margin.add_theme_constant_override("margin_right", 40)
	margin.add_theme_constant_override("margin_top", 28)
	margin.add_theme_constant_override("margin_bottom", 28)
	add_child(margin)

	var root_v: VBoxContainer = VBoxContainer.new()
	root_v.add_theme_constant_override("separation", 18)
	margin.add_child(root_v)

	# Top Bar: Title + Language
	var top_h: HBoxContainer = HBoxContainer.new()
	top_h.add_theme_constant_override("separation", 12)
	root_v.add_child(top_h)

	var tv: VBoxContainer = VBoxContainer.new()
	tv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_h.add_child(tv)

	var title_l: Label = Label.new()
	title_l.text = I18n.t("title")
	title_l.add_theme_font_size_override("font_size", 34)
	title_l.add_theme_color_override("font_color", UITheme.CRIMSON)
	tv.add_child(title_l)

	var sub_l: Label = Label.new()
	sub_l.text = I18n.t("subtitle")
	sub_l.add_theme_font_size_override("font_size", 15)
	sub_l.add_theme_color_override("font_color", UITheme.CYAN)
	tv.add_child(sub_l)

	for pair in [["zh-TW", "繁體中文"], ["en", "English"], ["ja", "日本語"]]:
		var lb: Button = Button.new()
		lb.text = str(pair[1])
		var code: String = str(pair[0])
		UITheme.style_button(lb, UITheme.CYAN, I18n.locale == code)
		lb.pressed.connect(func():
			AudioSynth.play("click")
			I18n.set_locale(code)
		)
		top_h.add_child(lb)

	# 3-Slot Local Save Panel
	var slots_panel: PanelContainer = PanelContainer.new()
	slots_panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
	slots_panel.add_theme_stylebox_override("panel", UITheme.make_panel(UITheme.BG_PANEL, UITheme.CRIMSON, 12, 18))
	root_v.add_child(slots_panel)

	var sv: VBoxContainer = VBoxContainer.new()
	sv.add_theme_constant_override("separation", 12)
	slots_panel.add_child(sv)

	var st_lbl: Label = Label.new()
	st_lbl.text = I18n.t("slot_title")
	st_lbl.add_theme_font_size_override("font_size", 18)
	st_lbl.add_theme_color_override("font_color", UITheme.GOLD)
	sv.add_child(st_lbl)

	var slot_row: HBoxContainer = HBoxContainer.new()
	slot_row.size_flags_vertical = Control.SIZE_EXPAND_FILL
	slot_row.add_theme_constant_override("separation", 14)
	sv.add_child(slot_row)

	for slot_num in [1, 2, 3]:
		var s: Dictionary = SaveManager.get_slot(slot_num)
		var card: PanelContainer = PanelContainer.new()
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var is_cur: bool = SaveManager.active_slot == slot_num
		card.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.11, 0.07, 0.16, 0.96), UITheme.CYAN if is_cur else UITheme.CRIMSON_DIM, 10, 14))
		slot_row.add_child(card)

		var cv: VBoxContainer = VBoxContainer.new()
		cv.add_theme_constant_override("separation", 10)
		card.add_child(cv)

		var head_l: Label = Label.new()
		head_l.text = I18n.tf("slot_label", [slot_num])
		head_l.add_theme_font_size_override("font_size", 20)
		head_l.add_theme_color_override("font_color", UITheme.CYAN if is_cur else UITheme.GOLD)
		cv.add_child(head_l)

		var info_l: Label = Label.new()
		info_l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		info_l.size_flags_vertical = Control.SIZE_EXPAND_FILL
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
		cv.add_child(info_l)

		var play_b: Button = Button.new()
		play_b.text = I18n.tf("btn_play_slot", [slot_num])
		play_b.custom_minimum_size = Vector2(0, 44)
		UITheme.style_button(play_b, UITheme.CRIMSON, true)
		play_b.pressed.connect(func():
			AudioSynth.play("slash")
			emit_signal("slot_entered", slot_num)
		)
		cv.add_child(play_b)

		var clr_b: Button = Button.new()
		clr_b.text = I18n.t("btn_reset_slot")
		clr_b.disabled = not bool(s["initialized"])
		UITheme.style_button(clr_b, UITheme.STEEL, false)
		clr_b.pressed.connect(func():
			AudioSynth.play("click")
			SaveManager.clear_slot(slot_num)
		)
		cv.add_child(clr_b)

	# Independent Google Drive 3-Slot Snapshot Bar
	var drive_panel: PanelContainer = PanelContainer.new()
	drive_panel.add_theme_stylebox_override("panel", UITheme.make_panel(UITheme.BG_PANEL, UITheme.CYAN, 10, 14))
	root_v.add_child(drive_panel)

	var dh: HBoxContainer = HBoxContainer.new()
	dh.add_theme_constant_override("separation", 12)
	drive_panel.add_child(dh)

	var d_meta: VBoxContainer = VBoxContainer.new()
	d_meta.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dh.add_child(d_meta)

	var dt_l: Label = Label.new()
	dt_l.text = I18n.t("drive_title")
	dt_l.add_theme_font_size_override("font_size", 16)
	dt_l.add_theme_color_override("font_color", UITheme.CYAN)
	d_meta.add_child(dt_l)

	_drive_lbl = Label.new()
	_drive_lbl.text = I18n.t("drive_ready")
	_drive_lbl.add_theme_font_size_override("font_size", 13)
	_drive_lbl.add_theme_color_override("font_color", UITheme.TEXT_SUB)
	d_meta.add_child(_drive_lbl)

	var up_b: Button = Button.new()
	up_b.text = I18n.t("btn_drive_upload")
	UITheme.style_button(up_b, UITheme.CYAN, true)
	up_b.pressed.connect(func():
		AudioSynth.play("click")
		SaveManager.trigger_drive_upload()
	)
	dh.add_child(up_b)

	var dl_b: Button = Button.new()
	dl_b.text = I18n.t("btn_drive_restore")
	UITheme.style_button(dl_b, UITheme.GOLD, false)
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
