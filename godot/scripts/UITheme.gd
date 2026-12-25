class_name UITheme
extends RefCounted

const BG_VOID := Color(0.04, 0.025, 0.055, 1.0)
const BG_PANEL := Color(0.085, 0.055, 0.115, 0.94)
const CRIMSON := Color(0.95, 0.18, 0.34, 1.0)
const CRIMSON_DIM := Color(0.62, 0.14, 0.26, 0.72)
const CYAN := Color(0.18, 0.88, 1.0, 1.0)
const GOLD := Color(0.98, 0.78, 0.32, 1.0)
const STEEL := Color(0.70, 0.75, 0.86, 1.0)
const TEXT_MAIN := Color(0.96, 0.95, 0.98, 1.0)
const TEXT_SUB := Color(0.75, 0.72, 0.82, 1.0)

static func make_panel(bg: Color = BG_PANEL, border: Color = CRIMSON_DIM, radius: int = 8, pad: int = 12) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = pad
	sb.content_margin_right = pad
	sb.content_margin_top = pad
	sb.content_margin_bottom = pad
	return sb

static func make_btn(bg: Color, border: Color, radius: int = 6) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	return sb

static func style_button(btn: Button, accent: Color = CRIMSON, primary: bool = false) -> void:
	var n_bg: Color = accent.darkened(0.60) if primary else Color(0.11, 0.08, 0.16, 0.95)
	var h_bg: Color = accent.darkened(0.40) if primary else Color(0.17, 0.12, 0.24, 0.98)
	var p_bg: Color = accent.darkened(0.74)
	var d_bg: Color = Color(0.09, 0.08, 0.12, 0.60)
	btn.add_theme_stylebox_override("normal", make_btn(n_bg, accent if primary else CRIMSON_DIM))
	btn.add_theme_stylebox_override("hover", make_btn(h_bg, accent))
	btn.add_theme_stylebox_override("pressed", make_btn(p_bg, accent.lightened(0.2)))
	btn.add_theme_stylebox_override("disabled", make_btn(d_bg, Color(0.32, 0.28, 0.36, 0.45)))
	btn.add_theme_color_override("font_color", TEXT_MAIN)
	btn.add_theme_color_override("font_hover_color", Color.WHITE)
	btn.add_theme_color_override("font_disabled_color", Color(0.52, 0.48, 0.58, 0.78))

static func create_theme() -> Theme:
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
	return theme
