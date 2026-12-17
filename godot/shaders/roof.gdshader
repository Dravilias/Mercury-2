// Flat roofs: tar and gravel (world-mapped), tinted per building by vertex color; see-through like the walls.
shader_type spatial;
#include "res://shaders/cut.gdshaderinc"

uniform sampler2D gravel : source_color, filter_linear_mipmap_anisotropic, repeat_enable;

varying vec3 wpos;

vec3 to_linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }

void vertex() {
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	see_through(wpos, FRAGCOORD.xy);
	vec3 g = texture(gravel, wpos.xz / 6.0).rgb;
	ALBEDO = g * to_linear(COLOR.rgb) * 1.6;
	ROUGHNESS = 0.95;
}
