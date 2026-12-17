// The mothership's shield: a bubble that is nearly clear where you look straight through it and bright at its rim,
// with faint hexagonal cells drifting over it. Strength fades as the pylons feeding it fall.
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, fog_disabled;

uniform vec4 tint : source_color = vec4(1.0, 0.28, 0.12, 1.0);
uniform float strength = 1.0;

float hex_edge(vec2 p) {
	p *= vec2(1.0, 1.1547);
	vec2 a = mod(p, vec2(1.0, 1.732)) - vec2(0.5, 0.866);
	vec2 b = mod(p - vec2(0.5, 0.866), vec2(1.0, 1.732)) - vec2(0.5, 0.866);
	vec2 c = dot(a, a) < dot(b, b) ? a : b;
	vec2 q = abs(c);
	return max(q.x * 0.866 + q.y * 0.5, q.y);
}

void fragment() {
	float facing = abs(dot(NORMAL, VIEW));
	float rim = pow(1.0 - facing, 5.0);
	float cells = smoothstep(0.40, 0.47, hex_edge(UV * vec2(48.0, 24.0) + vec2(TIME * 0.05, 0.0)));
	float wave = 0.5 + 0.5 * sin(UV.y * 40.0 - TIME * 1.6);
	float a = (0.004 + rim * 0.22 + cells * (0.012 + rim * 0.1) * wave) * strength;
	ALBEDO = tint.rgb * a * 1.4;
}
