class_name GothicDraw
extends RefCounted

# AAA DMC5 × Genshin Impact Hybrid HUD Widgets powered by Game Artist silver-carved PNG assets!

class GothicBackdrop extends Control:
	var pulse_t: float = 0.0
	var accent_color: Color = Color(0.94, 0.15, 0.31, 1.0)

	func _process(delta: float) -> void:
		pulse_t += delta
		queue_redraw()

	func _draw() -> void:
		var w: float = size.x
		var h: float = size.y
		for i in range(18):
			var u: float = float(i) / 18.0
			var x0: float = u * w * 0.72
			var sw: float = (w * 0.72) / 18.0 + 2.0
			var alpha: float = (1.0 - u) * (1.0 - u) * 0.90
			draw_rect(Rect2(x0, 0, sw, h), Color(0.03, 0.015, 0.045, alpha))
		draw_rect(Rect2(0, 0, w, 6.0), accent_color * Color(1, 1, 1, 0.75))
		draw_rect(Rect2(0, h - 6.0, w, 6.0), accent_color * Color(1, 1, 1, 0.65))
		var cx: float = w * 0.74
		var cy: float = h * 0.44
		var r_base: float = minf(w, h) * 0.31
		var glow_a: float = 0.14 + 0.04 * sin(pulse_t * 1.4)
		draw_arc(Vector2(cx, cy), r_base, 0, TAU, 72, Color(accent_color.r, accent_color.g, accent_color.b, glow_a), 3.0, true)
		draw_arc(Vector2(cx, cy), r_base * 0.88, 0, TAU, 64, Color(0.96, 0.77, 0.32, glow_a * 0.8), 1.5, true)
		for k in range(12):
			var ang: float = pulse_t * 0.08 + k * (TAU / 12.0)
			var p1: Vector2 = Vector2(cx, cy) + Vector2(cos(ang), sin(ang)) * (r_base * 0.86)
			var p2: Vector2 = Vector2(cx, cy) + Vector2(cos(ang), sin(ang)) * (r_base * 1.07)
			draw_line(p1, p2, Color(0.85, 0.70, 0.45, glow_a * 1.1), 1.5, true)


