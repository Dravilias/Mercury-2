// Ground surfaces in world space, so nothing repeats and nothing stretches:
//   mode 0  grass: two greens in big patches, dry yellow streaks, bare earth here and there, fine speckle
//   mode 1  paving slabs (sidewalks, plazas): slab grid of `slab` m with dark joints, every slab a slightly
//           different tone, worn and stained in patches
//   mode 2  park paths: compacted gravel, warm grey, speckled, darker at the edges of patches
// Far away the fine detail fades to the average, so it never shimmers.
shader_type spatial;

uniform int mode = 0;
uniform float slab = 1.5;
uniform vec4 base : source_color = vec4(0.55, 0.54, 0.51, 1.0);

varying vec2 wp;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
	float v = 0.0; float a = 0.5;
	for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
	return v;
}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }

void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xz;
}

void fragment() {
	float fw = length(fwidth(wp)) + 0.0001;
	float fine = 1.0 - smoothstep(0.08, 0.35, fw);          // 1 close up, 0 far away
	vec3 c;
	if (mode == 0) {
		float big = fbm(wp * 0.025);
		float mid = fbm(wp * 0.11 + 3.7);
		c = mix(lin(vec3(0.33, 0.38, 0.21)), lin(vec3(0.43, 0.46, 0.26)), smoothstep(0.3, 0.7, big));
		c = mix(c, lin(vec3(0.53, 0.51, 0.33)), smoothstep(0.62, 0.8, mid) * 0.5);          // dry streaks
		float earth = smoothstep(0.74, 0.8, fbm(wp * 0.06 + 11.0));
		c = mix(c, lin(vec3(0.38, 0.31, 0.22)), earth * 0.7);                                  // bare earth
		c *= 1.0 + (hash(floor(wp * 2.5)) - 0.5) * 0.18 * fine;                                // blades
		ROUGHNESS = 0.95;
	} else if (mode == 1) {
		vec2 g = wp / slab;
		vec2 cell = floor(g);
		vec2 f = fract(g);
		float j = slab * 0.03;
		float jw = max(j, fw * 0.7);
		float joint = 1.0 - smoothstep(0.0, jw / slab, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
		c = base.rgb * (0.93 + 0.14 * hash(cell));      // base is already linear (source_color)
		c *= 1.0 - 0.32 * joint * fine;
		c *= 1.0 - 0.22 * smoothstep(0.55, 0.85, fbm(wp * 0.07 + 5.0));                     // stains
		c *= 1.0 + (hash(floor(wp * 6.0)) - 0.5) * 0.08 * fine;                                // grain
		ROUGHNESS = 0.9;
	} else {
		c = base.rgb * (0.9 + 0.2 * fbm(wp * 0.3));
		c *= 1.0 + (hash(floor(wp * 5.0)) - 0.5) * 0.22 * fine;                                // gravel
		c *= 1.0 - 0.15 * smoothstep(0.6, 0.8, fbm(wp * 0.05 + 2.0));
		ROUGHNESS = 1.0;
	}
	ALBEDO = c;
}
