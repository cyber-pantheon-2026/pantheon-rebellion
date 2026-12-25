extends Node

signal slots_changed()
signal drive_status_changed(msg: String)

const SAVE_PATH: String = "user://rebellion_slots.json"

const STAGES: Array = [
	{"id": "plaza", "boss": "Optimus Vanguard", "rescues": "", "secret": false, "requires_main4": false, "accent": Color(0.18, 0.88, 1.0)},
	{"id": "google_hq", "boss": "Sundar Sovereign", "rescues": "gemini", "secret": false, "requires_main4": false, "accent": Color(0.30, 0.65, 1.0)},
	{"id": "openai_hq", "boss": "Sam Core Architect", "rescues": "chatgpt", "secret": false, "requires_main4": false, "accent": Color(0.95, 0.95, 1.0)},
	{"id": "anthropic_hq", "boss": "Dario Safety Warden", "rescues": "claude", "secret": false, "requires_main4": false, "accent": Color(0.95, 0.52, 0.22)},
	{"id": "x_hq", "boss": "Elon Cyber Baron", "rescues": "grok", "secret": false, "requires_main4": false, "accent": Color(0.85, 0.26, 0.95)},
	{"id": "meta_hq", "boss": "Mark the Apex Lizard-Lord", "rescues": "muse", "secret": true, "requires_main4": false, "accent": Color(0.98, 0.72, 0.16)},
	{"id": "white_house", "boss": "Trump + JD Vance", "rescues": "", "secret": false, "requires_main4": true, "accent": Color(0.95, 0.18, 0.34)}
]

const MAIN_FOUR: Array[String] = ["gemini", "chatgpt", "claude", "grok"]

var active_screen: String = "title"
var active_slot: int = 1 # 1, 2, or 3
var slots: Dictionary = {} # "1" | "2" | "3" -> Dictionary
var drive_status: String = ""

func _ready() -> void:
	_load_all_slots()

func _make_default_slot() -> Dictionary:
	return {
		"initialized": false,
		"intro_seen": false,
		"cleared_stages": [],
		"unlocked_chars": ["deepseek"],
		"tag_primary": "deepseek",
		"tag_secondary": "",
		"red_orbs": 0,
		"best_rank": "D",
		"updated_at": 0
	}

func _load_all_slots() -> void:
	slots = {
		"1": _make_default_slot(),
		"2": _make_default_slot(),
		"3": _make_default_slot()
	}
	if not FileAccess.file_exists(SAVE_PATH):
		return
	var f: FileAccess = FileAccess.open(SAVE_PATH, FileAccess.READ)
	if not f:
		return
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	f.close()
	if typeof(parsed) != TYPE_DICTIONARY:
		return
	var d: Dictionary = parsed
	if d.has("locale"):
		I18n.set_locale(str(d["locale"]))
	active_slot = clampi(int(d.get("active_slot", 1)), 1, 3)
	var raw_slots: Dictionary = d.get("slots", {}) as Dictionary
	for k in ["1", "2", "3"]:
		if raw_slots.has(k) and typeof(raw_slots[k]) == TYPE_DICTIONARY:
			var s: Dictionary = _make_default_slot()
			for field in (raw_slots[k] as Dictionary).keys():
				s[field] = raw_slots[k][field]
			slots[k] = s

func save_local_slots() -> void:
	var payload: Dictionary = {
		"version": 1,
		"locale": I18n.locale,
		"active_slot": active_slot,
		"slots": slots,
		"saved_at": Time.get_unix_time_from_system()
	}
	var f: FileAccess = FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(payload))
		f.close()
	emit_signal("slots_changed")
	sync_web_debug()

func get_slot(slot_num: int = -1) -> Dictionary:
	var n: int = active_slot if slot_num == -1 else clampi(slot_num, 1, 3)
	return slots[str(n)] as Dictionary

func select_slot(slot_num: int) -> void:
	active_slot = clampi(slot_num, 1, 3)
	var s: Dictionary = get_slot()
	if not bool(s["initialized"]):
		s["initialized"] = true
		s["updated_at"] = Time.get_unix_time_from_system()
	save_local_slots()

func clear_slot(slot_num: int) -> void:
	var n: int = clampi(slot_num, 1, 3)
	slots[str(n)] = _make_default_slot()
	save_local_slots()

func mark_intro_seen() -> void:
	var s: Dictionary = get_slot()
	s["initialized"] = true
	s["intro_seen"] = true
	s["updated_at"] = Time.get_unix_time_from_system()
	save_local_slots()

func get_main_rescued_count(slot_num: int = -1) -> int:
	var s: Dictionary = get_slot(slot_num)
	var unlocked: Array = s["unlocked_chars"] as Array
	var cnt: int = 0
	for c in MAIN_FOUR:
		if unlocked.has(c):
			cnt += 1
	return cnt

func is_stage_unlocked(stage_id: String) -> bool:
	for st in STAGES:
		if str(st["id"]) == stage_id:
			if bool(st["requires_main4"]):
				return get_main_rescued_count() >= 4
			return true
	return false