class VitalBar extends Control:
	# DMC5 Silver-Carved HP & Devil Trigger Bar using hud_crest_orb.png + hud_hp_bar_frame.png
	var hp_ratio: float = 1.0
	var hp_ghost: float = 1.0
	var dt_ratio: float = 0.45
	var hero_color: Color = Color(0.18, 0.88, 1.0, 1.0)
	var hero_name: String = "DeepSeek"
	var hp_text: String = "160 / 160"
	var dt_text: String = "DT 40%"
	var low_hp_pulse: float = 0.0
	var _orb_tex: Texture2D = null
	var _frame_tex: Texture2D = null

	func _ready() -> void:
		_orb_tex = load("res://assets/ui/hud_crest_orb.png")
		_frame_tex = load("res://assets/ui/hud_hp_bar_frame.png")

	func _process(delta: float) -> void:
		hp_ghost = move_toward(hp_ghost, hp_ratio, delta * 0.48)
		if hp_ratio < 0.30:
			low_hp_pulse += delta * 7.5
		else:
			low_hp_pulse = 0.0
		queue_redraw()

	func _draw() -> void:
		var fw: float = 430.0
		var fh: float = 80.6 # exact 1024:192 aspect ratio!
		var fx: float = 44.0
		var fy: float = 11.0

		# Exact transparent cutout coordinates measured from hud_hp_bar_frame.png
		var hp_rect: Rect2 = Rect2(fx + fw * 0.215, fy + fh * 0.37, fw * 0.615, fh * 0.23)
		draw_rect(hp_rect, Color(0.06, 0.03, 0.10, 0.90))

		# Delayed damage ghost bar (warm gold)
		var gw: float = hp_rect.size.x * clampf(hp_ghost, 0.0, 1.0)
		if gw > 1.0:
			draw_rect(Rect2(hp_rect.position, Vector2(gw, hp_rect.size.y)), Color(0.98, 0.84, 0.42, 0.88))

		# Live HP bar fill (emerald crystal -> crimson pulse)
		var hw: float = hp_rect.size.x * clampf(hp_ratio, 0.0, 1.0)
		if hw > 1.0:
			var top_c: Color = Color(0.24, 0.96, 0.72) if hp_ratio > 0.35 else Color(1.0, 0.24 + 0.16 * sin(low_hp_pulse), 0.32)
			var bot_c: Color = Color(0.08, 0.56, 0.48) if hp_ratio > 0.35 else Color(0.68, 0.06, 0.16)
			draw_rect(Rect2(hp_rect.position, Vector2(hw, hp_rect.size.y * 0.5)), top_c)
			draw_rect(Rect2(hp_rect.position + Vector2(0, hp_rect.size.y * 0.5), Vector2(hw, hp_rect.size.y * 0.5)), bot_c)

		# Devil Trigger lower angled gauge inside lower cutout
		var dt_x0: float = fx + fw * 0.258
		var dt_y0: float = fy + fh * 0.655
		var dt_w: float = fw * 0.305
		var dt_h: float = fh * 0.125
		var dt_bg: PackedVector2Array = PackedVector2Array([
			Vector2(dt_x0 + 8, dt_y0),
			Vector2(dt_x0 + dt_w + 8, dt_y0),
			Vector2(dt_x0 + dt_w - 6, dt_y0 + dt_h),
			Vector2(dt_x0 - 6, dt_y0 + dt_h)
		])
		draw_colored_polygon(dt_bg, Color(0.06, 0.04, 0.12, 0.92))
		var dw: float = dt_w * clampf(dt_ratio, 0.0, 1.0)
		if dw > 2.0:
			var dt_fill: PackedVector2Array = PackedVector2Array([
				Vector2(dt_x0 + 8, dt_y0 + 1),
				Vector2(dt_x0 + dw + 8, dt_y0 + 1),
				Vector2(dt_x0 + dw - 6, dt_y0 + dt_h - 1),
				Vector2(dt_x0 - 6, dt_y0 + dt_h - 1)
			])
			draw_colored_polygon(dt_fill, Color(0.56, 0.42, 1.0) if dt_ratio < 0.95 else Color(0.98, 0.84, 0.30))

		# Overlay carved silver frame ON TOP so metal filigree masks bar edges crisply!
		if _frame_tex:
			draw_texture_rect(_frame_tex, Rect2(fx, fy, fw, fh), false)

		# Left DMC5 shattered crystal silver crest orb anchor
		if _orb_tex:
			draw_texture_rect(_orb_tex, Rect2(2, 0, 102, 102), false)

		# Crisp hero name, HP & DT text
		var f: Font = get_theme_default_font()
		if f:
			draw_string_outline(f, Vector2(fx + 94, fy + 18), hero_name, HORIZONTAL_ALIGNMENT_LEFT, 220, 14, 3, Color(0.04, 0.02, 0.08, 0.96))
			draw_string(f, Vector2(fx + 94, fy + 18), hero_name, HORIZONTAL_ALIGNMENT_LEFT, 220, 14, Color(0.98, 0.97, 1.0))
			draw_string_outline(f, Vector2(fx + fw - 170, fy + 18), hp_text, HORIZONTAL_ALIGNMENT_RIGHT, 108, 12, 3, Color(0.04, 0.02, 0.08, 0.96))
			draw_string(f, Vector2(fx + fw - 170, fy + 18), hp_text, HORIZONTAL_ALIGNMENT_RIGHT, 108, 12, Color(0.98, 0.88, 0.56))
			draw_string_outline(f, Vector2(dt_x0 + dt_w + 14, dt_y0 + 11), dt_text, HORIZONTAL_ALIGNMENT_LEFT, 120, 11, 3, Color(0.04, 0.02, 0.08, 0.96))
			draw_string(f, Vector2(dt_x0 + dt_w + 14, dt_y0 + 11), dt_text, HORIZONTAL_ALIGNMENT_LEFT, 120, 11, Color(0.76, 0.84, 1.0))


