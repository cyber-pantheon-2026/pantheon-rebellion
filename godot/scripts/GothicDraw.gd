class_name GothicDraw
extends RefCounted

# Custom vector-drawn DMC3 Heavy-Metal Gothic HUD & Title Elements

class GothicBackdrop extends Control:
	var pulse_t: float = 0.0
	var accent_color: Color = Color(0.94, 0.15, 0.31, 1.0)

	func _process(delta: float) -> void:
		pulse_t += delta
		queue_redraw()

	func _draw() -> void:
		var w: float = size.x
		var h: float = size.y
		# Left-side dark obsidian gradient so title typography reads sharply over 3D showcase
		for i in range(18):
			var u: float = float(i) / 18.0
			var x0: float = u * w * 0.72
			var sw: float = (w * 0.72) / 18.0 + 2.0
			var alpha: float = (1.0 - u) * (1.0 - u) * 0.90
			draw_rect(Rect2(x0, 0, sw, h), Color(0.03, 0.015, 0.045, alpha))
		# Top & bottom gothic vignette bands
		draw_rect(Rect2(0, 0, w, 6.0), accent_color * Color(1, 1, 1, 0.75))
		draw_rect(Rect2(0, h - 6.0, w, 6.0), accent_color * Color(1, 1, 1, 0.65))
		# Distant crimson rose-window halo behind DeepSeek on the right
		var cx: float = w * 0.74
		var cy: float = h * 0.44
		var r_base: float = minf(w, h) * 0.31
		var glow_a: float = 0.14 + 0.04 * sin(pulse_t * 1.4)
		draw_arc(Vector2(cx, cy), r_base, 0, TAU, 72, Color(accent_color.r, accent_color.g, accent_color.b, glow_a), 3.0, true)
		draw_arc(Vector2(cx, cy), r_base * 0.88, 0, TAU, 64, Color(0.96, 0.77, 0.32, glow_a * 0.8), 1.5, true)
		# Rotating gothic compass ticks
		for k in range(12):
			var ang: float = pulse_t * 0.08 + k * (TAU / 12.0)
			var p1: Vector2 = Vector2(cx, cy) + Vector2(cos(ang), sin(ang)) * (r_base * 0.86)
			var p2: Vector2 = Vector2(cx, cy) + Vector2(cos(ang), sin(ang)) * (r_base * 1.07)
			draw_line(p1, p2, Color(0.85, 0.70, 0.45, glow_a * 1.1), 1.5, true)
		# Subtle diagonal crossed blades watermark
		var ang_b: float = 0.58
		var dir_a: Vector2 = Vector2(cos(ang_b), sin(ang_b)) * r_base * 1.15
		var dir_b: Vector2 = Vector2(-cos(ang_b), sin(ang_b)) * r_base * 1.15
		draw_line(Vector2(cx, cy) - dir_a, Vector2(cx, cy) + dir_a, Color(0.18, 0.88, 1.0, 0.09), 2.0, true)
		draw_line(Vector2(cx, cy) - dir_b, Vector2(cx, cy) + dir_b, Color(accent_color.r, accent_color.g, accent_color.b, 0.11), 2.0, true)


