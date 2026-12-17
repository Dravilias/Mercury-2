// The tether: an energy column with a white-hot core that fades out to its edges, and pulses running down it.
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, fog_disabled;

uniform vec4 tint : source_color = vec4(1.0, 0.2, 0.06, 1.0);
uniform float power = 1.0;
uniform float core = 0.0;   // 1: the thin inner core (whiter, no edge fade)

void fragment() {
	float facing = abs(dot(NORMAL, VIEW));
	float body = mix(pow(facing, 1.6), 1.0, core);
	float pulse = 0.65 + 0.35 * sin(UV.y * 60.0 + TIME * 9.0) * sin(UV.y * 13.0 + TIME * 3.0);
	vec3 c = mix(tint.rgb, vec3(1.0, 0.85, 0.7), core * 0.7);
	ALBEDO = c * body * pulse * power * (core > 0.5 ? 2.2 : 1.1);
}
