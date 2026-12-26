class_name UITheme
extends RefCounted

const BG_VOID := Color(0.035, 0.020, 0.050, 1.0)
const BG_PANEL := Color(0.068, 0.042, 0.095, 0.92)
const BG_PANEL_DEEP := Color(0.045, 0.028, 0.068, 0.95)
const CRIMSON := Color(0.94, 0.15, 0.31, 1.0)
const CRIMSON_BRIGHT := Color(1.0, 0.28, 0.44, 1.0)
const CRIMSON_DIM := Color(0.56, 0.12, 0.24, 0.82)
const CYAN := Color(0.18, 0.88, 1.0, 1.0)
const GOLD := Color(0.96, 0.77, 0.32, 1.0)
const GOLD_DARK := Color(0.52, 0.38, 0.14, 0.92)
const STEEL := Color(0.76, 0.81, 0.90, 1.0)
const STEEL_DARK := Color(0.34, 0.37, 0.46, 0.88)
const TEXT_MAIN := Color(0.97, 0.96, 0.99, 1.0)
const TEXT_SUB := Color(0.74, 0.71, 0.82, 1.0)

static func make_panel(bg: Color = BG_PANEL, border: Color = CRIMSON_DIM, radius: int = 2, pad: int = 12) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.border_width_top = 2
	sb.border_width_bottom = 2
	sb.set_corner_radius_all(radius)
	sb.shadow_color = Color(0.0, 0.0, 0.0, 0.52)
	sb.shadow_size = 6
	sb.shadow_offset = Vector2(0, 3)
	sb.content_margin_left = pad
	sb.content_margin_right = pad
	sb.content_margin_top = pad
	sb.content_margin_bottom = pad
	return sb

static func make_btn(bg: Color, border: Color, radius: int = 2, skew_x: float = 0.0) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(1)
	sb.border_width_left = 3
	sb.border_width_right = 3
	sb.set_corner_radius_all(radius)
	sb.skew = Vector2(skew_x, 0.0)
	sb.shadow_color = Color(0.0, 0.0, 0.0, 0.45)
	sb.shadow_size = 4
	sb.shadow_offset = Vector2(0, 2)
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	sb.content_margin_top = 7
	sb.content_margin_bottom = 7
	return sb

static func style_button(btn: Button, accent: Color = CRIMSON, primary: bool = false, skew_x: float = 0.08) -> void:
	var n_bg: Color = accent.darkened(0.62) if primary else Color(0.09, 0.06, 0.13, 0.94)
	var h_bg: Color = accent.darkened(0.38) if primary else Color(0.16, 0.10, 0.22, 0.98)
	var p_bg: Color = accent.darkened(0.76)
	var d_bg: Color = Color(0.07, 0.06, 0.10, 0.55)
	var bdr: Color = accent if primary else Color(accent.r, accent.g, accent.b, 0.65)
	btn.add_theme_stylebox_override("normal", make_btn(n_bg, bdr, 1, skew_x))
	btn.add_theme_stylebox_override("hover", make_btn(h_bg, accent.lightened(0.25), 1, skew_x))
	btn.add_theme_stylebox_override("pressed", make_btn(p_bg, GOLD, 1, skew_x))
	btn.add_theme_stylebox_override("disabled", make_btn(d_bg, Color(0.30, 0.26, 0.36, 0.42), 1, skew_x))
	btn.add_theme_stylebox_override("focus", make_btn(h_bg, GOLD, 1, skew_x))
	btn.add_theme_color_override("font_color", TEXT_MAIN)
	btn.add_theme_color_override("font_hover_color", Color.WHITE)
	btn.add_theme_color_override("font_pressed_color", GOLD)
	btn.add_theme_color_override("font_disabled_color", Color(0.50, 0.46, 0.58, 0.72))
	btn.add_theme_color_override("font_outline_color", Color(0.02, 0.01, 0.04, 0.9))
	btn.add_theme_constant_override("outline_size", 2)

static func apply_crisp_outline(lbl: Label, outline_sz: int = 3, col: Color = Color(0.02, 0.01, 0.04, 0.95)) -> void:
	lbl.add_theme_color_override("font_outline_color", col)
	lbl.add_theme_constant_override("outline_size", outline_sz)
	lbl.add_theme_color_override("font_shadow_color", Color(0.0, 0.0, 0.0, 0.72))
	lbl.add_theme_constant_override("shadow_offset_x", 2)
	lbl.add_theme_constant_override("shadow_offset_y", 2)

static var _shared_theme: Theme = null

static func create_theme() -> Theme:
	if _shared_theme:
		return _shared_theme
	var theme: Theme = Theme.new()
	var latin_font: FontFile = load("res://assets/fonts/LatinSans.ttf")
	var cjk_font: FontFile = load("res://assets/fonts/DroidSansFallbackFull.ttf")
	if latin_font and cjk_font:
		latin_font.fallbacks = [cjk_font]
		theme.default_font = latin_font
	elif cjk_font:
		theme.default_font = cjk_font
	theme.default_font_size = 15
	theme.set_color("font_color", "Label", TEXT_MAIN)
	theme.set_stylebox("panel", "PanelContainer", make_panel())
	_shared_theme = theme
	return _shared_theme