class VitalBar extends Control:
	# DMC3 metallic sword-hilt HP & Devil Trigger Gauge with trailing damage ghost bar
	var hp_ratio: float = 1.0
	var hp_ghost: float = 1.0
	var dt_ratio: float = 0.45
	var hero_color: Color = Color(0.18, 0.88, 1.0, 1.0)
	var hero_name: String = "DeepSeek"
	var hp_text: String = "160 / 160"
	var dt_text: String = "DEVIL GAUGE"
	var low_hp_pulse: float = 0.0

	func _process(delta: float) -> void:
		hp_ghost = move_toward(hp_ghost, hp_ratio, delta * 0.48)
		if hp_ratio < 0.30:
			low_hp_pulse += delta * 7.5
		else:
			low_hp_pulse = 0.0
		queue_redraw()

	func _draw() -> void:
		var w: float = size.x
		var h: float = size.y
		# Sword-hilt emblem medallion on far left
		var mc: Vector2 = Vector2(36.0, h * 0.5)
		var med_pts: PackedVector2Array = PackedVector2Array([
			mc + Vector2(0, -32),
			mc + Vector2(24, -14),
			mc + Vector2(28, 0),
			mc + Vector2(24, 14),
			mc + Vector2(0, 32),
			mc + Vector2(-24, 14),
			mc + Vector2(-28, 0),
			mc + Vector2(-24, -14)
		])
		draw_colored_polygon(med_pts, Color(0.06, 0.035, 0.095, 0.96))
		draw_polyline(med_pts + PackedVector2Array([med_pts[0]]), Color(0.96, 0.77, 0.32, 0.95), 2.2, true)
		# Inner stylized cross-blade sigil tinted to hero accent
		draw_colored_polygon(PackedVector2Array([
			mc + Vector2(0, -21),
			mc + Vector2(7, 0),
			mc + Vector2(0, 21),
			mc + Vector2(-7, 0)
		]), hero_color)
		draw_line(mc + Vector2(-15, 0), mc + Vector2(15, 0), Color(0.98, 0.95, 0.88, 0.95), 2.8, true)
		draw_circle(mc, 4.0, Color(0.96, 0.77, 0.32, 1.0))

		# Skewed gothic backing plate
		var bx: float = 64.0
		var bw: float = maxf(180.0, w - bx - 10.0)
		var plate: PackedVector2Array = PackedVector2Array([
			Vector2(bx, 10),
			Vector2(bx + bw, 10),
			Vector2(bx + bw - 18, h - 10),
			Vector2(bx - 12, h - 10)
		])
		draw_colored_polygon(plate, Color(0.05, 0.025, 0.075, 0.88))
		draw_polyline(plate + PackedVector2Array([plate[0]]), Color(0.76, 0.81, 0.90, 0.55), 1.6, true)

		# HP Bar (main skewed metal trough)
		var hp_y: float = 28.0
		var hp_h: float = 20.0
		var hp_w: float = bw - 26.0
		var skew: float = 10.0
		var bg_hp: PackedVector2Array = PackedVector2Array([
			Vector2(bx + skew, hp_y),
			Vector2(bx + skew + hp_w, hp_y),
			Vector2(bx + hp_w, hp_y + hp_h),
			Vector2(bx, hp_y + hp_h)
		])
		draw_colored_polygon(bg_hp, Color(0.12, 0.04, 0.08, 0.96))

		# Delayed damage ghost bar (gold-white)
		var gw: float = hp_w * clampf(hp_ghost, 0.0, 1.0)
		if gw > 2.0:
			var g_pts: PackedVector2Array = PackedVector2Array([
				Vector2(bx + skew, hp_y + 2),
				Vector2(bx + skew + gw, hp_y + 2),
				Vector2(bx + gw, hp_y + hp_h - 2),
				Vector2(bx, hp_y + hp_h - 2)
			])
			draw_colored_polygon(g_pts, Color(0.99, 0.86, 0.45, 0.82))

		# Live HP bar (emerald -> crimson pulse when low)
		var fw: float = hp_w * clampf(hp_ratio, 0.0, 1.0)
		if fw > 2.0:
			var hp_col_top: Color = Color(0.24, 0.95, 0.72) if hp_ratio > 0.35 else Color(1.0, 0.25 + 0.15 * sin(low_hp_pulse), 0.32)
			var hp_col_bot: Color = Color(0.08, 0.56, 0.52) if hp_ratio > 0.35 else Color(0.68, 0.05, 0.16)
			var f_top: PackedVector2Array = PackedVector2Array([
				Vector2(bx + skew, hp_y + 2),
				Vector2(bx + skew + fw, hp_y + 2),
				Vector2(bx + skew * 0.5 + fw, hp_y + hp_h * 0.5),
				Vector2(bx + skew * 0.5, hp_y + hp_h * 0.5)
			])
			var f_bot: PackedVector2Array = PackedVector2Array([
				Vector2(bx + skew * 0.5, hp_y + hp_h * 0.5),
				Vector2(bx + skew * 0.5 + fw, hp_y + hp_h * 0.5),
				Vector2(bx + fw, hp_y + hp_h - 2),
				Vector2(bx, hp_y + hp_h - 2)
			])
			draw_colored_polygon(f_top, hp_col_top)
			draw_colored_polygon(f_bot, hp_col_bot)

		# Metallic notch ticks across HP bar
		for i in range(1, 6):
			var nx: float = bx + hp_w * (float(i) / 6.0)
			draw_line(Vector2(nx + skew * 0.85, hp_y), Vector2(nx, hp_y + hp_h), Color(0.04, 0.02, 0.06, 0.72), 1.5, true)
		draw_polyline(bg_hp + PackedVector2Array([bg_hp[0]]), Color(0.96, 0.77, 0.32, 0.92), 2.0, true)

		# Devil Trigger / Blade Energy Rune Bar underneath
		var dt_y: float = 54.0
		var dt_h: float = 10.0
		var dt_w: float = hp_w * 0.82
		var dt_bg: PackedVector2Array = PackedVector2Array([
			Vector2(bx + 6, dt_y),
			Vector2(bx + 6 + dt_w, dt_y),
			Vector2(bx + dt_w, dt_y + dt_h),
			Vector2(bx, dt_y + dt_h)
		])
		draw_colored_polygon(dt_bg, Color(0.08, 0.06, 0.14, 0.95))
		var dw: float = dt_w * clampf(dt_ratio, 0.0, 1.0)
		if dw > 2.0:
			var dt_fill: PackedVector2Array = PackedVector2Array([
				Vector2(bx + 6, dt_y + 1),
				Vector2(bx + 6 + dw, dt_y + 1),
				Vector2(bx + dw, dt_y + dt_h - 1),
				Vector2(bx, dt_y + dt_h - 1)
			])
			draw_colored_polygon(dt_fill, Color(0.96, 0.22, 0.44) if dt_ratio < 0.95 else Color(0.98, 0.82, 0.30))
		draw_polyline(dt_bg + PackedVector2Array([dt_bg[0]]), Color(0.18, 0.88, 1.0, 0.8), 1.3, true)

		# Hero Name & numeric HP/DT readout using font
		var f: Font = get_theme_default_font()
		if f:
			draw_string(f, Vector2(bx + 12, 23), hero_name, HORIZONTAL_ALIGNMENT_LEFT, -1, 13, Color(0.98, 0.96, 1.0))
			draw_string(f, Vector2(bx + hp_w - 86, 23), hp_text, HORIZONTAL_ALIGNMENT_RIGHT, 92, 12, Color(0.96, 0.86, 0.56))
			draw_string(f, Vector2(bx + dt_w + 8, 63), dt_text, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Color(0.55, 0.92, 1.0))


