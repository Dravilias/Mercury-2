## Autoload "Game": settings that live for the whole session.
extends Node

var settings := {
	"px": 1.5,          # one rendered pixel = px screen pixels (the approved look)
	"shadows": true,
	"master": 0.8, "sfx": 0.8, "voice": 0.9, "voices_on": true,
}
## command-line options after "--": --shot=<file.png> (save a screenshot and quit), --frames=<n>, --cam=x,z,dist,az,el
var args := {}

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else "1"

## the campaign between scene reloads: the state, and the mission picked on the campaign map (empty: show the map)
var campaign: Campaign = null
var next := {}