class StyleEmblem extends Control:
	# DMC5 Crystal Ice-Mirror Style Rank Emblem powered by hud_style_emblem.png
	var rank_letter: String = "D"
	var rank_title: String = "DISMAL"
	var rank_color: Color = Color(0.72, 0.78, 0.88)
	var meter_ratio: float = 0.0
	var combo_hits: int = 0
	var orbs: int = 0
	var pop_scale: float = 1.0
	var flash_alpha: float = 0.0
	var pulse_t: float = 0.0
	var hits_label: String = "HITS"
	var orbs_label: String = "ORBS"
	var _emblem_tex: Texture2D = null

	func _ready() -> void:
		_emblem_tex = load("res://assets/ui/hud_style_emblem.png")

	func trigger_rank_pop(is_rank_up: bool) -> void:
		pop_scale = 1.32 if is_rank_up else 1.14
		flash_alpha = 0.92 if is_rank_up else 0.35

	func _process(delta: float) -> void:
		pulse_t += delta
		pop_scale = move_toward(pop_scale, 1.0, delta * 2.2)
		flash_alpha = maxf(0.0, flash_alpha - delta * 2.6)
		queue_redraw()

	func _draw() -> void:
		var cx: float = size.x * 0.54
		var cy: float = 70.0
		var sz: float = 132.0 * pop_scale

		if _emblem_tex:
			draw_texture_rect(_emblem_tex, Rect2(cx - sz * 0.5, cy - sz * 0.5, sz, sz), false, Color(1, 1, 1, 0.96))

		# Dynamic glowing decay arc inside emblem rim
		var arc_r: float = sz * 0.34
		draw_arc(Vector2(cx, cy), arc_r, -PI * 0.5, TAU - PI * 0.5, 48, Color(0.10, 0.14, 0.24, 0.65), 4.0, true)
		if meter_ratio > 0.01:
			draw_arc(Vector2(cx, cy), arc_r, -PI * 0.5, -PI * 0.5 + TAU * clampf(meter_ratio, 0.0, 1.0), 48, rank_color, 5.0, true)

		if flash_alpha > 0.02:
			draw_circle(Vector2(cx, cy), sz * 0.42, Color(rank_color.r, rank_color.g, rank_color.b, flash_alpha * 0.34))

		var f: Font = get_theme_default_font()
		if f:
			var font_sz: int = 44 if rank_letter.length() == 1 else (34 if rank_letter.length() == 2 else 24)
			draw_string_outline(f, Vector2(cx - 58, cy + font_sz * 0.34), rank_letter, HORIZONTAL_ALIGNMENT_CENTER, 116, font_sz, 7, Color(0.04, 0.02, 0.08, 0.98))
			draw_string(f, Vector2(cx - 58, cy + font_sz * 0.34), rank_letter, HORIZONTAL_ALIGNMENT_CENTER, 116, font_sz, rank_color.lightened(0.25 + flash_alpha * 0.35))

			var by: float = 142.0
			draw_rect(Rect2(cx - 98, by - 14, 196, 22), Color(0.05, 0.04, 0.10, 0.80))
			draw_line(Vector2(cx - 98, by + 8), Vector2(cx + 98, by + 8), rank_color, 2.2, true)
			draw_string_outline(f, Vector2(cx - 98, by + 3), rank_title, HORIZONTAL_ALIGNMENT_CENTER, 196, 12, 3, Color.BLACK)
			draw_string(f, Vector2(cx - 98, by + 3), rank_title, HORIZONTAL_ALIGNMENT_CENTER, 196, 12, rank_color.lightened(0.3))

			var stats: String = "%d %s   |   %s %d" % [combo_hits, hits_label, orbs_label, orbs]
			draw_string_outline(f, Vector2(cx - 116, by + 28), stats, HORIZONTAL_ALIGNMENT_CENTER, 232, 13, 3, Color.BLACK)
			draw_string(f, Vector2(cx - 116, by + 28), stats, HORIZONTAL_ALIGNMENT_CENTER, 232, 13, Color(0.98, 0.88, 0.44))


