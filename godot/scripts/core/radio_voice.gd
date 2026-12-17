## Radio voices: the operating system's text-to-speech reads the radio traffic. Each speaker (HQ, the destroyer,
## each platoon, Bravo, the boats) gets one voice with its own pitch and pace, so callsigns sound different.
## One line at a time: while someone talks, routine chatter is dropped and important calls wait in a short queue.
## Off in tests (unless --voice) and when Game.settings.voices_on is false.
class_name RadioVoice
extends Node

var voices: PackedStringArray
var queue: Array = []              # [voice, pitch, rate, text]
var by_speaker := {}
var enabled := false

## who matters enough to wait for the channel (everyone else is dropped while it's busy)
const PRIORITY := ["Mercury Actual", "Mercury Air", "Bravo Actual", "Boat", "Civilians"]

func _ready() -> void:
	enabled = Game.settings.get("voices_on", true) and (not Game.args.has("test") or Game.args.has("voice")) and DisplayServer.has_feature(DisplayServer.FEATURE_TEXT_TO_SPEECH)
	if enabled:
		voices = DisplayServer.tts_get_voices_for_language("en")
		if voices.is_empty(): enabled = false
	if Game.args.has("voicecheck"):   # silent: lists what the system offers
		print("TTS feature: %s, English voices: %d, enabled: %s" % [DisplayServer.has_feature(DisplayServer.FEATURE_TEXT_TO_SPEECH), DisplayServer.tts_get_voices_for_language("en").size(), enabled])
		for v in DisplayServer.tts_get_voices(): print("  voice: ", v.name, " ", v.language)

func _voice_for(who: String) -> Array:
	if not by_speaker.has(who):
		var h := absi(hash(who))
		var pitch := 0.85 + float(h % 7) * 0.05            # 0.85 .. 1.15
		var rate := 1.05 + float((h / 7) % 5) * 0.05       # a little quick: radio talk
		if who == "Civilians": pitch = 1.2; rate = 1.25
		by_speaker[who] = [voices[h % voices.size()], pitch, rate]
	return by_speaker[who]

func say(who: String, text: String) -> void:
	if not enabled: return
	var v := _voice_for(who)
	var line := [v[0], v[1], v[2], text]
	if DisplayServer.tts_is_speaking() or not queue.is_empty():
		if not PRIORITY.has(who) or queue.size() >= 2: return
		queue.append(line); return
	_speak(line)

func _speak(line: Array) -> void:
	var vol := int(100.0 * float(Game.settings.get("voice", 0.9)) * float(Game.settings.get("master", 0.8)))
	DisplayServer.tts_speak(line[3], line[0], vol, line[1], line[2])

func _process(_dt: float) -> void:
	if enabled and not queue.is_empty() and not DisplayServer.tts_is_speaking():
		_speak(queue.pop_front())

func _exit_tree() -> void:
	if enabled: DisplayServer.tts_stop()
