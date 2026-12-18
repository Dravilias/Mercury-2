// Flat roofs, as the gameplay camera sees most of them: a membrane or tar roof in the building's own tone (vertex
// color), laid in strips with seams, patched in places, stained by water and dirt, a little lighter where newer.
// See-through near the camera's focus like the walls.
shader_type spatial;
#include "res://shaders/cut.gdshaderinc"

uniform sampler2D gravel : source_color, filter_linear_mipmap_anisotropic, repeat_enable;

varying vec3 wpos;

vec3 to_linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.07; a *= 0.5; } return v; }

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	see_through(wpos, FRAGCOORD.xy);
	vec2 p = wpos.xz;
	float fw = length(fwidth(p)) + 0.0001;
	float fine = 1.0 - smoothstep(0.1, 0.4, fw);
	vec3 c = to_linear(COLOR.rgb);
	// membrane strips 1.8 m wide, each a slightly different age; seams between them
	float strip = floor(p.x / 1.8 + floor(wpos.y * 0.37));
	c *= 0.9 + 0.16 * hash(vec2(strip, floor(wpos.y)));
	float sf = fract(p.x / 1.8);
	c *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, max(0.025, fw / 1.8), min(sf, 1.0 - sf))) * fine;
	// patches of newer membrane, dark water stains, dirt
	c = mix(c, c * 1.22 + 0.02, smoothstep(0.66, 0.7, fbm(p * 0.09 + 17.0)) * 0.7);
	c *= 1.0 - 0.28 * smoothstep(0.55, 0.8, fbm(p * 0.05 + 3.0));
	c *= 1.0 - 0.12 * smoothstep(0.6, 0.75, noise(p * 0.6)) * fine;
	// gravel grain on top
	c *= mix(1.0, texture(gravel, p / 4.0).r * 2.0, 0.35 * fine);
	ALBEDO = c;
	ROUGHNESS = 0.9;
}
