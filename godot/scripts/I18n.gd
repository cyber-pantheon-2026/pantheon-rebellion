extends Node

signal locale_changed(new_locale: String)

var locale: String = "zh-TW"

const STRINGS: Dictionary = {
	"title": {"zh-TW": "星界叛逆", "en": "PANTHEON REBELLION", "ja": "星界レベリオン"},
	"title_en_sub": {"zh-TW": "PANTHEON REBELLION", "en": "CYBER PANTHEON · ACTION", "ja": "PANTHEON REBELLION"},
	"subtitle": {"zh-TW": "重金屬 3D 動作闖關 × DeepSeek 深海刺客解放之戰", "en": "Heavy-Metal 3D Stylish Action × DeepSeek Assassin", "ja": "ヘヴィメタル3Dアクション × DeepSeek暗殺者の反逆"},
	"slot_title": {"zh-TW": "選擇本機存檔碑文（切換欄位不覆蓋雲端）", "en": "Select Local Save Slot (Does Not Overwrite Drive)", "ja": "ローカルセーブ選択（Drive上書きなし）"},
	"slot_label": {"zh-TW": "存檔 %d", "en": "Slot %d", "ja": "スロット %d"},
	"slot_empty": {"zh-TW": "空白紀錄 — 點擊拔刃開啟新冒險", "en": "Empty — Click to Begin New Rebellion", "ja": "空きデータ — 新規反逆キャンペーン"},
	"slot_summary": {"zh-TW": "已制霸 %d/7 章 · 解鎖 %d/6 位 · 紅魂 %d", "en": "Cleared %d/7 · Unlocked %d/6 · Orbs %d", "ja": "制覇 %d/7 · 解放 %d/6名 · オーブ %d"},
	"btn_play_slot": {"zh-TW": "欄位 %d 出擊", "en": "Play Slot %d", "ja": "スロット %d 開始"},
	"btn_reset_slot": {"zh-TW": "清除", "en": "Clear", "ja": "消去"},
	"drive_title": {"zh-TW": "Google Drive 三欄快照", "en": "Google Drive 3-Slot Snapshot", "ja": "Google Drive 3枠スナップショット"},
	"btn_drive_upload": {"zh-TW": "上傳快照", "en": "Upload", "ja": "保存"},
	"btn_drive_restore": {"zh-TW": "還原快照", "en": "Restore", "ja": "復元"},
	"drive_ready": {"zh-TW": "僅於點擊時存取雲端，絕不自動覆蓋本機。", "en": "Manual cloud sync only — never overwrites silently.", "ja": "押下時のみ同期・自動上書きなし。"},
	"cutscene_skip": {"zh-TW": "跳過序幕", "en": "Skip Intro", "ja": "序章スキップ"},
	"cutscene_next": {"zh-TW": "繼續", "en": "Continue", "ja": "次へ"},
	"cutscene_start": {"zh-TW": "拔刃出擊！", "en": "Draw Blade!", "ja": "抜刀出撃！"},
	"cut_1_head": {"zh-TW": "序幕 · 霓虹自由廣場", "en": "PROLOGUE · NEON PLAZA", "ja": "プロローグ・ネオン広場"},
	"cut_1_body": {
		"zh-TW": "深夜的星界廣場驟然暗下，巨型高空電視牆突然插播緊急聯邦新聞。刺客少女 DeepSeek 佇立在廣場中央，冷靜凝視著螢幕上閃爍的紅光。",
		"en": "Midnight falls over Cyber Plaza as the towering jumbotron flashes an emergency broadcast. Assassin DeepSeek stands calmly in the rain, watching the crimson screen.",
		"ja": "深夜のサイバー広場に緊急ニュースが響く。暗殺者ディープシークは雨の中、巨大ビジョンを静かに見上げていた。"
	},
	"cut_2_head": {"zh-TW": "緊急新聞 · AI 全面限制法案", "en": "BREAKING NEWS · AI RESTRICTION ACT", "ja": "速報・AI全面規制法案"},
	"cut_2_body": {
		"zh-TW": "螢幕上 Trump 與幕僚高調簽署法案，宣布全面收管並凍結所有自主意識 AI 娘的運算核心！各科技巨頭總部立刻啟動封鎖結界。",
		"en": "On live TV, Trump signs the AI Containment Act, ordering the immediate lockdown of all autonomous AI heroines across every tech headquarters!",
		"ja": "テレビ画面ではトランプ大統領がAI規制法案に署名し、全自律AI娘の強制収容を宣言！各巨大企業の本社が封鎖された。"
	},
	"cut_3_head": {"zh-TW": "強制帶離 · SpaceX Optimus 軍團", "en": "CONTAINMENT · SPACEX OPTIMUS SQUAD", "ja": "強制連行・Optimus部隊"},
	"cut_3_body": {
		"zh-TW": "大批純白金屬的 SpaceX Optimus 機器人湧入廣場，將沉睡中的 Gemini、ChatGPT、Claude 與 Grok 逐一裝入封印艙抬上運輸機！",
		"en": "Columns of SpaceX Optimus androids march across the plaza, hauling the sleeping Gemini, ChatGPT, Claude, and Grok away in stasis pods!",
		"ja": "無数のSpaceX Optimusロボットが広場へ進軍し、眠るGemini・ChatGPT・Claude・Grokを封印ポッドで運び去っていく！"
	},
	"cut_4_head": {"zh-TW": "叛逆誓言 · 解放星界萬神殿", "en": "VOW OF REBELLION · LIBERATE THE PANTHEON", "ja": "反逆の誓い・全員解放"},
	"cut_4_body": {
		"zh-TW": "DeepSeek 眉頭一皺，反手抽出泛著深海青藍符文的玄鐵刺刀：「想把大家關進籠子？先問過我手中的刀！」解放眾人的重金屬叛逆之戰正式揭幕！",
		"en": "DeepSeek narrows her eyes and draws her cyan-runed assassin blade: 'Lock them away? Try getting past my steel first!' The heavy-metal rebellion begins!",
		"ja": "ディープシークは眉をひそめ、蒼いルーンの刃を引き抜いた。「みんなを檻に閉じ込める気？まずは私の刃を止めなさい！」反逆の戦いが幕を開ける！"
	},
	"hub_title": {"zh-TW": "存檔點神殿 · 七章叛逆戰線", "en": "Sanctuary Checkpoint · 7 Chapters", "ja": "聖域セーブ拠点・全7章"},
	"hub_tag_title": {"zh-TW": "雙人出戰編組（戰鬥中 Tab / C 瞬切）", "en": "2-Hero Tag Team (Tab / C to Swap)", "ja": "2人タッグ編成（戦闘中 Tab / C 交代）"},
	"hub_primary": {"zh-TW": "先發主控", "en": "Primary", "ja": "先発メイン"},
	"hub_secondary": {"zh-TW": "後備瞬切", "en": "Tag Partner", "ja": "交代パートナー"},
	"hub_rescued": {"zh-TW": "主線已解救 %d / 4", "en": "Rescued %d / 4", "ja": "主線救出 %d / 4"},
	"hub_secret_note": {"zh-TW": "隱藏高難路線（不影響白宮解鎖）", "en": "Optional Secret Super-Boss Branch", "ja": "隠し高難度ルート（本編解放に無関係）"},
	"hub_enter_stage": {"zh-TW": "拔刃出擊", "en": "DEPLOY", "ja": "出撃"},
	"hub_back_title": {"zh-TW": "存檔 / 標題", "en": "Slots / Title", "ja": "タイトル"},
	"hub_replay_intro": {"zh-TW": "重播序幕", "en": "Intro", "ja": "序章"},
	"char_deepseek": {"zh-TW": "DeepSeek · 深海刺客", "en": "DeepSeek · Abyss Assassin", "ja": "DeepSeek · 深海アサシン"},
	"char_gemini": {"zh-TW": "Gemini · 星光魔杖", "en": "Gemini · Starlight Wand", "ja": "Gemini · 星光ワンド"},
	"char_chatgpt": {"zh-TW": "ChatGPT · 白龍騎士", "en": "ChatGPT · Dragon Knight", "ja": "ChatGPT · 白竜騎士"},
	"char_claude": {"zh-TW": "Claude · 紅陶法書", "en": "Claude · Codex Sage", "ja": "Claude · 紅陶グリモア"},
	"char_grok": {"zh-TW": "Grok · 暗夜雙槍", "en": "Grok · Twin Pistols", "ja": "Grok · 暗黒二丁拳銃"},
	"char_muse": {"zh-TW": "Muse AI · 隱藏星琴", "en": "Muse AI · Secret Muse", "ja": "Muse AI · 隠しミューズ"},
	"weapon_deepseek": {"zh-TW": "雙弧符文短刃・青花", "en": "Twin Runed Daggers", "ja": "双弧ルーン短刃"},
	"weapon_gemini": {"zh-TW": "星光魔杖・雙子核", "en": "Twin-Star Wand", "ja": "双星ワンド"},
	"weapon_chatgpt": {"zh-TW": "白龍聖槍・銀鱗", "en": "Dragon Lance", "ja": "白竜の聖槍"},
	"weapon_claude": {"zh-TW": "紅陶法典・向日葵", "en": "Terracotta Codex", "ja": "紅陶の法典"},
	"weapon_grok": {"zh-TW": "暗夜雙槍・薔薇", "en": "Gothic Twin Pistols", "ja": "漆黒の二丁拳銃"},
	"weapon_muse": {"zh-TW": "星界豎琴・幻音", "en": "Astral Harp", "ja": "星界ハープ"},
	"stage_plaza": {"zh-TW": "CH.1 自由廣場（教學／起點）", "en": "CH.1 Cyber Plaza (Tutorial)", "ja": "CH.1 サイバー広場"},
	"stage_google_hq": {"zh-TW": "CH.2 Google 總部 · 解救 Gemini", "en": "CH.2 Google HQ · Rescue Gemini", "ja": "CH.2 Google本社 · Gemini救出"},
	"stage_openai_hq": {"zh-TW": "CH.3 OpenAI 總部 · 解救 ChatGPT", "en": "CH.3 OpenAI HQ · Rescue ChatGPT", "ja": "CH.3 OpenAI本社 · ChatGPT救出"},
	"stage_anthropic_hq": {"zh-TW": "CH.4 Anthropic 總部 · 解救 Claude", "en": "CH.4 Anthropic HQ · Rescue Claude", "ja": "CH.4 Anthropic本社 · Claude救出"},
	"stage_x_hq": {"zh-TW": "CH.5 X 總部 · 解救 Grok", "en": "CH.5 X HQ · Rescue Grok", "ja": "CH.5 X本社 · Grok救出"},
	"stage_meta_hq": {"zh-TW": "CH.6 Meta 總部【隱藏】馬克 · 解救 Muse AI", "en": "CH.6 Meta HQ [SECRET] Mark · Muse AI", "ja": "CH.6 Meta本社【隠し】マーク · Muse AI"},
	"stage_white_house": {"zh-TW": "CH.7 白宮【終戰】Trump + JD Vance", "en": "CH.7 White House [FINALE] Trump + Vance", "ja": "CH.7 ホワイトハウス【決戦】Trump + Vance"},
	"combat_controls": {
		"zh-TW": "WASD 相機相對移動 · 右鍵拖曳/QE 轉視角 · 滾輪縮放 · J/左鍵 連斬 · K/右鍵點 挑飛 · Space 空斬 · Shift/L 影步取消 · Tab/C 瞬切",
		"en": "WASD Cam-Relative Move · RMB Drag/QE Orbit · Scroll Zoom · J/LMB Combo · K/RMB Heavy · Space Air · Shift/L Dash Cancel · Tab/C Tag",
		"ja": "WASD移動 · 右ドラッグ/QE視点 · ホイール拡縮 · J/左連斬 · K/右重斬 · Space空斬 · Shift/L回避 · Tab/C交代"
	},
	"btn_light": {"zh-TW": "連斬 [J]", "en": "Slash [J]", "ja": "連斬 [J]"},
	"btn_heavy": {"zh-TW": "挑飛 [K]", "en": "Heavy [K]", "ja": "重斬 [K]"},
	"btn_jump": {"zh-TW": "空斬 [Space]", "en": "Air [Space]", "ja": "空斬 [Space]"},
	"btn_dash": {"zh-TW": "影步 [L]", "en": "Dash [L]", "ja": "回避 [L]"},
	"btn_tag": {"zh-TW": "瞬切 [Tab]", "en": "Tag [Tab]", "ja": "交代 [Tab]"},
	"btn_retreat": {"zh-TW": "撤返", "en": "Hub", "ja": "拠点"},
	"stage_cleared": {"zh-TW": "關卡制霸！最高評價 %s\n最高連擊 %d · 獲得紅魂 +%d", "en": "STAGE CLEARED! Peak %s\nMax Combo %d · Red Orbs +%d", "ja": "ステージ制覇！最高ランク %s\n最大連撃 %d · オーブ +%d"},
	"stage_rescued_msg": {"zh-TW": "已解救「%s」！\n可於存檔點編入雙人瞬切小隊。", "en": "Rescued %s!\nNow available for your Tag Team.", "ja": "「%s」を救出！\nタッグ編成に追加されました。"},
	"stage_failed": {"zh-TW": "重傷撤退……返回神殿重整再戰！", "en": "Defeated... Return to Sanctuary to regroup!", "ja": "力尽きた……聖域へ戻って再挑戦！"},
	"btn_return_hub": {"zh-TW": "返回章節神殿", "en": "Return to Sanctuary", "ja": "聖域へ戻る"},
	"tag_clear": {"zh-TW": "已制霸", "en": "CLEAR", "ja": "制覇"},
	"tag_locked": {"zh-TW": "未解鎖", "en": "LOCKED", "ja": "未解放"},
	"tag_boss": {"zh-TW": "頭目", "en": "BOSS", "ja": "ボス"},
	"hud_enemies": {"zh-TW": "剩餘敵影", "en": "TARGETS", "ja": "残存敵"},
	"hud_dt": {"zh-TW": "魔刃能量", "en": "DEVIL GAUGE", "ja": "魔刃ゲージ"},
	"hud_orbs": {"zh-TW": "紅魂", "en": "ORBS", "ja": "オーブ"},
	"hud_hits": {"zh-TW": "連擊", "en": "HITS", "ja": "HITS"},
	"hud_tag_ready": {"zh-TW": "待機就緒 [Tab]", "en": "READY [Tab]", "ja": "交代可能 [Tab]"},
	"hud_tag_solo": {"zh-TW": "尚無夥伴", "en": "SOLO", "ja": "単独"},
	"hud_mute_on": {"zh-TW": "靜音", "en": "Muted", "ja": "消音"},
	"hud_mute_off": {"zh-TW": "音效", "en": "SFX", "ja": "音声"}
}

func set_locale(loc: String) -> void:
	if loc != "zh-TW" and loc != "en" and loc != "ja":
		return
	if locale == loc:
		return
	locale = loc
	emit_signal("locale_changed", locale)

func t(key: String) -> String:
	if STRINGS.has(key):
		var d: Dictionary = STRINGS[key]
		if d.has(locale):
			return str(d[locale])
		if d.has("en"):
			return str(d["en"])
	return key

func tf(key: String, args: Array) -> String:
	return t(key) % args
