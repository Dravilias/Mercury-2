// Silhouette edges in the low-res image: a pixel whose neighbor lies clearly farther away is on the near side of an
// edge and gets darker (not a black cartoon line, a shade). Drawn by a full-screen quad in front of the camera.
shader_type spatial;
render_mode unshaded, fog_disabled, depth_test_disabled, depth_draw_never, cull_disabled, shadows_disabled;

uniform sampler2D screen_tex : hint_screen_texture, filter_nearest;
uniform sampler2D depth_tex : hint_depth_texture, filter_nearest;
uniform float strength = 0.32;

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

float lin(vec2 uv, mat4 inv_proj) {
	float d = texture(depth_tex, uv).r;
	vec4 v = inv_proj * vec4(uv * 2.0 - 1.0, d, 1.0);
	return -v.z / v.w;
}

void fragment() {
	vec2 px = 1.0 / VIEWPORT_SIZE;
	float d = lin(SCREEN_UV, INV_PROJECTION_MATRIX);
	float far_n = 0.0;
	for (int i = 0; i < 4; i++) {
		vec2 o = i == 0 ? vec2(px.x, 0.0) : (i == 1 ? vec2(-px.x, 0.0) : (i == 2 ? vec2(0.0, px.y) : vec2(0.0, -px.y)));
		float n = lin(SCREEN_UV + o, INV_PROJECTION_MATRIX);
		far_n = max(far_n, (n - d) / max(d, 0.001));
	}
	float edge = smoothstep(0.04, 0.12, far_n);
	vec3 c = texture(screen_tex, SCREEN_UV).rgb;
	ALBEDO = c * (1.0 - strength * edge);
	ALPHA = 1.0;
}
