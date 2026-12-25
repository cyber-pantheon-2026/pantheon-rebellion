extends Control

const TitleScript := preload("res://scripts/TitleScreenView.gd")
const CutsceneScript := preload("res://scripts/OpeningCutsceneView.gd")
const HubScript := preload("res://scripts/ChapterHubView.gd")
const CombatScript := preload("res://scripts/CombatArena3D.gd")

var _current_view: Node = null
var _poll_accum: float = 0.0

func _ready() -> void:
	theme = UITheme.create_theme()
	show_title()

func _process(delta: float) -> void:
	_poll_accum += delta
	if _poll_accum >= 0.6:
		_poll_accum = 0.0
		SaveManager.poll_web_drive_restore()

func _clear_view() -> void:
	if _current_view and is_instance_valid(_current_view):
		_current_view.queue_free()
		_current_view = null

func show_title() -> void:
	_clear_view()
	SaveManager.active_screen = "title"
	var v: Control = TitleScript.new()
	v.set_anchors_preset(Control.PRESET_FULL_RECT)
	v.connect("slot_entered", Callable(self, "_on_slot_entered"))
	add_child(v)
	_current_view = v
	SaveManager.sync_web_debug()

func _on_slot_entered(slot_num: int) -> void:
	SaveManager.select_slot(slot_num)
	var s: Dictionary = SaveManager.get_slot()
	if not bool(s["intro_seen"]):
		show_cutscene()
	else:
		show_hub()

func show_cutscene() -> void:
	_clear_view()
	SaveManager.active_screen = "cutscene"
	var v: Control = CutsceneScript.new()
	v.set_anchors_preset(Control.PRESET_FULL_RECT)
	v.connect("cutscene_finished", Callable(self, "_on_cutscene_finished"))
	add_child(v)
	_current_view = v
	SaveManager.sync_web_debug()

func _on_cutscene_finished() -> void:
	SaveManager.mark_intro_seen()
	show_combat("plaza")

func show_hub() -> void:
	_clear_view()
	SaveManager.active_screen = "hub"
	var v: Control = HubScript.new()
	v.set_anchors_preset(Control.PRESET_FULL_RECT)
	v.connect("launch_stage", Callable(self, "show_combat"))
	v.connect("back_to_title", Callable(self, "show_title"))
	v.connect("replay_intro", Callable(self, "show_cutscene"))
	add_child(v)
	_current_view = v
	SaveManager.sync_web_debug()

func show_combat(stage_id: String) -> void:
	_clear_view()
	SaveManager.active_screen = "combat"
	var v: Control = CombatScript.new()
	v.set_anchors_preset(Control.PRESET_FULL_RECT)
	v.set("stage_id", stage_id)
	v.connect("combat_exited", Callable(self, "show_hub"))
	add_child(v)
	_current_view = v
	SaveManager.sync_web_debug({"stageId": stage_id})
