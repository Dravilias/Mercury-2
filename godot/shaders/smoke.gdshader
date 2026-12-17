// Smoke puffs: camera-facing quads with a soft, lumpy edge (value noise), each turned its own way, lit a little
// brighter on top. Instance color: rgb = smoke color, a = opacity (the effect code fades it over the puff's life).
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled;

varying float spin;
varying float seed;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void vertex() {
	// billboard, keeping the instance's scale
	MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]);
	MODELVIEW_MATRIX = MODELVIEW_MATRIX * mat4(vec4(length(MODEL_MATRIX[0].xyz), 0, 0, 0), vec4(0, length(MODEL_MATRIX[1].xyz), 0, 0), vec4(0, 0, length(MODEL_MATRIX[2].xyz), 0), vec4(0, 0, 0, 1));
	seed = fract(float(INSTANCE_ID) * 0.6180339);
	spin = seed * 6.2831;
}

void fragment() {
	vec2 uv = UV - 0.5;
	float c = cos(spin); float s = sin(spin);
	uv = mat2(vec2(c, s), vec2(-s, c)) * uv;
	float n = noise(uv * 5.0 + seed * 17.0) * 0.6 + noise(uv * 11.0 - seed * 9.0) * 0.4;
	float r = length(uv) * 2.0 + (n - 0.5) * 0.55;
	float a = (1.0 - smoothstep(0.35, 1.0, r)) * COLOR.a;
	if (a < 0.01) discard;
	float shade = mix(0.72, 1.12, clamp(0.5 - UV.y + n * 0.3, 0.0, 1.0));   // lighter on top, darker underneath
	ALBEDO = COLOR.rgb * shade;
	ALPHA = a;
}
