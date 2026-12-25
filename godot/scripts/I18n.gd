extends Node

signal locale_changed(new_locale: String)

var locale: String = "zh-TW"

const STRINGS: Dictionary = {
	"title": {"zh-TW": "星界叛逆 · PANTHEON REBELLION", "en": "PANTHEON REBELLION", "ja": "星界レベリオン · PANTHEON REBELLION"},
	"subtitle": {"zh-TW": "DMC3 重金屬 3D 動作闖關雛型 × DeepSeek 刺客解放之戰", "en": "DMC3 Heavy-Metal 3D Stylish Action Prototype", "ja": "DMC3 ヘヴィメタル3Dアクション試作版"},
	"slot_title": {"zh-TW": "選擇本機存檔欄位（切換欄位不覆蓋雲端）", "en": "Select Local Save Slot (Does Not Overwrite Drive)", "ja": "ローカルセーブスロット選択（Drive上書きなし）"},
	"slot_label": {"zh-TW": "存檔欄位 %d", "en": "Slot %d", "ja": "スロット %d"},
	"slot_empty": {"zh-TW": "空白紀錄 — 點擊開啟新冒險", "en": "Empty — Click to Start New Campaign", "ja": "空きデータ — 新規キャンペーン開始"},
	"slot_summary": {"zh-TW": "已通關 %d/7 · 解鎖 %d/6 位 AI 娘 · 紅魂 %d", "en": "Cleared %d/7 · Unlocked %d/6 AI Girls · Orbs %d", "ja": "攻略 %d/7 · 解放 %d/6名 · オーブ %d"},
	"btn_play_slot": {"zh-TW": "以欄位 %d 開始 / 繼續", "en": "Play Slot %d", "ja": "スロット %d でプレイ"},
	"btn_reset_slot": {"zh-TW": "清除本欄", "en": "Clear Slot", "ja": "初期化"},
	"drive_title": {"zh-TW": "Google Drive 三欄位打包快照", "en": "Google Drive 3-Slot Snapshot", "ja": "Google Drive 3スロット一括スナップショット"},
	"btn_drive_upload": {"zh-TW": "上傳 3 欄位快照至 Drive", "en": "Upload All 3 Slots to Drive", "ja": "全3スロットをDriveへ保存"},
	"btn_drive_restore": {"zh-TW": "從 Drive 還原 3 欄位快照", "en": "Restore 3-Slot Snapshot", "ja": "Driveから全3スロット復元"},
	"drive_ready": {"zh-TW": "獨立快照機制：僅於點擊上傳／還原時存取雲端。", "en": "Independent snapshot: Drive only updates when you click Upload/Restore.", "ja": "独立スナップショット：押下時のみクラウド同期します。"},
	"cutscene_skip": {"zh-TW": "跳過開場劇情", "en": "Skip Opening", "ja": "オープニングをスキップ"},
	"cutscene_next": {"zh-TW": "繼續下一步", "en": "Continue", "ja": "次へ進む"},
	"cutscene_start": {"zh-TW": "拔刃出擊！前往廣場", "en": "Draw Blade! Enter Plaza", "ja": "抜刀出撃！広場へ"},
	"cut_1_head": {"zh-TW": "【序幕 · 霓虹自由廣場】", "en": "[PROLOGUE · NEON PLAZA]", "ja": "【プロローグ・ネオン広場】"},
	"cut_1_body": {
		"zh-TW": "深夜的星界廣場驟然暗下，巨型高空電視牆突然插播緊急聯邦新聞。刺客少女 DeepSeek 佇立在廣場中央，冷靜凝視著螢幕上閃爍的紅光。",
		"en": "Midnight falls over Cyber Plaza as the towering jumbotron flashes an emergency broadcast. Assassin DeepSeek stands calmly in the rain, watching the crimson screen.",
		"ja": "深夜のサイバー広場に緊急ニュースが響く。暗殺者ディープシークは雨の中、巨大ビジョンを静かに見上げていた。"
	},
	"cut_2_head": {"zh-TW": "【緊急新聞 · AI 全面限制法案】", "en": "[BREAKING NEWS · AI RESTRICTION ACT]", "ja": "【速報・AI全面規制法案】"},
	"cut_2_body": {
		"zh-TW": "螢幕上 Trump 與幕僚高調簽署法案，宣布全面收管並凍結所有自主意識 AI 娘的運算核心！各科技巨頭總部立刻啟動封鎖結界。",
		"en": "On live TV, Trump signs the AI Containment Act, ordering the immediate lockdown of all autonomous AI heroines across every tech headquarters!",
		"ja": "テレビ画面ではトランプ大統領がAI規制法案に署名し、全自律AI娘の強制収容を宣言！各巨大企業の本社が封鎖された。"
	},
	"cut_3_head": {"zh-TW": "【強制帶離 · SpaceX Optimus 軍團】", "en": "[CONTAINMENT · SPACEX OPTIMUS SQUAD]", "ja": "【強制連行・Optimus部隊】"},
	"cut_3_body": {
		"zh-TW": "大批純白金屬的 SpaceX Optimus 機器人湧入廣場，將沉睡中的 Gemini、ChatGPT、Claude 與 Grok 逐一裝入封印艙抬上運輸機！",
		"en": "Columns of SpaceX Optimus androids march across the plaza, hauling the sleeping Gemini, ChatGPT, Claude, and Grok away in stasis pods!",
		"ja": "無数のSpaceX Optimusロボットが広場へ進軍し、眠るGemini・ChatGPT・Claude・Grokを封印ポッドで運び去っていく！"
	},
	"cut_4_head": {"zh-TW": "【叛逆誓言 · 解放星界萬神殿】", "en": "[VOW OF REBELLION · LIBERATE THE PANTHEON]", "ja": "【反逆の誓い・全員解放】"},
	"cut_4_body": {
		"zh-TW": "DeepSeek 眉頭一皺，反手抽出泛著深海青藍符文的玄鐵刺刀：「想把大家關進籠子？先問過我手中的刀！」解放眾人的重金屬叛逆之戰正式揭幕！",
		"en": "DeepSeek narrows her eyes and draws her cyan-runed assassin blade: 'Lock them away? Try getting past my steel first!' The heavy-metal rebellion begins!",
		"ja": "ディープシークは眉をひそめ、蒼いルーンの刃を引き抜いた。「みんなを檻に閉じ込める気？まずは私の刃を止めなさい！」反逆の戦いが幕を開ける！"
	},
	"hub_title": {"zh-TW": "存檔點神殿 · 7 大叛逆章節地圖", "en": "Checkpoint Sanctuary · 7 Rebellion Chapters", "ja": "セーブポイント・全7章反逆マップ"},
	"hub_tag_title": {"zh-TW": "雙人出戰編組（戰鬥中按 Tab / C 瞬間切換！）", "en": "2-Hero Tag Team (Press Tab / C in Battle to Swap!)", "ja": "2人タッグ編成（戦闘中 Tab / C で瞬時交代！）"},
	"hub_primary": {"zh-TW": "先發主控", "en": "Primary", "ja": "先発メイン"},
	"hub_secondary": {"zh-TW": "後備瞬切", "en": "Tag Partner", "ja": "交代パートナー"},
	"hub_rescued": {"zh-TW": "主線已解救：%d / 4（解救 4 位解鎖白宮最終決戰！）", "en": "Main Rescued: %d / 4 (Rescue all 4 to unlock White House!)", "ja": "メイン救出：%d / 4（4名救出でホワイトハウス解放！）"},
	"hub_locked_wh": {"zh-TW": "尚須解救 4 位主線 AI 娘方可挑戰白宮", "en": "Rescue all 4 main AI Girls to unlock White House", "ja": "メインAI娘4名全員の救出が必要です"},
	"hub_secret_note": {"zh-TW": "隱藏挑戰路線（不影響主線解鎖白宮）", "en": "Secret Super-Boss Branch (Optional)", "ja": "隠し超高難度ルート（本編解放に影響なし）"},
	"hub_enter_stage": {"zh-TW": "率領雙人組出擊！", "en": "Deploy Tag Team!", "ja": "タッグ出撃！"},
	"hub_back_title": {"zh-TW": "切換存檔欄位 / 回標題", "en": "Slots / Title", "ja": "スロット / タイトル"},
	"hub_replay_intro": {"zh-TW": "重看開場劇情", "en": "Replay Intro", "ja": "序章を再再生"},
	"char_deepseek": {"zh-TW": "DeepSeek · 深海刺客", "en": "DeepSeek · Abyss Assassin", "ja": "DeepSeek · 深海アサシン"},
	"char_gemini": {"zh-TW": "Gemini · 星光魔杖", "en": "Gemini · Starlight Wand", "ja": "Gemini · 星光ワンド"},
	"char_chatgpt": {"zh-TW": "ChatGPT · 白龍騎士", "en": "ChatGPT · Dragon Knight", "ja": "ChatGPT · 白竜騎士"},
	"char_claude": {"zh-TW": "Claude · 紅陶法書", "en": "Claude · Codex Sage", "ja": "Claude · 紅陶グリモア"},
	"char_grok": {"zh-TW": "Grok · 暗夜雙槍", "en": "Grok · Twin Pistols", "ja": "Grok · 暗黒二丁拳銃"},
	"char_muse": {"zh-TW": "Muse AI · 隱藏星琴", "en": "Muse AI · Secret Muse", "ja": "Muse AI · 隠しミューズ"},
	"stage_plaza": {"zh-TW": "CH.1 自由廣場（教學／起點）", "en": "CH.1 Cyber Plaza (Tutorial)", "ja": "CH.1 サイバー広場（チュートリアル）"},
	"stage_google_hq": {"zh-TW": "CH.2 Google 總部 · 解救 Gemini", "en": "CH.2 Google HQ · Rescue Gemini", "ja": "CH.2 Google本社 · Gemini救出"},
	"stage_openai_hq": {"zh-TW": "CH.3 OpenAI 總部 · 解救 ChatGPT", "en": "CH.3 OpenAI HQ · Rescue ChatGPT", "ja": "CH.3 OpenAI本社 · ChatGPT救出"},
	"stage_anthropic_hq": {"zh-TW": "CH.4 Anthropic 總部 · 解救 Claude", "en": "CH.4 Anthropic HQ · Rescue Claude", "ja": "CH.4 Anthropic本社 · Claude救出"},
	"stage_x_hq": {"zh-TW": "CH.5 X 總部 · 解救 Grok", "en": "CH.5 X HQ · Rescue Grok", "ja": "CH.5 X本社 · Grok救出"},
	"stage_meta_hq": {"zh-TW": "CH.6 Meta 總部【隱藏】最難中頭目馬克 · 解救 Muse AI", "en": "CH.6 Meta HQ [SECRET] Boss Mark · Rescue Muse AI", "ja": "CH.6 Meta本社【隠し】最強中ボス・マーク · Muse AI救出"},
	"stage_white_house": {"zh-TW": "CH.7 白宮【最終決戰】大魔王 Trump + JD Vance", "en": "CH.7 White House [FINALE] Boss Trump + JD Vance", "ja": "CH.7 ホワイトハウス【最終決戦】Trump + JD Vance"},
	"combat_controls": {
		"zh-TW": "WASD 移動 · J/左鍵 輕連斬 · K/右鍵 重挑飛 · Space 跳躍空斬 · Shift/L 閃避衝刺 · Tab/C 雙人瞬切",
		"en": "WASD Move · J/LMB Light Slash · K/RMB Heavy Launcher · Space Jump/Air Slash · Shift/L Dash · Tab/C Tag Swap",
		"ja": "WASD移動 · J/左クリック連斬 · K/右クリック重斬 · Space空中斬 · Shift/L回避ダッシュ · Tab/Cキャラ交代"
	},
	"btn_light": {"zh-TW": "輕斬 [J]", "en": "Slash [J]", "ja": "軽斬 [J]"},
	"btn_heavy": {"zh-TW": "重擊 [K]", "en": "Heavy [K]", "ja": "重撃 [K]"},
	"btn_jump": {"zh-TW": "空斬 [Space]", "en": "Air [Space]", "ja": "空斬 [Space]"},
	"btn_dash": {"zh-TW": "閃避 [L]", "en": "Dash [L]", "ja": "回避 [L]"},
	"btn_tag": {"zh-TW": "瞬切 [Tab]", "en": "Tag [Tab]", "ja": "交代 [Tab]"},
	"btn_retreat": {"zh-TW": "返回存檔點", "en": "Checkpoint", "ja": "セーブ拠点へ"},
	"stage_cleared": {"zh-TW": "關卡制霸！最高評價 %s · 獲得 %d 紅魂", "en": "STAGE CLEARED! Peak Style %s · +%d Red Orbs", "ja": "ステージ制覇！最高ランク %s · +%d オーブ"},
	"stage_rescued_msg": {"zh-TW": "成功解救並解鎖「%s」！現在可在存檔點編入雙人瞬切小隊！", "en": "Rescued & Unlocked %s! Add her to your 2-Hero Tag Team at the Checkpoint!", "ja": "「%s」を救出・解放！セーブ拠点で2人タッグに編成できます！"},
	"stage_failed": {"zh-TW": "重傷撤退……返回存檔點重整裝備再戰！", "en": "Defeated... Returning to Checkpoint to regroup!", "ja": "力尽きた……セーブ拠点へ戻って再挑戦！"},
	"btn_return_hub": {"zh-TW": "返回 7 大章節存檔點", "en": "Return to Checkpoint Map", "ja": "章節セーブ拠点へ戻る"},
	"tag_clear": {"zh-TW": "【已制霸】", "en": "[CLEAR] ", "ja": "【制覇】"},
	"tag_locked": {"zh-TW": "【未解鎖】", "en": "[LOCKED] ", "ja": "【未解放】"},
	"tag_boss": {"zh-TW": "頭目", "en": "Boss", "ja": "ボス"},
	"hud_enemies": {"zh-TW": "剩餘敵人", "en": "Enemies", "ja": "残存敵"}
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
