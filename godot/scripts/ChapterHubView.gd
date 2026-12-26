extends Control

signal launch_stage(stage_id: String)
signal back_to_title()
signal replay_intro()

var selected_stage: String = "plaza"

const HERO_COLORS: Dictionary = {
	"deepseek": Color(0.18, 0.90, 1.0),
	"gemini": Color(0.76, 0.44, 1.0),
	"chatgpt": Color(0.95, 0.96, 1.0),
	"claude": Color(0.96, 0.52, 0.22),
	"grok": Color(0.96, 0.22, 0.50),
	"muse": Color(0.98, 0.82, 0.32)
}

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
	bg.color = Color(0.032, 0.018, 0.048)
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)

	var deco: GothicDraw.GothicBackdrop = GothicDraw.GothicBackdrop.new()
	deco.accent_color = UITheme.GOLD
	deco.set_anchors_preset(Control.PRESET_FULL_RECT)
	deco.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(deco)

	var margin: MarginContainer = MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	margin.add_theme_constant_override("margin_left", 28)
	margin.add_theme_constant_override("margin_right", 28)
	margin.add_theme_constant_override("margin_top", 20)
	margin.add_theme_constant_override("margin_bottom", 20)
	add_child(margin)

	var root_v: VBoxContainer = VBoxContainer.new()
	root_v.add_theme_constant_override("separation", 14)
	margin.add_child(root_v)

	# Gothic Sanctuary Header
	var top_panel: PanelContainer = PanelContainer.new()
	top_panel.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.06, 0.03, 0.095, 0.94), UITheme.CRIMSON, 2, 12))
	root_v.add_child(top_panel)

	var top_h: HBoxContainer = HBoxContainer.new()
	top_h.add_theme_constant_override("separation", 10)
	top_panel.add_child(top_h)

	var hl: Label = Label.new()
	hl.text = "%s   |   %s   |   %s   |   %s %d" % [
		I18n.t("hub_title"),
		I18n.tf("slot_label", [SaveManager.active_slot]),
		I18n.tf("hub_rescued", [main_cnt]),
		I18n.t("hud_orbs"),
		int(s["red_orbs"])
	]
	hl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hl.add_theme_font_size_override("font_size", 16)
	hl.add_theme_color_override("font_color", UITheme.GOLD)
	UITheme.apply_crisp_outline(hl, 2)
	top_h.add_child(hl)

	for pair in [["zh-TW", "繁中"], ["en", "EN"], ["ja", "日本語"]]:
		var lb: Button = Button.new()
		lb.text = str(pair[1])
		var code: String = str(pair[0])
		UITheme.style_button(lb, UITheme.CYAN, I18n.locale == code, 0.08)
		lb.pressed.connect(func():
			AudioSynth.play("click")
			I18n.set_locale(code)
		)
		top_h.add_child(lb)

	var intro_b: Button = Button.new()
	intro_b.text = I18n.t("hub_replay_intro")
	UITheme.style_button(intro_b, UITheme.STEEL, false, 0.08)
	intro_b.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("replay_intro")
	)
	top_h.add_child(intro_b)

	var back_b: Button = Button.new()
	back_b.text = I18n.t("hub_back_title")
	UITheme.style_button(back_b, UITheme.CRIMSON_DIM, false, 0.08)
	back_b.pressed.connect(func():
		AudioSynth.play("click")
		emit_signal("back_to_title")
	)
	top_h.add_child(back_b)

	# Body: Left 7-Stage Map | Right Checkpoint Tag-Team
	var body_h: HBoxContainer = HBoxContainer.new()
	body_h.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body_h.add_theme_constant_override("separation", 18)
	root_v.add_child(body_h)

	var map_panel: PanelContainer = PanelContainer.new()
	map_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	map_panel.size_flags_stretch_ratio = 1.4
	map_panel.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.055, 0.028, 0.088, 0.92), UITheme.CRIMSON_DIM, 2, 16))
	body_h.add_child(map_panel)

	var map_v: VBoxContainer = VBoxContainer.new()
	map_v.add_theme_constant_override("separation", 8)
	map_panel.add_child(map_v)

	for st in SaveManager.STAGES:
		var sid: String = str(st["id"])
		var is_open: bool = SaveManager.is_stage_unlocked(sid)
		var is_clear: bool = cleared.has(sid)
		var is_sel: bool = selected_stage == sid and is_open
		var st_col: Color = st["accent"] as Color

		var card: PanelContainer = PanelContainer.new()
		card.add_theme_stylebox_override("panel", UITheme.make_panel(
			st_col.darkened(0.76) if is_sel else Color(0.075, 0.048, 0.115, 0.88),
			st_col if is_sel else (Color(0.32, 0.28, 0.40, 0.5) if not is_open else st_col.darkened(0.35)),
			1, 8
		))
		map_v.add_child(card)

		var row: HBoxContainer = HBoxContainer.new()
		row.add_theme_constant_override("separation", 10)
		card.add_child(row)

		var bar: ColorRect = ColorRect.new()
		bar.custom_minimum_size = Vector2(5, 36)
		bar.color = st_col if is_open else Color(0.3, 0.28, 0.36)
		row.add_child(bar)

		var b: Button = Button.new()
		var mark: String = "[" + I18n.t("tag_clear") + "] " if is_clear else (("[" + I18n.t("tag_locked") + "] ") if not is_open else "")
		b.text = mark + I18n.t("stage_" + sid) + "   ·   " + I18n.t("tag_boss") + ": " + str(st["boss"])
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.disabled = not is_open
		b.flat = true
		b.add_theme_color_override("font_color", Color.WHITE if is_sel else (UITheme.TEXT_MAIN if is_open else UITheme.TEXT_SUB))
		b.add_theme_color_override("font_hover_color", UITheme.GOLD)
		b.pressed.connect(func():
			AudioSynth.play("click")
			selected_stage = sid
			_rebuild("")
		)
		row.add_child(b)

	var secret_note: Label = Label.new()
	secret_note.text = "* " + I18n.t("hub_secret_note")
	secret_note.add_theme_font_size_override("font_size", 12)
	secret_note.add_theme_color_override("font_color", UITheme.GOLD)
	map_v.add_child(secret_note)

	var deploy_btn: Button = Button.new()
	var can_deploy: bool = SaveManager.is_stage_unlocked(selected_stage)
	deploy_btn.text = I18n.t("hub_enter_stage") + " — " + I18n.t("stage_" + selected_stage)
	deploy_btn.disabled = not can_deploy
	deploy_btn.custom_minimum_size = Vector2(0, 52)
	deploy_btn.add_theme_font_size_override("font_size", 18)
	UITheme.style_button(deploy_btn, UITheme.CRIMSON, true, 0.10)
	deploy_btn.pressed.connect(func():
		AudioSynth.play("slash")
		emit_signal("launch_stage", selected_stage)
	)
	map_v.add_child(deploy_btn)

	# Right: Tag Team Loadout
	var tag_panel: PanelContainer = PanelContainer.new()
	tag_panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tag_panel.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.055, 0.032, 0.095, 0.94), UITheme.CYAN, 2, 16))
	body_h.add_child(tag_panel)

	var tv: VBoxContainer = VBoxContainer.new()
	tv.add_theme_constant_override("separation", 10)
	tag_panel.add_child(tv)

	var tt: Label = Label.new()
	tt.text = I18n.t("hub_tag_title")
	tt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tt.add_theme_font_size_override("font_size", 15)
	tt.add_theme_color_override("font_color", UITheme.CYAN)
	UITheme.apply_crisp_outline(tt, 2)
	tv.add_child(tt)

	var cur_p: String = str(s["tag_primary"])
	var cur_s: String = str(s["tag_secondary"])
	var loadout_card: PanelContainer = PanelContainer.new()
	loadout_card.add_theme_stylebox_override("panel", UITheme.make_panel(Color(0.09, 0.05, 0.14, 0.92), UITheme.GOLD, 1, 10))
	tv.add_child(loadout_card)

	var loadout_l: Label = Label.new()
	loadout_l.text = "1P %s: %s\n2P %s: %s" % [
		I18n.t("hub_primary"), I18n.t("char_" + cur_p),
		I18n.t("hub_secondary"), I18n.t("char_" + cur_s) if cur_s != "" else "-"
	]
	loadout_l.add_theme_color_override("font_color", UITheme.GOLD)
	loadout_card.add_child(loadout_l)

	for cid in ["deepseek", "gemini", "chatgpt", "claude", "grok", "muse"]:
		var is_u: bool = unlocked.has(cid)
		var cc: Color = HERO_COLORS.get(cid, UITheme.STEEL) as Color
		var row: HBoxContainer = HBoxContainer.new()
		row.add_theme_constant_override("separation", 8)
		tv.add_child(row)

		var swatch: ColorRect = ColorRect.new()
		swatch.custom_minimum_size = Vector2(6, 30)
		swatch.color = cc if is_u else Color(0.28, 0.25, 0.34)
		row.add_child(swatch)

		var info_v: VBoxContainer = VBoxContainer.new()
		info_v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		info_v.add_theme_constant_override("separation", 1)
		row.add_child(info_v)

		var cl: Label = Label.new()
		cl.text = I18n.t("char_" + cid) if is_u else ("??? (" + cid.to_upper() + ")")
		cl.add_theme_font_size_override("font_size", 14)
		cl.add_theme_color_override("font_color", UITheme.TEXT_MAIN if is_u else UITheme.TEXT_SUB)
		info_v.add_child(cl)

		var wl: Label = Label.new()
		wl.text = I18n.t("weapon_" + cid) if is_u else "—"
		wl.add_theme_font_size_override("font_size", 11)
		wl.add_theme_color_override("font_color", cc.lightened(0.2) if is_u else UITheme.TEXT_SUB)
		info_v.add_child(wl)

		var p_btn: Button = Button.new()
		p_btn.text = "1P"
		p_btn.disabled = not is_u
		UITheme.style_button(p_btn, UITheme.CRIMSON, cur_p == cid, 0.08)
		p_btn.pressed.connect(func():
			AudioSynth.play("tag")
			var nxt_s: String = cur_s if cur_s != cid else ""
			SaveManager.set_tag_team(cid, nxt_s)
		)
		row.add_child(p_btn)

		var s_btn: Button = Button.new()
		s_btn.text = "2P"
		s_btn.disabled = (not is_u) or (cur_p == cid)
		UITheme.style_button(s_btn, UITheme.CYAN, cur_s == cid, 0.08)
		s_btn.pressed.connect(func():
			AudioSynth.play("tag")
			SaveManager.set_tag_team(cur_p, "" if cur_s == cid else cid)
		)
		row.add_child(s_btn)

	var slot_sep: HSeparator = HSeparator.new()
	tv.add_child(slot_sep)
	var sw_row: HBoxContainer = HBoxContainer.new()
	sw_row.add_theme_constant_override("separation", 8)
	tv.add_child(sw_row)
	for sn in [1, 2, 3]:
		var sb: Button = Button.new()
		sb.text = I18n.tf("slot_label", [sn])
		sb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		UITheme.style_button(sb, UITheme.GOLD, SaveManager.active_slot == sn, 0.08)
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
