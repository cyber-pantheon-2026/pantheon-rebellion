extends Node

var muted: bool = false
var _streams: Dictionary = {}
var _players: Array[AudioStreamPlayer] = []
var _idx: int = 0

func _ready() -> void:
	for i in range(6):
		var p: AudioStreamPlayer = AudioStreamPlayer.new()
		p.volume_db = -7.0
		add_child(p)
		_players.append(p)
	_streams["click"] = _make_wave(580.0, 820.0, 0.05, 0.24, false)
	_streams["slash"] = _make_wave(520.0, 140.0, 0.09, 0.34, true)
	_streams["heavy"] = _make_wave(220.0, 62.0, 0.17, 0.42, true)
	_streams["dash"] = _make_wave(320.0, 960.0, 0.10, 0.24, false)
	_streams["tag"] = _make_wave(440.0, 1320.0, 0.16, 0.32, true)
	_streams["style_up"] = _make_wave(660.0, 1180.0, 0.18, 0.30, true)
	_streams["hit"] = _make_wave(160.0, 58.0, 0.11, 0.38, true)
	_streams["victory"] = _make_wave(330.0, 660.0, 0.36, 0.36, true)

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
			# Heavy-metal soft distortion overdrive!
			raw = clampf(raw * 2.4 + sin(phase * 2.0) * 0.55, -1.0, 1.0)
		var env: float = (1.0 - u) * minf(1.0, u * 22.0)
		var s16: int = clampi(int(raw * amp * env * 32767.0), -32768, 32767)
		data[i * 2] = s16 & 0xFF
		data[i * 2 + 1] = (s16 >> 8) & 0xFF
	var wav: AudioStreamWAV = AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = sr
	wav.stereo = false
	wav.data = data
	return wav
