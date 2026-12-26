extends Node

var muted: bool = false
var _streams: Dictionary = {}
var _players: Array[AudioStreamPlayer] = []
var _idx: int = 0

func _ready() -> void:
	for i in range(8):
		var p: AudioStreamPlayer = AudioStreamPlayer.new()
		p.volume_db = -7.0
		add_child(p)
		_players.append(p)
	_streams["click"] = _make_wave(580.0, 860.0, 0.05, 0.24, false)
	_streams["slash"] = _make_wave(620.0, 165.0, 0.085, 0.34, true)
	_streams["slash2"] = _make_wave(740.0, 120.0, 0.11, 0.38, true)
	_streams["heavy"] = _make_wave(240.0, 56.0, 0.20, 0.46, true)
	_streams["hit_confirm"] = _make_wave(920.0, 180.0, 0.06, 0.30, true)
	_streams["dash"] = _make_wave(360.0, 1120.0, 0.10, 0.25, false)
	_streams["tag"] = _make_wave(440.0, 1380.0, 0.18, 0.34, true)
	_streams["style_up"] = _make_wave(660.0, 1260.0, 0.22, 0.32, true)
	_streams["hit"] = _make_wave(160.0, 52.0, 0.12, 0.40, true)
	_streams["victory"] = _make_wave(330.0, 660.0, 0.42, 0.38, true)

func toggle_mute() -> void:
	muted = not muted

func play(sfx: String) -> void:
	if muted or not _streams.has(sfx):
		return
	var p: AudioStreamPlayer = _players[_idx]
	_idx = (_idx + 1) % _players.size()
	p.stream = _streams[sfx]
	p.play()

func _make_wave(f0: float, f1: float, dur: float, amp: float, crunch: bool) -> AudioStreamWAV:
	var sr: int = 22050
	var count: int = int(sr * dur)
	var data: PackedByteArray = PackedByteArray()
	data.resize(count * 2)
	var phase: float = 0.0
	for i in range(count):
		var u: float = float(i) / maxf(1.0, float(count))
		var freq: float = lerpf(f0, f1, u)
		phase += TAU * freq / float(sr)
		var raw: float = sin(phase)
		if crunch:
			raw = clampf(raw * 2.6 + sin(phase * 2.0) * 0.52 + sin(phase * 3.0) * 0.22, -1.0, 1.0)
		var env: float = (1.0 - u) * minf(1.0, u * 26.0)
		var s16: int = clampi(int(raw * amp * env * 32767.0), -32768, 32767)
		data[i * 2] = s16 & 0xFF
		data[i * 2 + 1] = (s16 >> 8) & 0xFF
	var wav: AudioStreamWAV = AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = sr
	wav.stereo = false
	wav.data = data
	return wav
