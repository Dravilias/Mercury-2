// Harbor water: slow ripples (two drifting noise layers bend the normal), the sky's color at grazing angles,
// a darker green-blue looking down, and a band of foam where the water meets a seawall, a pier or a hull
// (from the depth behind the surface).
shader_type spatial;
render_mode blend_mix, depth_draw_always, cull_back;

uniform vec4 deep : source_color = vec4(0.16, 0.3, 0.34, 1.0);
uniform vec4 shallow : source_color = vec4(0.26, 0.42, 0.44, 1.0);
uniform vec4 sky : source_color = vec4(0.62, 0.7, 0.75, 1.0);
uniform sampler2D depth_tex : hint_depth_texture, filter_linear;

varying vec3 wpos;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float waves(vec2 p) {
	return noise(p * 0.08 + vec2(TIME * 0.05, TIME * 0.03)) * 0.6 + noise(p * 0.21 - vec2(TIME * 0.04, -TIME * 0.06)) * 0.4;
}

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	// ripple normal from the slope of the wave field
	float e = 0.6;
	float h0 = waves(wpos.xz);
	vec3 n = normalize(vec3(h0 - waves(wpos.xz + vec2(e, 0.0)), e * 2.2, h0 - waves(wpos.xz + vec2(0.0, e))));
	NORMAL = normalize((VIEW_MATRIX * vec4(n, 0.0)).xyz);
	float fres = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 3.0);
	// how much water lies in front of what is behind the surface (in meters, along the view)
	float d = texture(depth_tex, SCREEN_UV).r;
	vec4 ndc = vec4(SCREEN_UV * 2.0 - 1.0, d, 1.0);
	vec4 behind = INV_PROJECTION_MATRIX * ndc; behind.xyz /= behind.w;
	float thick = clamp(VERTEX.z - behind.z, 0.0, 50.0);
	float foam = (1.0 - smoothstep(0.0, 1.6, thick)) * (0.55 + 0.45 * noise(wpos.xz * 0.9 + TIME * 0.3));
	vec3 c = mix(shallow.rgb, deep.rgb, smoothstep(0.0, 8.0, thick));
	c = mix(c, sky.rgb, fres * 0.55);
	c = mix(c, vec3(0.86, 0.88, 0.86), clamp(foam, 0.0, 1.0) * 0.85);
	ALBEDO = c;
	ROUGHNESS = 0.18;
	METALLIC = 0.0;
	SPECULAR = 0.6;
	ALPHA = 0.97;
}
