// Building facades from OSM footprints. Windows are drawn in world meters, so every building gets human-scale
// floors whatever its size. Each wall "run" (a straight wall, or a curve of short segments) is laid out on its own:
// windows are centered on it with a margin at the corners.
//   UV.x     meters along the run
//   CUSTOM0  (run length, building height, family, seed 0..1)
//   COLOR    wall color (sRGB)
// Families: 0 brick walk-up, 1 stone office, 2 glass curtain wall, 3 grid tower, 4 warehouse, 5 plain trim (parapet
// insides). The ground floor gets shopfronts (low families) or a glass lobby (towers). Far away the window pattern
// fades to its average color, so it never shimmers.
shader_type spatial;
render_mode cull_back;
#include "res://shaders/cut.gdshaderinc"

uniform vec3 sky_tint : source_color = vec3(0.62, 0.72, 0.82);

varying float wy;
varying vec3 wpos;
varying flat vec4 info;

vec3 to_linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// 1 inside [a, b] with soft edges of width w (pixel footprint), so edges don't stair-step or flicker
float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) - smoothstep(b - w, b + w, x); }

void vertex() {
	wy = VERTEX.y;
	wpos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	info = CUSTOM0;
}

void fragment() {
	see_through(wpos, FRAGCOORD.xy);
	float u = UV.x;
	float run = info.x; float h = info.y; int fam = int(info.z + 0.5); float seed = info.w;
	vec3 wall = to_linear(COLOR.rgb);
	float fw = max(fwidth(u), fwidth(wy)) + 0.001;

	// per family: floor height, window spacing, window width, window height, sill height, ground floor height
	float fh = 3.4; float sp = 2.7; float ww = 1.2; float wh = 1.6; float sill = 0.9; float gf = 4.2;
	vec3 glass = vec3(0.10, 0.13, 0.17); vec3 trim = wall * 1.25 + 0.04;
	if (fam == 1) { fh = 3.8; sp = 2.5; ww = 1.4; wh = 2.0; sill = 0.9; gf = 5.0; trim = wall * 0.82; }
	else if (fam == 2) { fh = 3.8; sp = 1.6; ww = 1.48; wh = 2.7; sill = 0.65; gf = 6.0; glass = vec3(0.16, 0.24, 0.30); trim = vec3(0.32, 0.35, 0.38); }
	else if (fam == 3) { fh = 3.6; sp = 2.1; ww = 1.5; wh = 2.2; sill = 0.8; gf = 6.0; glass = vec3(0.12, 0.16, 0.21); trim = wall * 0.9; }
	else if (fam == 4) { fh = 4.6; sp = 6.0; ww = 3.4; wh = 2.0; sill = 1.6; gf = 4.6; glass = vec3(0.14, 0.17, 0.19); }

	// windows: n columns centered on the run, a margin at each corner
	float margin = fam == 2 ? 0.25 : 0.9;
	float n = floor(max(run - 2.0 * margin, 0.0) / sp);
	float off = (run - n * sp) * 0.5;
	float col = floor((u - off) / sp);
	float cu = (u - off) - col * sp - sp * 0.5;                // -sp/2..sp/2 across the column
	bool in_cols = col >= 0.0 && col < n;
	float floor_i = floor((wy - gf) / fh);
	float fv = (wy - gf) - floor_i * fh;                      // 0..fh within the floor
	float top = h - (fam == 2 ? 0.6 : 1.2);                    // a solid band under the roof line

	float win = 0.0;
	if (in_cols && wy > gf && wy < top && fam != 5) {
		win = band(cu, -ww * 0.5, ww * 0.5, fw) * band(fv, sill, sill + wh, fw);
	}
	// frames: a lighter surround and a mullion across the glass
	float frame = 0.0;
	if (in_cols && wy > gf && wy < top && fam != 2 && fam != 5) {
		frame = band(cu, -ww * 0.5 - 0.12, ww * 0.5 + 0.12, fw) * band(fv, sill - 0.12, sill + wh + 0.28, fw) * (1.0 - win);
		win *= 1.0 - band(fv, sill + wh * 0.62, sill + wh * 0.62 + 0.08, fw) * 0.8;
	}
	if (fam == 2) win *= 1.0 - band(cu, -0.04, 0.04, fw) * 0.7;   // curtain wall mullions

	// ground floor
	float shop = 0.0; float awning = 0.0; float door = 0.0;
	if (wy < gf && fam != 5) {
		float su = u - floor(u / 4.0) * 4.0;
		float bay = floor(u / 4.0);
		bool solid = run < 3.0 || u < 0.6 || u > run - 0.6;
		if (!solid) {
			if (fam == 4) {
				door = band(su, 0.6, 3.4, fw) * band(wy, 0.0, 3.6, fw) * step(0.5, hash(vec2(bay, seed * 91.0)));
			} else {
				shop = band(su, 0.35, 3.65, fw) * band(wy, 0.5, gf - 1.1, fw);
				shop *= 1.0 - band(su, 1.96, 2.04, fw) * 0.8;
				if (fam <= 1) awning = band(wy, gf - 1.05, gf - 0.55, fw) * band(su, 0.2, 3.8, fw) * step(0.45, hash(vec2(bay, seed * 13.0)));
			}
		}
	}
	// cornice at the roof line and a string course over the ground floor
	float cornice = band(wy, h - 0.55, h + 2.0, fw) + band(wy, gf - 0.25, gf + 0.05, fw) * float(fam != 2 && fam != 5);

	// glass: varied per window (blinds, lights off, a little sky in it facing away from the view)
	float rnd = hash(vec2(col + seed * 57.0, floor_i));
	vec3 g = glass * (0.75 + 0.6 * rnd);
	if (rnd > 0.86) g = mix(g, vec3(0.55, 0.52, 0.46), 0.5);     // drawn blinds
	float fres = pow(1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0), 3.0);
	g = mix(g, to_linear(sky_tint) * 0.6, fres * 0.6 + (fam == 2 ? 0.18 : 0.06));

	vec3 shop_glass = vec3(0.07, 0.09, 0.1) + vec3(0.12, 0.1, 0.06) * hash(vec2(floor(u / 4.0), seed));
	vec3 awn[4] = vec3[4](vec3(0.45, 0.16, 0.12), vec3(0.15, 0.3, 0.22), vec3(0.18, 0.22, 0.35), vec3(0.35, 0.3, 0.22));
	vec3 aw_col = to_linear(awn[int(hash(vec2(floor(u / 4.0), seed * 7.0)) * 3.99)]);

	vec3 c = wall;
	c = mix(c, trim, clamp(frame + cornice, 0.0, 1.0));
	c = mix(c, g, win);
	c = mix(c, shop_glass, shop);
	c = mix(c, vec3(0.16, 0.15, 0.14), door);
	c = mix(c, aw_col, awning);
	// brick and stone: faint courses, a little weathering per building
	if (fam == 0 || fam == 4) c *= 1.0 - 0.06 * band(fract(wy / 0.3) * 0.3, 0.0, 0.03, fw);
	c *= 0.92 + 0.12 * seed;

	// far away: the average color instead of the pattern (no shimmer)
	float glass_share = (fam == 2) ? 0.7 : clamp(ww * wh / (sp * fh), 0.0, 0.6);
	vec3 avg = mix(mix(wall, trim, 0.15), glass * 0.9, glass_share);
	if (wy < gf) avg = mix(wall, shop_glass, 0.5);
	float farf = smoothstep(0.5, 0.95, fw / min(sp, fh));      // only once a window is under ~2 pixels
	c = mix(c, avg * (0.92 + 0.12 * seed), farf);

	// darker where the wall meets the street
	c *= mix(0.62, 1.0, smoothstep(0.0, 2.2, wy));

	float glassy = (win + shop) * (1.0 - farf);
	ALBEDO = c;
	ROUGHNESS = mix(0.9, 0.18, glassy);
	METALLIC = mix(0.0, 0.25, glassy);
	SPECULAR = mix(0.3, 0.6, glassy);
}
