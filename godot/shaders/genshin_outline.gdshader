shader_type spatial;
render_mode cull_front, unshaded;

// Crisp subtle navy-tinted anime inverted-hull outline (never pitch black!)
uniform vec4 outline_color : source_color = vec4(0.11, 0.14, 0.24, 1.0);
uniform float outline_width : hint_range(0.0005, 0.02) = 0.0032;

void vertex() {
	VERTEX += normalize(NORMAL) * outline_width;
}

void fragment() {
	ALBEDO = outline_color.rgb;
}
