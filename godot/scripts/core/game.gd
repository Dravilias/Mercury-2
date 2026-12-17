## Autoload "Game": settings that live for the whole session.
extends Node

var settings := {
	"px": 3.0,          # one rendered pixel = px screen pixels: 3 = the 3D scene at a third of the screen (F10: 1 to 4)
	"edges": true,      # a subtle darker line on silhouettes in the low-res image
	"shadows": true,
	"glow": true,       # bloom around bright things: alien lights, explosions, the tether
	"ssao": true,       # soft shading where things meet (buildings on the street, units on the ground)
	"master": 0.8, "sfx": 0.8, "voice": 0.9, "voices_on": true,
}
## command-line options after "--": --shot=<file.png> (save a screenshot and quit), --frames=<n>, --cam=x,z,dist,az,el
var args := {}

const SETTINGS_FILE := "user://settings.json"

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else "1"
	if FileAccess.file_exists(SETTINGS_FILE):
		var saved = JSON.parse_string(FileAccess.get_file_as_string(SETTINGS_FILE))
		if saved is Dictionary:
			for k in saved: if settings.has(k): settings[k] = saved[k]
	if args.has("px"): settings.px = float(args.px)

func save_settings() -> void:
	var f := FileAccess.open(SETTINGS_FILE, FileAccess.WRITE)
	if f: f.store_string(JSON.stringify(settings))

## the campaign between scene reloads: the state, and the mission picked on the campaign map (empty: show the map)
var campaign: Campaign = null
var next := {}
