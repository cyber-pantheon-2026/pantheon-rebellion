extends Control

signal launch_stage(stage_id: String)
signal back_to_title()
signal replay_intro()

var selected_stage: String = "plaza"

func _ready() -> void:
	I18n.locale_changed.connect(_rebuild)
	SaveManager.slots_changed.connect(func(): _rebuild(""))
	_rebuild("")

func _exit_tree() -> void:
	if I18n.locale_changed.is_connected(_rebuild):
		I18n.locale_changed.disconnect(_rebuild)

func _rebuild(_loc: String) -> void:
	for ch in get_children():
		ch.queue_free()

	var s: Dictionary = SaveManager.get_slot()
	var cleared: Array = s["cleared_stages"] as Array
	var unlocked: Array = s["unlocked_chars"] as Array
	var main_cnt: int = SaveManager.get_main_rescued_count()

	var bg: ColorRect = ColorRect.new()
	bg.color = UITheme.BG_VOID
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)

	var margin: MarginContainer = MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	margin.add_theme_constant_override("margin_left", 22)
	margin.add_theme_constant_override("margin_right", 22)
	margin.add_theme_constant_override("margin_top", 16)
	margin.add_theme_constant_override("margin_bottom", 16)
	add_child(margin)

	var root_v: VBoxContainer = VBoxContainer.new()
	root_v.add_theme_constant_override("separation", 12)
	margin.add_child(root_v)

	# Header
	var top_panel: PanelContainer = PanelContainer.new()
	top_panel.add_theme_stylebox_override("panel", UITheme.make_panel(UITheme.BG_PANEL, UITheme.CRIMSON, 10, 10))
	root_v.add_child(top_panel)

	var top_h: HBoxContainer = HBoxContainer.new()
	top_h.add_theme_constant_override("separation", 10)
	top_panel.add_child(top_h)

	var hl: Label = Label.new()
	hl.text = "%s  |  %s  |  %s" % [
		I18n.t("hub_title"),
		I18n.tf("slot_label", [SaveManager.active_slot]),
		I18n.tf("hub_rescued", [main_cnt])
	]
	hl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hl.add_theme_color_override("font_color", UITheme.GOLD)
	top_h.add_child(hl)

	for pair in [["zh-TW", "繁中"], ["en", "EN"], ["ja", "日本語"]]:
		var lb: Button = Button.new()
		lb.text = str(pair[1])
		var code: String = str(pair[0])
		UITheme.style_button(lb, UITheme.CYAN, I18n.locale == code)
		lb.pressed.connect(func():
			AudioSynth.play("click")
			I18n.set_locale(code)
		)
		top_h.add_child(lb)

	var intro_b: Button = Button.new()
	intro_b.text = I18n.t("hub_replay_intro")
	UITheme.style_button(intro_b, UITheme.STEEL, false)
	intro_b.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("replay_intro")
	)
	top_h.add_child(intro_b)

	var back_b: Button = Button.new()
	back_b.text = I18n.t("hub_back_title")
	UITheme.style_button(back_b, UITheme.CRIMSON_DIM, false)
	back_b.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("back_to_title")
	)
	top_h.add_child(back_b)

	# Body: Left 7-Stage Map | Right Checkpoint Tag-Team & Quick Slot Switch
	var body_h: HBoxContainer = HBoxContainer.new()
	body_h.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body_h.add_theme_constant_override("separation", 14)
	root_v.add_child(body_h)

	# Left: 7 Chapters
	var map_panel: PanelContainer = PanelContainer.new()
	map_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	map_panel.size_flags_stretch_ratio = 1.35
	map_panel.add_theme_stylebox_override("panel", UITheme.make_panel(UITheme.BG_PANEL, UITheme.CRIMSON_DIM, 12, 14))
	body_h.add_child(map_panel)

	var map_v: VBoxContainer = VBoxContainer.new()
	map_v.add_theme_constant_override("separation", 8)
	map_panel.add_child(map_v)

	for st in SaveManager.STAGES:
		var sid: String = str(st["id"])
		var is_open: bool = SaveManager.is_stage_unlocked(sid)
		var is_clear: bool = cleared.has(sid)
		var b: Button = Button.new()
		var mark: String = I18n.t("tag_clear") if is_clear else (I18n.t("tag_locked") if not is_open else "")
		b.text = mark + I18n.t("stage_" + sid) + "  |  " + I18n.t("tag_boss") + ": " + str(st["boss"])
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.disabled = not is_open
		UITheme.style_button(b, st["accent"] as Color, selected_stage == sid and is_open)
		b.pressed.connect(func():
			AudioSynth.play("click")
			selected_stage = sid
			_rebuild("")
		)
		map_v.add_child(b)

	var secret_note: Label = Label.new()
	secret_note.text = "* " + I18n.t("hub_secret_note")
	secret_note.add_theme_font_size_override("font_size", 12)
	secret_note.add_theme_color_override("font_color", UITheme.GOLD)
	map_v.add_child(secret_note)

	var deploy_btn: Button = Button.new()
	var can_deploy: bool = SaveManager.is_stage_unlocked(selected_stage)
	deploy_btn.text = I18n.t("hub_enter_stage") + " — " + I18n.t("stage_" + selected_stage)
	deploy_btn.disabled = not can_deploy
	deploy_btn.custom_minimum_size = Vector2(0, 50)
	deploy_btn.add_theme_font_size_override("font_size", 17)
	UITheme.style_button(deploy_btn, UITheme.CRIMSON, true)
	deploy_btn.pressed.connect(func():
		AudioSynth.play("slash")
		emit_signal("launch_stage", selected_stage)
	)
	map_v.add_child(deploy_btn)

	# Right: Checkpoint 2-Character Tag Team Selector + Quick Slot Switch
	var tag_panel: PanelContainer = PanelContainer.new()
	tag_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tag_panel.add_theme_stylebox_override("panel", UITheme.make_panel(UITheme.BG_PANEL, UITheme.CYAN, 12, 14))
	body_h.add_child(tag_panel)

	var tv: VBoxContainer = VBoxContainer.new()
	tv.add_theme_constant_override("separation", 10)
	tag_panel.add_child(tv)

	var tt: Label = Label.new()
	tt.text = I18n.t("hub_tag_title")
	tt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tt.add_theme_font_size_override("font_size", 16)
	tt.add_theme_color_override("font_color", UITheme.CYAN)
	tv.add_child(tt)

	var cur_p: String = str(s["tag_primary"])
	var cur_s: String = str(s["tag_secondary"])
	var loadout_l: Label = Label.new()
	loadout_l.text = "%s: %s\n%s: %s" % [
		I18n.t("hub_primary"), I18n.t("char_" + cur_p),
		I18n.t("hub_secondary"), I18n.t("char_" + cur_s) if cur_s != "" else "-"
	]
	loadout_l.add_theme_color_override("font_color", UITheme.GOLD)
	tv.add_child(loadout_l)

	for cid in ["deepseek", "gemini", "chatgpt", "claude", "grok", "muse"]:
		var is_u: bool = unlocked.has(cid)
		var row: HBoxContainer = HBoxContainer.new()
		row.add_theme_constant_override("separation", 6)
		tv.add_child(row)

		var cl: Label = Label.new()
		cl.text = I18n.t("char_" + cid) if is_u else ("??? (" + cid.to_upper() + ")")
		cl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cl.add_theme_color_override("font_color", UITheme.TEXT_MAIN if is_u else UITheme.TEXT_SUB)
		row.add_child(cl)

		var p_btn: Button = Button.new()
		p_btn.text = "1P"
		p_btn.disabled = not is_u
		UITheme.style_button(p_btn, UITheme.CRIMSON, cur_p == cid)
		p_btn.pressed.connect(func():
			AudioSynth.play("tag")
			var nxt_s: String = cur_s if cur_s != cid else ""
			SaveManager.set_tag_team(cid, nxt_s)
		)
		row.add_child(p_btn)

		var s_btn: Button = Button.new()
		s_btn.text = "2P"
		s_btn.disabled = (not is_u) or (cur_p == cid)
		UITheme.style_button(s_btn, UITheme.CYAN, cur_s == cid)
		s_btn.pressed.connect(func():
			AudioSynth.play("tag")
			SaveManager.set_tag_team(cur_p, "" if cur_s == cid else cid)
		)
		row.add_child(s_btn)

	# Quick 3-Slot Local Switcher at Checkpoint
	var slot_sep: HSeparator = HSeparator.new()
	tv.add_child(slot_sep)
	var sw_row: HBoxContainer = HBoxContainer.new()
	sw_row.add_theme_constant_override("separation", 8)
	tv.add_child(sw_row)
	for sn in [1, 2, 3]:
		var sb: Button = Button.new()
		sb.text = I18n.tf("slot_label", [sn])
		sb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		UITheme.style_button(sb, UITheme.GOLD, SaveManager.active_slot == sn)
		sb.pressed.connect(func():
			AudioSynth.play("click")
			SaveManager.select_slot(sn)
		)
		sw_row.add_child(sb)

	SaveManager.sync_web_debug({"selectedStage": selected_stage})

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_ENTER:
			if SaveManager.is_stage_unlocked(selected_stage):
				AudioSynth.play("slash")
				emit_signal("launch_stage", selected_stage)