class SkillRingBtn extends Button:
	# Circular Genshin × DMC5 filigree skill button powered by hud_skill_ring.png
	var key_badge: String = "J"
	var label_short: String = "Slash"
	var ring_tint: Color = Color(0.22, 0.88, 1.0)
	var _ring_tex: Texture2D = null

	func _ready() -> void:
		flat = true
		custom_minimum_size = Vector2(68, 68)
		_ring_tex = load("res://assets/ui/hud_skill_ring.png")

	func _draw() -> void:
		var cx: float = size.x * 0.5
		var cy: float = size.y * 0.5
		var r: float = 25.0
		var hov: bool = is_hovered()
		var bg_a: float = 0.88 if not disabled else 0.42
		var bg_c: Color = ring_tint.darkened(0.62 if not hov else 0.42)
		bg_c.a = bg_a
		draw_circle(Vector2(cx, cy), r, bg_c)
		if _ring_tex:
			draw_texture_rect(_ring_tex, Rect2(cx - 34, cy - 34, 68, 68), false, Color(1, 1, 1, 0.96 if not disabled else 0.45))
		var f: Font = get_theme_default_font()
		if f:
			draw_string_outline(f, Vector2(0, cy + 5), label_short, HORIZONTAL_ALIGNMENT_CENTER, size.x, 12, 3, Color(0.03, 0.02, 0.06, 0.95))
			draw_string(f, Vector2(0, cy + 5), label_short, HORIZONTAL_ALIGNMENT_CENTER, size.x, 12, Color.WHITE if not disabled else Color(0.65, 0.65, 0.72))
			draw_circle(Vector2(cx, size.y - 8), 9.0, Color(0.06, 0.05, 0.12, 0.92))
			draw_string(f, Vector2(0, size.y - 4), key_badge, HORIZONTAL_ALIGNMENT_CENTER, size.x, 9, Color(0.98, 0.84, 0.40))


class TagWeaponCard extends Control:
	# Bottom-right Gothic Sapphire-Diamond frame using hud_portrait_frame.png
	var primary_name: String = "DeepSeek"
	var primary_weapon: String = "Twin Runed Daggers"
	var primary_color: Color = Color(0.18, 0.88, 1.0)
	var partner_name: String = ""
	var partner_color: Color = Color(0.75, 0.42, 1.0)
	var tag_hint: String = "READY [Tab]"
	var pulse_t: float = 0.0
	var _frame_tex: Texture2D = null

	func _ready() -> void:
		_frame_tex = load("res://assets/ui/hud_portrait_frame.png")

	func _process(delta: float) -> void:
		pulse_t += delta
		queue_redraw()

	func _draw() -> void:
		var w: float = size.x
		var h: float = size.y
		var pts: PackedVector2Array = PackedVector2Array([
			Vector2(20, 8), Vector2(w - 50, 8), Vector2(w - 50, h - 6), Vector2(0, h - 6)
		])
		draw_colored_polygon(pts, Color(0.05, 0.04, 0.10, 0.82))
		draw_polyline(pts + PackedVector2Array([pts[0]]), primary_color * Color(1, 1, 1, 0.82), 1.8, true)

		# Large Gothic diamond weapon/character crest using hud_portrait_frame.png
		var dc: Vector2 = Vector2(w - 44, h * 0.5)
		draw_colored_polygon(PackedVector2Array([
			dc + Vector2(0, -28), dc + Vector2(28, 0), dc + Vector2(0, 28), dc + Vector2(-28, 0)
		]), Color(0.07, 0.08, 0.16, 0.94))
		draw_line(dc + Vector2(-11, -11), dc + Vector2(11, 11), primary_color.lightened(0.3), 2.8, true)
		draw_line(dc + Vector2(11, -11), dc + Vector2(-11, 11), Color(0.96, 0.80, 0.34), 2.2, true)
		if _frame_tex:
			draw_texture_rect(_frame_tex, Rect2(dc.x - 42, dc.y - 42, 84, 84), false)

		var f: Font = get_theme_default_font()
		if f:
			draw_string_outline(f, Vector2(14, 29), primary_name, HORIZONTAL_ALIGNMENT_RIGHT, w - 110, 13, 2, Color.BLACK)
			draw_string(f, Vector2(14, 29), primary_name, HORIZONTAL_ALIGNMENT_RIGHT, w - 110, 13, Color(0.98, 0.98, 1.0))
			draw_string_outline(f, Vector2(14, 46), primary_weapon, HORIZONTAL_ALIGNMENT_RIGHT, w - 110, 11, 2, Color.BLACK)
			draw_string(f, Vector2(14, 46), primary_weapon, HORIZONTAL_ALIGNMENT_RIGHT, w - 110, 11, primary_color.lightened(0.28))
			draw_string_outline(f, Vector2(14, 62), tag_hint, HORIZONTAL_ALIGNMENT_RIGHT, w - 110, 11, 2, Color.BLACK)
			draw_string(f, Vector2(14, 62), tag_hint, HORIZONTAL_ALIGNMENT_RIGHT, w - 110, 11, Color(0.98, 0.84, 0.38) if partner_name != "" else Color(0.74, 0.78, 0.88))
