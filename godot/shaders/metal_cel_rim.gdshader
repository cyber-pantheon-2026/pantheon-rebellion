shader_type spatial;
render_mode blend_add, depth_draw_never, cull_back, unshaded;

uniform vec4 rim_color : source_color = vec4(0.18, 0.85, 1.0, 1.0);
uniform vec4 metal_accent : source_color = vec4(1.0, 0.16, 0.36, 1.0);
uniform float rim_power : hint_range(1.0, 6.0) = 2.6;
uniform float rim_intensity : hint_range(0.0, 2.0) = 0.72;

void fragment() {
	float ndotv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float fresnel = pow(1.0 - ndotv, rim_power);
	// Quantized cel-step rim for sharp DMC3 anime heavy-metal edge highlight
	float cel_rim = smoothstep(0.28, 0.56, fresnel);
	float top_mix = clamp(NORMAL.y * 0.5 + 0.5, 0.0, 1.0);
	vec3 col = mix(metal_accent.rgb, rim_color.rgb, top_mix);
	ALBEDO = col * cel_rim * rim_intensity;
	ALPHA = cel_rim * 0.85;
}
