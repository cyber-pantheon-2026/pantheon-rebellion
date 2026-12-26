shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back;

// Genshin-style 2-step Anime Cel Shader with crisp warm-sun Rim Light
// Preserves original 2K albedo texture colors & alpha-cutout eyelashes/brows!
uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic;
uniform vec4 albedo_tint : source_color = vec4(1.0, 1.0, 1.0, 1.0);
uniform float shadow_threshold : hint_range(0.0, 0.8) = 0.22;
uniform float shadow_softness : hint_range(0.01, 0.3) = 0.08;
uniform vec4 shadow_tint : source_color = vec4(0.68, 0.72, 0.88, 1.0);
uniform vec4 rim_color : source_color = vec4(0.75, 0.93, 1.0, 1.0);
uniform float rim_power : hint_range(1.0, 8.0) = 3.2;
uniform float rim_intensity : hint_range(0.0, 1.5) = 0.55;
uniform float alpha_scissor : hint_range(0.0, 1.0) = 0.0;

void fragment() {
	vec4 tex = texture(albedo_tex, UV) * albedo_tint;
	ALBEDO = tex.rgb;
	if (alpha_scissor > 0.0) {
		ALPHA = tex.a;
		ALPHA_SCISSOR_THRESHOLD = alpha_scissor;
	}
	ROUGHNESS = 0.72;
	METALLIC = 0.05;
}

void light() {
	float ndl = dot(NORMAL, LIGHT);
	float cel = smoothstep(shadow_threshold - shadow_softness, shadow_threshold + shadow_softness, ndl);
	vec3 ramp = mix(shadow_tint.rgb, vec3(1.0), cel);
	float ndv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float rim = pow(1.0 - ndv, rim_power);
	float rim_mask = smoothstep(0.45, 0.72, rim) * max(0.20, cel);
	vec3 diffuse_term = ALBEDO * ramp * LIGHT_COLOR * ATTENUATION * 0.20;
	vec3 rim_term = rim_color.rgb * rim_mask * rim_intensity * ATTENUATION * LIGHT_COLOR * 0.22;
	DIFFUSE_LIGHT += diffuse_term + rim_term;
}