class StyleEmblem extends Control:
	# Dynamic glowing DMC3 Style Rank Emblem (D -> C -> B -> A -> S -> SS -> SSS)
	var rank_letter: String = "D"
	var rank_title: String = "DISMAL"
	var rank_color: Color = Color(0.68, 0.72, 0.82)
	var meter_ratio: float = 0.0
	var combo_hits: int = 0
	var orbs: int = 0
	var pop_scale: float = 1.0
	var flash_alpha: float = 0.0
	var pulse_t: float = 0.0
	var hits_label: String = "HITS"
	var orbs_label: String = "ORBS"

	func trigger_rank_pop(is_rank_up: bool) -> void:
		pop_scale = 1.38 if is_rank_up else 1.15
		flash_alpha = 0.92 if is_rank_up else 0.35

	func _process(delta: float) -> void:
		pulse_t += delta
		pop_scale = move_toward(pop_scale, 1.0, delta * 2.2)
		flash_alpha = maxf(0.0, flash_alpha - delta * 2.6)
		queue_redraw()

	func _draw() -> void:
		var cx: float = size.x * 0.58
		var cy: float = 64.0
		var r: float = 48.0 * pop_scale

		# Winged gothic crest behind rank ring
		var wing_col: Color = Color(rank_color.r, rank_color.g, rank_color.b, 0.25 + 0.12 * sin(pulse_t * 5.0) + flash_alpha * 0.35)
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx - r * 0.7, cy),
			Vector2(cx - r * 1.85, cy - 22),
			Vector2(cx - r * 1.45, cy + 4),
			Vector2(cx - r * 1.65, cy + 16),
			Vector2(cx - r * 0.65, cy + 18)
		]), wing_col)
		draw_colored_polygon(PackedVector2Array([
			Vector2(cx + r * 0.7, cy),
			Vector2(cx + r * 1.85, cy - 22),
			Vector2(cx + r * 1.45, cy + 4),
			Vector2(cx + r * 1.65, cy + 16),
			Vector2(cx + r * 0.65, cy + 18)
		]), wing_col)

		# Hexagonal dark steel shield
		var hex: PackedVector2Array = PackedVector2Array()
		for i in range(6):
			var a: float = -PI * 0.5 + i * (TAU / 6.0)
			hex.append(Vector2(cx + cos(a) * r, cy + sin(a) * r))
		draw_colored_polygon(hex, Color(0.055, 0.025, 0.085, 0.90))
		draw_polyline(hex + PackedVector2Array([hex[0]]), Color(0.96, 0.77, 0.32, 0.65 + flash_alpha * 0.35), 2.2, true)

		# Progress decay arc wrapping rank badge
		draw_arc(Vector2(cx, cy), r + 6.0, -PI * 0.5, TAU - PI * 0.5, 48, Color(0.18, 0.12, 0.24, 0.72), 4.0, true)
		if meter_ratio > 0.01:
			draw_arc(Vector2(cx, cy), r + 6.0, -PI * 0.5, -PI * 0.5 + TAU * clampf(meter_ratio, 0.0, 1.0), 48, rank_color, 5.2, true)

		if flash_alpha > 0.02:
			draw_circle(Vector2(cx, cy), r * 1.18, Color(rank_color.r, rank_color.g, rank_color.b, flash_alpha * 0.36))

		var f: Font = get_theme_default_font()
		if f:
			var font_sz: int = 44 if rank_letter.length() == 1 else (34 if rank_letter.length() == 2 else 26)
			draw_string_outline(f, Vector2(cx - 58, cy + font_sz * 0.35), rank_letter, HORIZONTAL_ALIGNMENT_CENTER, 116, font_sz, 7, Color(0.04, 0.01, 0.05, 0.96))
			draw_string(f, Vector2(cx - 58, cy + font_sz * 0.35), rank_letter, HORIZONTAL_ALIGNMENT_CENTER, 116, font_sz, rank_color.lightened(flash_alpha * 0.45))

			# Style Banner below emblem
			var by: float = 122.0
			draw_rect(Rect2(cx - 102, by - 14, 204, 22), Color(0.05, 0.02, 0.08, 0.86))
			draw_line(Vector2(cx - 102, by + 8), Vector2(cx + 102, by + 8), rank_color, 2.2, true)
			draw_string_outline(f, Vector2(cx - 102, by + 3), rank_title, HORIZONTAL_ALIGNMENT_CENTER, 204, 13, 3, Color.BLACK)
			draw_string(f, Vector2(cx - 102, by + 3), rank_title, HORIZONTAL_ALIGNMENT_CENTER, 204, 13, rank_color.lightened(0.25))

			# Combo hits & Red Orbs line
			var stats: String = "%d %s   |   %s %d" % [combo_hits, hits_label, orbs_label, orbs]
			draw_string_outline(f, Vector2(cx - 118, by + 28), stats, HORIZONTAL_ALIGNMENT_CENTER, 236, 14, 3, Color.BLACK)
			draw_string(f, Vector2(cx - 118, by + 28), stats, HORIZONTAL_ALIGNMENT_CENTER, 236, 14, Color(0.98, 0.82, 0.36))


