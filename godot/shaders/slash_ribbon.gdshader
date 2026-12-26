shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, unshaded;

// Electric cyan/white/crimson sweeping slash ribbon trail
uniform vec4 core_color : source_color = vec4(0.95, 0.99, 1.0, 1.0);
uniform vec4 edge_color : source_color = vec4(0.14, 0.88, 1.0, 1.0);
uniform float progress : hint_range(0.0, 1.0) = 0.3;

void fragment() {
	// Sweep along angular UV.x with bright white leading head and tapered fade tail
	float head = progress;
	float u = UV.x;
	float trail = smoothstep(head - 0.55, head, u) * (1.0 - smoothstep(head, head + 0.05, u));
	float band = 1.0 - abs(UV.y - 0.5) * 2.0;
	band = smoothstep(0.05, 0.72, band);
	float intensity = trail * band;
	vec3 col = mix(edge_color.rgb, core_color.rgb, pow(intensity, 1.6));
	ALBEDO = col * 2.4;
	ALPHA = clamp(intensity * 1.25, 0.0, 1.0);
}
