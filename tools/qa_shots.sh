#!/bin/sh
# Visual QA screenshots: the same cameras every time, so "before" and "after" can be compared.
# Usage: sh tools/qa_shots.sh <before|after|tag> [only-name-filter]
# Opens a Godot window for each run (a few seconds for map shots, up to ~90 s for mission runs).
cd "$(dirname "$0")/.." || exit 1
TAG=${1:-before}
ONLY=${2:-}
GODOT=/c/Users/kubag/Godot/4.8/Godot_v4.8-stable_win64_console.exe
OUT="$(cygpath -m "$PWD")/docs/godot_shots/qa"
mkdir -p "$OUT"
run() { # name, args...
	name=$1; shift
	case "$name" in *"$ONLY"*) ;; *) return ;; esac
	# the game quits itself (watchdog --quit_s); timeout and taskkill make sure no window is ever left behind
	timeout 420 "$GODOT" --path godot --audio-driver Dummy --resolution 1280x720 "$@" -- --quit_s=400 2>&1 | grep -E "SHOT|ERROR|SCRIPT ERROR|WATCHDOG" | head -20
	taskkill //F //IM Godot_v4.8-stable_win64_console.exe >/dev/null 2>&1
}
# map views without a mission: wide (high) and street level (low), x,z,dist,az,el
for m in battery:-450,540 fidi:-200,60 seaport:470,100 jersey:100,0 red_hook:-150,-200 civic:250,-600 mothership:640,-650; do
	id=${m%%:*}; xz=${m#*:}
	run "${id}_wide" -- --map=$id --frames=40 --cam=$xz,420,2.6,0.85 "--shot=$OUT/${TAG}_${id}_wide.png"
	run "${id}_street" -- --map=$id --frames=40 --cam=$xz,40,2.6,0.25 "--shot=$OUT/${TAG}_${id}_street.png"
done
# the campaign screen and the Marines lineup
run campaign -- --frames=40 "--shot=$OUT/${TAG}_campaign.png"
run marines -- --test=marines --md --map=battery "--out=$OUT/${TAG}_marines"
# missions with their scripted cameras (stand-in player; --shotsonly quits after the last shot)
for t in battery fidi civic mothership; do
	run "m_$t" -- --test=$t --timescale=4 --shots --shotsonly "--out=$OUT/${TAG}_m_$t"
done
