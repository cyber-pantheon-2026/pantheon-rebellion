class_name ParticleFX
extends RefCounted

# Soft glowing circular starlight & ember sprite particles (ZERO ugly BoxMesh blocks!)
static var _soft_glow_tex: ImageTexture = null
static var _spark_star_tex: ImageTexture = null

static func get_soft_glow_texture() -> ImageTexture:
	if _soft_glow_tex:
		return _soft_glow_tex
	var sz: int = 64
	var img: Image = Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	var center: Vector2 = Vector2(sz * 0.5 - 0.5, sz * 0.5 - 0.5)
	var max_r: float = sz * 0.5
	for y in range(sz):
		for x in range(sz):
			var d: float = Vector2(x, y).distance_to(center) / max_r
			var a: float = pow(clampf(1.0 - d, 0.0, 1.0), 2.35)
			var core: float = pow(clampf(1.0 - d * 1.65, 0.0, 1.0), 2.0)
			img.set_pixel(x, y, Color(1.0, 1.0, 1.0, clampf(a * 0.85 + core * 0.45, 0.0, 1.0)))
	_soft_glow_tex = ImageTexture.create_from_image(img)
	return _soft_glow_tex

static func get_spark_star_texture() -> ImageTexture:
	if _spark_star_tex:
		return _spark_star_tex
	var sz: int = 64
	var img: Image = Image.create(sz, sz, false, Image.FORMAT_RGBA8)
	var c: float = sz * 0.5 - 0.5
	for y in range(sz):
		for x in range(sz):
			var dx: float = absf(float(x) - c) / (sz * 0.5)
			var dy: float = absf(float(y) - c) / (sz * 0.5)
			var r: float = sqrt(dx * dx + dy * dy)
			var disc: float = pow(clampf(1.0 - r, 0.0, 1.0), 2.5)
			var cross_x: float = exp(-dy * 9.5) * pow(clampf(1.0 - dx, 0.0, 1.0), 1.6)
			var cross_y: float = exp(-dx * 9.5) * pow(clampf(1.0 - dy, 0.0, 1.0), 1.6)
			var a: float = clampf(disc + (cross_x + cross_y) * 0.72, 0.0, 1.0)
			img.set_pixel(x, y, Color(1.0, 1.0, 1.0, a))
	_spark_star_tex = ImageTexture.create_from_image(img)
	return _spark_star_tex

static func make_billboard_quad(col: Color, quad_sz: float = 0.16, use_star: bool = false) -> QuadMesh:
	var qm: QuadMesh = QuadMesh.new()
	qm.size = Vector2(quad_sz, quad_sz)
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	mat.no_depth_test = false
	mat.albedo_texture = get_spark_star_texture() if use_star else get_soft_glow_texture()
	mat.albedo_color = col
	qm.material = mat
	return qm
