// See-through for buildings between the camera and what it looks at (the camera's focus point): inside a cylinder
// around that line, short of the focus, every other pixel is dropped (a checker), so units and objectives behind a
// tower stay visible while the tower still shows its outline. cut_r = 0 turns it off.
uniform vec3 cut_focus = vec3(0.0);
uniform float cut_r = 0.0;
uniform vec3 cut_cam = vec3(0.0);       // the view camera (set from script: in the shadow pass CAMERA_POSITION_WORLD is the sun)

void see_through(vec3 wp, vec2 frag) {
	vec3 cam = cut_cam;
	if (cut_r <= 0.0) return;
	vec3 d = cut_focus - cam;
	float L = length(d);
	if (L < 1.0) return;
	vec3 dir = d / L;
	float t = dot(wp - cam, dir);
	if (t < 1.0 || t > L - 4.0) return;
	float r = length((wp - cam) - dir * t);
	float rad = cut_r * mix(0.45, 1.0, clamp(t / L, 0.0, 1.0));     // narrower near the camera, full width at the focus
	if (r > rad) return;
	float checker = mod(floor(frag.x) + floor(frag.y), 2.0);
	bool drop = (r < rad * 0.75) ? (checker < 1.0 || mod(floor(frag.y), 2.0) < 1.0) : (checker < 1.0);   // 3 of 4 pixels inside, half at the rim
	if (drop) discard;
}