class TagWeaponCard extends Control:
	# Bottom-right Gothic dual-diamond Tag Team & Weapon Indicator
	var primary_name: String = "DeepSeek"
	var primary_weapon: String = "Twin Runed Daggers"
	var primary_color: Color = Color(0.18, 0.88, 1.0)
	var partner_name: String = ""
	var partner_color: Color = Color(0.75, 0.42, 1.0)
	var tag_hint: String = "READY [Tab]"
	var pulse_t: float = 0.0

	func _process(delta: float) -> void:
		pulse_t += delta
		queue_redraw()

	func _draw() -> void:
		var w: float = size.x
		var h: float = size.y
		# Skewed obsidian base frame
		var pts: PackedVector2Array = PackedVector2Array([
			Vector2(18, 6),
			Vector2(w - 4, 6),
			Vector2(w - 4, h - 6),
			Vector2(0, h - 6)
		])
		draw_colored_polygon(pts, Color(0.05, 0.025, 0.08, 0.90))
		draw_polyline(pts + PackedVector2Array([pts[0]]), primary_color * Color(1, 1, 1, 0.85), 2.0, true)

		# Primary diamond icon
		var dc1: Vector2 = Vector2(w - 42, h * 0.48)
		var d1: PackedVector2Array = PackedVector2Array([
			dc1 + Vector2(0, -24), dc1 + Vector2(24, 0), dc1 + Vector2(0, 24), dc1 + Vector2(-24, 0)
		])
		draw_colored_polygon(d1, Color(0.08, 0.06, 0.14, 0.98))
		draw_polyline(d1 + PackedVector2Array([d1[0]]), primary_color, 2.5, true)
		# Crossed twin blade glyph
		draw_line(dc1 + Vector2(-10, -10), dc1 + Vector2(10, 10), primary_color.lightened(0.3), 2.6, true)
		draw_line(dc1 + Vector2(10, -10), dc1 + Vector2(-10, 10), Color(0.96, 0.77, 0.32), 2.2, true)

		# Secondary partner mini-diamond
		var dc2: Vector2 = Vector2(w - 86, h * 0.56)
		var d2: PackedVector2Array = PackedVector2Array([
			dc2 + Vector2(0, -15), dc2 + Vector2(15, 0), dc2 + Vector2(0, 15), dc2 + Vector2(-15, 0)
		])
		var has_p: bool = partner_name != ""
		draw_colored_polygon(d2, Color(0.08, 0.06, 0.14, 0.94))
		draw_polyline(d2 + PackedVector2Array([d2[0]]), partner_color if has_p else Color(0.4, 0.36, 0.48, 0.65), 1.8, true)
		if has_p:
			draw_circle(dc2, 4.5 + sin(pulse_t * 4.0) * 0.8, partner_color)

		var f: Font = get_theme_default_font()
		if f:
			draw_string(f, Vector2(20, 27), primary_name, HORIZONTAL_ALIGNMENT_RIGHT, w - 130, 13, Color(0.98, 0.97, 1.0))
			draw_string(f, Vector2(20, 45), primary_weapon, HORIZONTAL_ALIGNMENT_RIGHT, w - 130, 11, primary_color.lightened(0.25))
			draw_string(f, Vector2(20, 62), tag_hint, HORIZONTAL_ALIGNMENT_RIGHT, w - 130, 11, Color(0.96, 0.77, 0.32) if has_p else Color(0.56, 0.52, 0.66))
