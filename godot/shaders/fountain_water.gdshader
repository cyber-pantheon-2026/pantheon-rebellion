shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back;

// Animated crystal-clear Mondstadt fountain water shader for WebGL2 / GL Compatibility
uniform vec4 shallow_color : source_color = vec4(0.10, 0.62, 0.88, 0.90);
uniform vec4 deep_color : source_color = vec4(0.03, 0.28, 0.62, 0.96);
uniform vec4 foam_color : source_color = vec4(0.84, 0.95, 1.0, 1.0);
uniform float wave_speed : hint_range(0.1, 4.0) = 1.35;
uniform float wave_scale : hint_range(1.0, 20.0) = 7.5;

void fragment() {
	vec2 p = UV * wave_scale;
	float t = TIME * wave_speed;
	float w1 = sin(p.x * 1.4 + t * 1.8) * cos(p.y * 1.2 - t * 1.3);
	float w2 = sin(length(UV - vec2(0.5)) * 28.0 - t * 3.4);
	float w3 = cos((p.x - p.y) * 1.9 + t * 1.5);
	float wave = (w1 * 0.4 + w2 * 0.35 + w3 * 0.25) * 0.5 + 0.5;

	float radial = clamp(length(UV - vec2(0.5)) * 2.0, 0.0, 1.0);
	vec3 water_col = mix(deep_color.rgb, shallow_color.rgb, clamp(wave * 0.6 + radial * 0.4, 0.0, 1.0));

	// Concentric fountain ripple sparkle & crisp rim foam
	float sparkle = smoothstep(0.84, 0.96, wave);
	float edge_foam = smoothstep(0.82, 0.97, radial);
	vec3 final_col = mix(water_col, foam_color.rgb, max(sparkle * 0.75, edge_foam * 0.65));

	// Subtle Fresnel sky reflection sheen
	float ndv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float fresnel = pow(1.0 - ndv, 3.0);
	final_col = mix(final_col, vec3(0.82, 0.94, 1.0), fresnel * 0.45);

	ALBEDO = final_col;
	ROUGHNESS = 0.08;
	METALLIC = 0.12;
	SPECULAR = 0.85;
	EMISSION = vec3(0.18, 0.65, 0.88) * (sparkle * 0.55 + edge_foam * 0.20);
	ALPHA = mix(0.84, 0.96, edge_foam);
}