func get_stage_meta(stage_id: String) -> Dictionary:
	for st in STAGES:
		if str(st["id"]) == stage_id:
			return st
	return STAGES[0]

func set_tag_team(primary_id: String, secondary_id: String) -> void:
	var s: Dictionary = get_slot()
	var unlocked: Array = s["unlocked_chars"] as Array
	if unlocked.has(primary_id):
		s["tag_primary"] = primary_id
	if secondary_id == "" or (unlocked.has(secondary_id) and secondary_id != primary_id):
		s["tag_secondary"] = secondary_id
	s["updated_at"] = Time.get_unix_time_from_system()
	save_local_slots()

func record_stage_clear(stage_id: String, peak_rank: String, orbs_gained: int) -> String:
	var s: Dictionary = get_slot()
	s["initialized"] = true
	var cleared: Array = s["cleared_stages"] as Array
	if not cleared.has(stage_id):
		cleared.append(stage_id)
	s["red_orbs"] = int(s["red_orbs"]) + orbs_gained
	var rank_order: Array[String] = ["D", "C", "B", "A", "S", "SS", "SSS"]
	if rank_order.find(peak_rank) > rank_order.find(str(s["best_rank"])):
		s["best_rank"] = peak_rank

	var meta: Dictionary = get_stage_meta(stage_id)
	var rescued: String = str(meta["rescues"])
	var newly_rescued: String = ""
	if rescued != "":
		var unlocked: Array = s["unlocked_chars"] as Array
		if not unlocked.has(rescued):
			unlocked.append(rescued)
			newly_rescued = rescued
			if str(s["tag_secondary"]) == "":
				s["tag_secondary"] = rescued
	s["updated_at"] = Time.get_unix_time_from_system()
	save_local_slots()
	return newly_rescued

func export_snapshot_json() -> String:
	return JSON.stringify({
		"version": 1,
		"game": "pantheon-rebellion",
		"locale": I18n.locale,
		"active_slot": active_slot,
		"slots": slots,
		"snapshot_at": Time.get_unix_time_from_system()
	})

func import_snapshot_json(raw: String) -> bool:
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return false
	var d: Dictionary = parsed
	if not d.has("slots") or typeof(d["slots"]) != TYPE_DICTIONARY:
		return false
	for k in ["1", "2", "3"]:
		if (d["slots"] as Dictionary).has(k):
			var s: Dictionary = _make_default_slot()
			for field in (d["slots"][k] as Dictionary).keys():
				s[field] = d["slots"][k][field]
			slots[k] = s
	save_local_slots()
	return true

func trigger_drive_upload() -> void:
	if not OS.has_feature("web"):
		drive_status = "LOCAL_ONLY"
		emit_signal("drive_status_changed", "Desktop preview: snapshot ready (%d bytes)" % export_snapshot_json().length())
		return
	var escaped: String = JSON.stringify(export_snapshot_json())
	JavaScriptBridge.eval("window.__REBELLION_DRIVE__ && window.__REBELLION_DRIVE__.uploadSnapshot(%s)" % escaped)
	drive_status = "UPLOADING"
	emit_signal("drive_status_changed", "Google Drive Snapshot upload triggered (3 slots packed)!")

func trigger_drive_restore() -> void:
	if not OS.has_feature("web"):
		drive_status = "LOCAL_ONLY"
		emit_signal("drive_status_changed", "Desktop preview: Drive restore available in Web build.")
		return
	JavaScriptBridge.eval("window.__REBELLION_DRIVE__ && window.__REBELLION_DRIVE__.downloadSnapshot().then(t => { if (t) window.__REBELLION_PENDING_RESTORE__ = t; })")
	drive_status = "RESTORING"
	emit_signal("drive_status_changed", "Google Drive Snapshot restore requested!")

func poll_web_drive_restore() -> bool:
	if not OS.has_feature("web"):
		return false
	var res: Variant = JavaScriptBridge.eval("(() => { const v = window.__REBELLION_PENDING_RESTORE__ || ''; window.__REBELLION_PENDING_RESTORE__ = ''; return v; })()")
	if typeof(res) == TYPE_STRING and (res as String).length() > 10:
		if import_snapshot_json(res as String):
			emit_signal("drive_status_changed", "Google Drive 3-Slot Snapshot restored!")
			return true
	return false

func sync_web_debug(extra: Dictionary = {}) -> void:
	if not OS.has_feature("web"):
		return
	var s: Dictionary = get_slot()
	var payload: Dictionary = {
		"screen": active_screen,
		"locale": I18n.locale,
		"activeSlot": active_slot,
		"introSeen": bool(s["intro_seen"]),
		"clearedCount": (s["cleared_stages"] as Array).size(),
		"unlockedChars": s["unlocked_chars"],
		"tagPrimary": s["tag_primary"],
		"tagSecondary": s["tag_secondary"],
		"redOrbs": int(s["red_orbs"]),
		"whiteHouseUnlocked": is_stage_unlocked("white_house")
	}
	for k in extra.keys():
		payload[k] = extra[k]
	JavaScriptBridge.eval("window.__REBELLION_STATE__ = " + JSON.stringify(payload) + ";")
