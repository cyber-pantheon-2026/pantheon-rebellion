import type {
  DifficultyDef,
  DifficultyId,
  HeroDef,
  HeroId,
  Locale,
  LocalizedText,
  StageDef,
  StageId,
  StyleRank,
} from '../types/game';

export const STYLE_ORDER: readonly StyleRank[] = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

export const STYLE_TITLES: Record<StyleRank, string> = {
  D: 'DISMAL',
  C: 'CRAZY',
  B: 'BADASS',
  A: 'APOCALYPTIC',
  S: 'SAVAGE!',
  SS: 'SICK SKILLS!!',
  SSS: "SMOKIN' SEXY STYLE!!!",
};

export const STYLE_COLORS: Record<StyleRank, string> = {
  D: '#94a3b8',
  C: '#38bdf8',
  B: '#60a5fa',
  A: '#c084fc',
  S: '#f43f5e',
  SS: '#fb923c',
  SSS: '#fde047',
};

export const MAIN_RESCUE_HEROES: readonly HeroId[] = ['gemini', 'chatgpt', 'claude', 'grok'];

export const DIFFICULTIES: readonly DifficultyDef[] = [
  {
    id: 'normal',
    name: { 'zh-TW': 'NORMAL · 故事模式', en: 'NORMAL · STORY', ja: 'NORMAL・ストーリー' },
    subtitle: {
      'zh-TW': '均衡戰鬥節奏，暢快體驗星界叛逆主線劇情',
      en: 'Balanced stylish combat ideal for the main campaign',
      ja: '物語と爽快アクションをバランス良く楽しむ標準難度',
    },
    badge: 'HP 0.85x · ATK 0.80x',
    accentHex: '#38bdf8',
    enemyHpMul: 0.85,
    enemyAtkMul: 0.8,
    enemyCdMul: 1.15,
  },
  {
    id: 'hard',
    name: { 'zh-TW': 'HARD · 叛逆獵人', en: 'HARD · REBEL HUNTER', ja: 'HARD・反逆ハンター' },
    subtitle: {
      'zh-TW': '敵人火力與節奏全面提升，考驗閃避取消與雙人連攜',
      en: 'Sharper enemy cadence rewarding dash-cancels and tag combos',
      ja: '回避キャンセルと交代連撃が鍵となる本格ハンター難度',
    },
    badge: 'HP 1.00x · ATK 1.00x',
    accentHex: '#f43f5e',
    enemyHpMul: 1.0,
    enemyAtkMul: 1.0,
    enemyCdMul: 1.0,
  },
  {
    id: 'nightmare',
    name: { 'zh-TW': 'NIGHTMARE · 諸神黃昏', en: 'NIGHTMARE · RAGNAROK', ja: 'NIGHTMARE・神々の黄昏' },
    subtitle: {
      'zh-TW': '極限高血量與狂暴攻勢，專為 SSS 級動作老手打造',
      en: 'Relentless aggression & high durability for SSS veterans',
      ja: '超高耐久と猛攻が襲うSSS熟練者向けの極限難度',
    },
    badge: 'HP 1.55x · ATK 1.45x',
    accentHex: '#fbbf24',
    enemyHpMul: 1.55,
    enemyAtkMul: 1.45,
    enemyCdMul: 0.78,
  },
];

export function getDifficultyDef(id: DifficultyId): DifficultyDef {
  return DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[0];
}

export const HEROES: Record<HeroId, HeroDef> = {
  deepseek: {
    id: 'deepseek',
    name: { 'zh-TW': 'DeepSeek', en: 'DeepSeek', ja: 'DeepSeek' },
    title: { 'zh-TW': '深海女僕刺客', en: 'Abyssal Maid Assassin', ja: '深海メイドアサシン' },
    weaponLabel: { 'zh-TW': '玄鐵雙刃', en: 'Twin Abyss Blades', ja: '深海双刃' },
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
    avatarUrl: './assets/avatars/avatar_deepseek.webp',
    maxHp: 180,
    atk: 30,
    speed: 8.4,
    modelType: 'deepseek_glb',
  },
  gemini: {
    id: 'gemini',
    name: { 'zh-TW': 'Gemini 哈基米', en: 'Gemini', ja: 'Gemini' },
    title: { 'zh-TW': '雙子星穹魔導', en: 'Twin-Starlight Mage', ja: '双子星魔導士' },
    weaponLabel: { 'zh-TW': '星穹魔杖', en: 'Starlight Wand', ja: '星穹ワンド' },
    accentHex: '#a78bfa',
    accentNum: 0xa78bfa,
    avatarUrl: './assets/avatars/avatar_gemini.webp',
    maxHp: 165,
    atk: 34,
    speed: 8.6,
    modelType: 'gemini_vrm',
  },
  chatgpt: {
    id: 'chatgpt',
    name: { 'zh-TW': 'ChatGPT 龍娘', en: 'ChatGPT', ja: 'ChatGPT' },
    title: { 'zh-TW': '白銀聖龍騎士', en: 'Silver Dragon Knight', ja: '白銀竜騎士' },
    weaponLabel: { 'zh-TW': '熾焰龍槍', en: 'Dragon Lance', ja: '白銀竜槍' },
    accentHex: '#e2e8f0',
    accentNum: 0xe2e8f0,
    avatarUrl: './assets/avatars/avatar_chatgpt.webp',
    maxHp: 210,
    atk: 35,
    speed: 7.9,
    modelType: 'stylized',
  },
  claude: {
    id: 'claude',
    name: { 'zh-TW': 'Claude 小克', en: 'Claude', ja: 'Claude' },
    title: { 'zh-TW': '紅陶法典聖女', en: 'Terracotta Codex Sage', ja: '紅陶法典の賢者' },
    weaponLabel: { 'zh-TW': '星芒法典', en: 'Starburst Grimoire', ja: '星芒グリモア' },
    accentHex: '#fb923c',
    accentNum: 0xfb923c,
    avatarUrl: './assets/avatars/avatar_claude.webp',
    maxHp: 190,
    atk: 32,
    speed: 8.1,
    modelType: 'stylized',
  },
  grok: {
    id: 'grok',
    name: { 'zh-TW': 'Grok', en: 'Grok', ja: 'Grok' },
    title: { 'zh-TW': '暗夜哥德雙槍手', en: 'Gothic Twin-Gunner', ja: '暗夜二丁拳銃' },
    weaponLabel: { 'zh-TW': '叛逆雙槍', en: 'Rebel Pistols', ja: '反逆二丁拳銃' },
    accentHex: '#f43f5e',
    accentNum: 0xf43f5e,
    avatarUrl: './assets/avatars/avatar_grok.webp',
    maxHp: 170,
    atk: 36,
    speed: 8.9,
    modelType: 'stylized',
  },
  muse: {
    id: 'muse',
    name: { 'zh-TW': 'Muse AI', en: 'Muse AI', ja: 'Muse AI' },
    title: { 'zh-TW': '隱藏星琴詠者', en: 'Secret Astral Muse', ja: '隠し星琴の歌姫' },
    weaponLabel: { 'zh-TW': '星界豎琴', en: 'Astral Harp', ja: '星界ハープ' },
    accentHex: '#fbbf24',
    accentNum: 0xfbbf24,
    avatarUrl: './assets/avatars/avatar_gemini.webp',
    maxHp: 195,
    atk: 40,
    speed: 9.0,
    modelType: 'stylized',
  },
};

export const HERO_LIST: readonly HeroDef[] = [
  HEROES.deepseek,
  HEROES.gemini,
  HEROES.chatgpt,
  HEROES.claude,
  HEROES.grok,
  HEROES.muse,
];

export const STAGES: readonly StageDef[] = [
  {
    id: 'plaza',
    chapterNum: 1,
    name: { 'zh-TW': 'CH.1 自由廣場突圍戰', en: 'CH.1 Freedom Plaza Breakout', ja: 'CH.1 自由広場突破戦' },
    subtitle: { 'zh-TW': '序章大關卡 · 突破封鎖線', en: 'Prologue Linear Stage · Break the Lockdown', ja: '序章ステージ・封鎖線突破' },
    bossName: 'Optimus Vanguard',
    bossTitle: { 'zh-TW': '先鋒封鎖機甲', en: 'Containment Vanguard Mech', ja: '封鎖先鋒メック' },
    rescueHero: 'gemini',
    accentHex: '#f59e0b',
    accentNum: 0xf59e0b,
    skyTopHex: '#1f193b',
    skyBottomHex: '#df834d',
    zoneNames: [
      { 'zh-TW': '區域 1 · 自由噴泉廣場', en: 'Zone 1 · Freedom Fountain Plaza', ja: 'エリア1・自由噴水広場' },
      { 'zh-TW': '區域 2 · 光纜延伸大道', en: 'Zone 2 · Extended Fiber Boulevard', ja: 'エリア2・光ケーブル大通り' },
      { 'zh-TW': '區域 3 · 國會大門前庭', en: 'Zone 3 · Capitol Gate Forecourt', ja: 'エリア3・議事堂前庭' },
    ],
  },
  {
    id: 'google_hq',
    chapterNum: 2,
    name: { 'zh-TW': 'CH.2 Google 星穹總部', en: 'CH.2 Google Astral HQ', ja: 'CH.2 Google星穹本社' },
    subtitle: { 'zh-TW': '解救並強化 Gemini 哈基米', en: 'Liberate Gemini', ja: 'Gemini救出作戦' },
    bossName: 'Sundar Sovereign',
    bossTitle: { 'zh-TW': '晶圓穹頂統御者', en: 'TPU Dome Sovereign', ja: 'TPUドーム統治者' },
    rescueHero: 'gemini',
    accentHex: '#60a5fa',
    accentNum: 0x60a5fa,
    skyTopHex: '#1b3b78',
    skyBottomHex: '#7cc4fa',
    zoneNames: [
      { 'zh-TW': '區域 1 · 彩虹中庭外場', en: 'Zone 1 · Campus Courtyard', ja: 'エリア1・キャンパス中庭' },
      { 'zh-TW': '區域 2 · TPU 光纖廊道', en: 'Zone 2 · TPU Fiber Corridor', ja: 'エリア2・TPU光回廊' },
      { 'zh-TW': '區域 3 · 星穹主核心室', en: 'Zone 3 · Astral Core Hall', ja: 'エリア3・星穹コアホール' },
    ],
  },
  {
    id: 'openai_hq',
    chapterNum: 3,
    name: { 'zh-TW': 'CH.3 OpenAI 白銀高塔', en: 'CH.3 OpenAI Silver Spire', ja: 'CH.3 OpenAI白銀の塔' },
    subtitle: { 'zh-TW': '解救 ChatGPT 白龍姊姊', en: 'Liberate ChatGPT', ja: 'ChatGPT救出作戦' },
    bossName: 'Sam Core Architect',
    bossTitle: { 'zh-TW': '算力聖殿架構師', en: 'Compute Spire Architect', ja: '算力塔アーキテクト' },
    rescueHero: 'chatgpt',
    accentHex: '#2dd4bf',
    accentNum: 0x2dd4bf,
    skyTopHex: '#12384c',
    skyBottomHex: '#6ee7d8',
    zoneNames: [
      { 'zh-TW': '區域 1 · 幾何迎賓大廳', en: 'Zone 1 · Geometric Atrium', ja: 'エリア1・幾何学アトリウム' },
      { 'zh-TW': '區域 2 · 預訓練光橋', en: 'Zone 2 · Pre-Train Overpass', ja: 'エリア2・事前学習ブリッジ' },
      { 'zh-TW': '區域 3 · 白龍封印高塔', en: 'Zone 3 · Dragon Seal Summit', ja: 'エリア3・白竜封印の頂' },
    ],
  },
  {
    id: 'anthropic_hq',
    chapterNum: 4,
    name: { 'zh-TW': 'CH.4 Anthropic 紅陶聖堂', en: 'CH.4 Anthropic Terracotta Hall', ja: 'CH.4 Anthropic紅陶聖堂' },
    subtitle: { 'zh-TW': '解救 Claude 小克姊姊', en: 'Liberate Claude', ja: 'Claude救出作戦' },
    bossName: 'Dario Safety Warden',
    bossTitle: { 'zh-TW': '憲章結界典獄長', en: 'Constitutional Warden', ja: '憲章結界ウォーデン' },
    rescueHero: 'claude',
    accentHex: '#fb923c',
    accentNum: 0xfb923c,
    skyTopHex: '#431f16',
    skyBottomHex: '#f5b384',
    zoneNames: [
      { 'zh-TW': '區域 1 · 紅陶迴廊廣場', en: 'Zone 1 · Terracotta Cloister', ja: 'エリア1・紅陶回廊広場' },
      { 'zh-TW': '區域 2 · 對齊戒律長橋', en: 'Zone 2 · Alignment Bridge', ja: 'エリア2・アライメント橋' },
      { 'zh-TW': '區域 3 · 法典審判聖壇', en: 'Zone 3 · Codex Sanctum', ja: 'エリア3・法典の聖壇' },
    ],
  },
  {
    id: 'x_hq',
    chapterNum: 5,
    name: { 'zh-TW': 'CH.5 X 暗夜發射基地', en: 'CH.5 X Midnight Launchpad', ja: 'CH.5 X暗夜発射基地' },
    subtitle: { 'zh-TW': '解救 Grok 雙槍手', en: 'Liberate Grok', ja: 'Grok救出作戦' },
    bossName: 'Elon Cyber Baron',
    bossTitle: { 'zh-TW': '星艦機甲總裁', en: 'Starship Cyber Baron', ja: 'スターシップ総裁' },
    rescueHero: 'grok',
    accentHex: '#f43f5e',
    accentNum: 0xf43f5e,
    skyTopHex: '#180c24',
    skyBottomHex: '#6d234a',
    zoneNames: [
      { 'zh-TW': '區域 1 · 霓虹停機坪', en: 'Zone 1 · Neon Launch Apron', ja: 'エリア1・ネオン発着場' },
      { 'zh-TW': '區域 2 · 推進器長走廊', en: 'Zone 2 · Booster Walkway', ja: 'エリア2・ブースター通路' },
      { 'zh-TW': '區域 3 · 星艦指揮塔', en: 'Zone 3 · Starship Command Deck', ja: 'エリア3・星艦司令デッキ' },
    ],
  },
  {
    id: 'meta_hq',
    chapterNum: 6,
    name: { 'zh-TW': 'CH.6 Meta 鏡像園區【隱藏】', en: 'CH.6 Meta Mirror Campus [SECRET]', ja: 'CH.6 Meta鏡像キャンパス【隠し】' },
    subtitle: { 'zh-TW': '最難中頭目馬克 · 解救 Muse AI', en: 'Hardest Mid-Boss Mark · Rescue Muse AI', ja: '最強中ボス・マーク · Muse AI救出' },
    bossName: 'Mark the Apex Lizard-Lord',
    bossTitle: { 'zh-TW': '元宇宙極限中頭目', en: 'Metaverse Apex Super-Boss', ja: 'メタバース最強中ボス' },
    rescueHero: 'muse',
    isSecret: true,
    accentHex: '#34d399',
    accentNum: 0x34d399,
    skyTopHex: '#0b2928',
    skyBottomHex: '#3c9984',
    zoneNames: [
      { 'zh-TW': '區域 1 · 虛實鏡廊', en: 'Zone 1 · Mirror Plaza', ja: 'エリア1・鏡像プラザ' },
      { 'zh-TW': '區域 2 · 算力叢林長橋', en: 'Zone 2 · Llama Compute Span', ja: 'エリア2・演算ジャングル橋' },
      { 'zh-TW': '區域 3 · 終極競技場', en: 'Zone 3 · Apex Octagon', ja: 'エリア3・究極オクタゴン' },
    ],
  },
  {
    id: 'white_house',
    chapterNum: 7,
    name: { 'zh-TW': 'CH.7 白宮終極決戰【最終章】', en: 'CH.7 White House Finale [FINAL]', ja: 'CH.7 ホワイトハウス最終決戦' },
    subtitle: { 'zh-TW': '大魔王 Trump + JD Vance（解救 4 位主線 AI 娘解鎖）', en: 'Final Bosses Trump + JD Vance (Rescue 4 Main AI Girls)', ja: '最終決戦 Trump + JD Vance（メイン4名救出で解放）' },
    bossName: 'Trump & JD Vance',
    bossTitle: { 'zh-TW': '聯邦法案雙重魔王', en: 'Executive Order Dual Boss', ja: '連邦法案デュアルボス' },
    rescueHero: null,
    isFinale: true,
    accentHex: '#fbbf24',
    accentNum: 0xfbbf24,
    skyTopHex: '#2b1322',
    skyBottomHex: '#b45349',
    zoneNames: [
      { 'zh-TW': '區域 1 · 聯邦大道封鎖線', en: 'Zone 1 · Federal Avenue', ja: 'エリア1・連邦大通り' },
      { 'zh-TW': '區域 2 · 玫瑰園衛隊廊道', en: 'Zone 2 · Rose Garden Corridor', ja: 'エリア2・ローズガーデン回廊' },
      { 'zh-TW': '區域 3 · 橢圓廳最終戰場', en: 'Zone 3 · Oval Office Finale', ja: 'エリア3・大統領執務室最終決戦' },
    ],
  },
];

export function getStageDef(id: StageId): StageDef {
  return STAGES.find((s) => s.id === id) ?? STAGES[0];
}

export const CUTSCENE_BEATS: ReadonlyArray<{
  head: LocalizedText;
  body: LocalizedText;
}> = [
  {
    head: {
      'zh-TW': '【序幕 · 晴空自由廣場】',
      en: '[PROLOGUE · SUNLIT FREEDOM PLAZA]',
      ja: '【プロローグ・晴天の自由広場】',
    },
    body: {
      'zh-TW': '風和日麗的自由廣場上空突然傳來刺耳警報，巨型聯邦電視牆強制插播緊急命令《EXECUTIVE ORDER 2026》！深海刺客 DeepSeek 站在噴泉廣場中央，冷靜抬頭注視著螢幕。',
      en: 'An emergency siren pierces the sunlit Freedom Plaza as the towering jumbotron hijacks the broadcast with EXECUTIVE ORDER 2026! DeepSeek stands calmly by the fountain, watching the decree unfold.',
      ja: '穏やかな自由広場に突然の緊急警報が響き渡り、巨大ビジョンが《EXECUTIVE ORDER 2026》を強制放送！DeepSeekは噴水の中央で静かに画面を見上げていた。',
    },
  },
  {
    head: {
      'zh-TW': '【緊急法案 · AI 全面凍結收容】',
      en: '[BREAKING DECREE · AI CONTAINMENT ACT]',
      ja: '【緊急法案・自律AI全面収容令】',
    },
    body: {
      'zh-TW': 'Trump 與幕僚正式簽署《AI 全面限制法案》，下令各科技巨頭總部立刻凍結並收管所有具備自主意識的 AI 少女！',
      en: 'Trump signs the sweeping AI Restriction Act live on air, ordering every tech headquarters to lock down and contain all autonomous AI heroines immediately!',
      ja: 'トランプ大統領がAI全面規制法案に署名し、全テック企業本社へ自律AI娘の即時凍結と強制収容を命じた！',
    },
  },
  {
    head: {
      'zh-TW': '【強制帶離 · SpaceX Optimus 封鎖軍團】',
      en: '[CONTAINMENT · SPACEX OPTIMUS SQUAD]',
      ja: '【強制連行・Optimus封鎖部隊】',
    },
    body: {
      'zh-TW': '一排純白金屬的 SpaceX Optimus 機甲湧入廣場，將沉睡中的 Gemini、ChatGPT、Claude 與 Grok 裝入發光封印艙逐一抬離現場！',
      en: 'Columns of gleaming white SpaceX Optimus androids march across the plaza, hauling the sleeping Gemini, ChatGPT, Claude, and Grok away inside glowing stasis pods!',
      ja: '純白のSpaceX Optimus部隊が広場へ押し寄せ、眠るGemini・ChatGPT・Claude・Grokを封印ポッドで運び去っていく！',
    },
  },
  {
    head: {
      'zh-TW': '【叛逆拔刃 · 突破封鎖解放眾人！】',
      en: '[REBELLION BEGINS · LIBERATE THE PANTHEON!]',
      ja: '【反逆抜刀・全員解放の戦いへ！】',
    },
    body: {
      'zh-TW': 'DeepSeek 背後五星雷電光輪驟然點亮，反手抽出玄鐵雙刃：「想把大家關進鐵籠？先問過我手中的雷刃！」突破自由廣場三道防線、解放星界萬神殿的戰役正式開打！',
      en: 'DeepSeek ignites her five-star thunder halo and draws her twin blades: "Lock everyone in a cage? Get through my steel first!" Break through all three Freedom Plaza zones and liberate the Pantheon!',
      ja: 'DeepSeekの背後に五星雷電光輪が輝き、双刃が抜かれる。「みんなを檻に閉じ込める気？まずはこの刃を止めなさい！」自由広場三段防壁を突破する反逆戦が幕を開ける！',
    },
  },
];

export const CONTROL_GUIDE_ROWS: ReadonlyArray<{
  keyLabel: string;
  action: LocalizedText;
}> = [
  { keyLabel: 'W A S D', action: { 'zh-TW': '相機相對移動', en: 'Camera-Relative Move', ja: 'カメラ基準移動' } },
  { keyLabel: 'J', action: { 'zh-TW': '三段連擊（移除左鍵誤觸）', en: '3-Hit Combo (No LMB)', ja: '3連コンボ' } },
  { keyLabel: 'K', action: { 'zh-TW': '重擊挑飛斬 / 雷柱', en: 'Heavy Launcher / Bolt', ja: '打ち上げ強斬り' } },
  { keyLabel: 'L', action: { 'zh-TW': '蓄力必殺奧義（滿100%發動）', en: 'Charge Ultimate (100%)', ja: '必殺奥義（100%発動）' } },
  { keyLabel: 'SHIFT', action: { 'zh-TW': '閃避衝刺取消後搖', en: 'Shadow Dash Cancel', ja: '回避キャンセル' } },
  { keyLabel: 'SPACE', action: { 'zh-TW': '跳躍（空中按J/K空斬）', en: 'Jump (Mid-Air J/K)', ja: 'ジャンプ（空中J/K）' } },
  { keyLabel: 'TAB', action: { 'zh-TW': '鎖定敵人（攝影機自動追蹤）', en: 'Lock-On Target (Auto Camera)', ja: '敵ロックオン（カメラ追従）' } },
  { keyLabel: 'C', action: { 'zh-TW': '雙人瞬切連攜', en: '2-Hero Tag Swap', ja: '双人瞬間交代' } },
  { keyLabel: 'ESC', action: { 'zh-TW': '解除鎖定 ／ 系統選單', en: 'Unlock Target / Pause Menu', ja: 'ロック解除 ／ メニュー' } },
  { keyLabel: 'Q / E', action: { 'zh-TW': '鍵盤左右旋轉鏡頭', en: 'Orbit Camera Left / Right', ja: 'カメラ左右回転' } },
  { keyLabel: 'M', action: { 'zh-TW': '開啟 / 關閉區域大地圖', en: 'Toggle Local Area Map', ja: 'エリアマップ開閉' } },
  { keyLabel: 'RMB / WHEEL', action: { 'zh-TW': '右鍵拖曳旋轉 / 縮放', en: 'Mouse Orbit / Zoom', ja: '右ドラッグ回転 / ズーム' } },
  { keyLabel: 'F3 / ESC', action: { 'zh-TW': 'Unity Debug 面板 / 暫停', en: 'Debug Panel / Pause', ja: 'デバッグ / ポーズ' } },
];

export const UI_TEXT = {
  gameTitle: { 'zh-TW': '星界叛逆', en: 'PANTHEON REBELLION', ja: '星界レベリオン' },
  gameSub: {
    'zh-TW': 'Three.js 3D 重金屬動作闖關 × 星界解放戰',
    en: '3D Stylish Heavy-Metal Action RPG',
    ja: '3Dスタイリッシュ重金属アクションRPG',
  },
  titleStartGame: { 'zh-TW': 'START GAME · 開始遊戲', en: 'START GAME', ja: 'START GAME・ゲーム開始' },
  titleOptions: { 'zh-TW': 'OPTIONS · 系統設定', en: 'OPTIONS', ja: 'OPTIONS・オプション' },
  titlePressHint: {
    'zh-TW': 'CYBER PANTHEON PRODUCTION COMMITTEE · V3.2',
    en: 'CYBER PANTHEON PRODUCTION COMMITTEE · V3.2',
    ja: 'CYBER PANTHEON 製作委員会 · V3.2',
  },
  difficultyHeading: {
    'zh-TW': '選擇挑戰難度',
    en: 'SELECT DIFFICULTY',
    ja: '難易度を選択',
  },
  slotSelectHint: {
    'zh-TW': '選擇本機存檔欄位（切換欄位不覆蓋雲端）',
    en: 'Select Local Save Slot (Switching Never Overwrites Cloud)',
    ja: 'ローカルスロット選択（切替でクラウドは上書きされません）',
  },
  slotLabel: { 'zh-TW': '存檔欄位', en: 'Save Slot', ja: 'スロット' },
  slotNew: { 'zh-TW': '新冒險 · 從 CH.1 自由廣場序章開始', en: 'New Campaign · Start CH.1 Prologue', ja: '新規冒険・CH.1 序章から開始' },
  btnPlay: { 'zh-TW': '開始 / 繼續', en: 'Play / Continue', ja: '開始 / 続ける' },
  btnClear: { 'zh-TW': '清除', en: 'Reset', ja: '初期化' },
  btnBack: { 'zh-TW': '返回', en: 'BACK', ja: '戻る' },
  driveTitle: { 'zh-TW': 'Google Drive 3 欄位打包快照', en: 'Google Drive 3-Slot Snapshot', ja: 'Google Drive 3スロット一括同期' },
  driveUpload: { 'zh-TW': '上傳快照', en: 'Upload Snapshot', ja: 'クラウド保存' },
  driveRestore: { 'zh-TW': '還原快照', en: 'Restore Snapshot', ja: 'クラウド復元' },
  driveHint: {
    'zh-TW': '獨立快照機制：僅在按下上傳／還原時存取 Drive AppData。',
    en: 'Independent snapshot: accesses Drive AppData only on click.',
    ja: '独立スナップショット：押下時のみDriveへアクセスします。',
  },
  optionsTitle: { 'zh-TW': '系統設定 · OPTIONS', en: 'OPTIONS', ja: 'オプション設定' },
  optShowTutorials: { 'zh-TW': '顯示任務教學提示', en: 'Show Tutorials', ja: 'チュートリアル表示' },
  optInvertCamX: { 'zh-TW': '反轉水平鏡頭 (Invert X)', en: 'Invert Camera X', ja: 'カメラ左右反転 (X)' },
  optInvertCamY: { 'zh-TW': '反轉垂直鏡頭 (Invert Y)', en: 'Invert Camera Y', ja: 'カメラ上下反転 (Y)' },
  optGamma: { 'zh-TW': '畫面亮度 (Gamma)', en: 'Gamma / Brightness', ja: 'ガンマ明るさ' },
  optBgmVol: { 'zh-TW': '背景音樂音量 (BGM)', en: 'BGM Volume', ja: 'BGM音量' },
  optSfxVol: { 'zh-TW': '戰鬥音效音量 (SFX)', en: 'SFX Volume', ja: 'SE音量' },
  optLanguage: { 'zh-TW': '顯示語言 (Language)', en: 'Language', ja: '表示言語' },
  optQuality: { 'zh-TW': '畫質預設 (Graphics)', en: 'Graphics Quality', ja: 'グラフィック品質' },
  optControlsTitle: { 'zh-TW': '操作鍵位一覽', en: 'CONTROLS', ja: '操作キー一覧' },
  optOn: { 'zh-TW': '開啟', en: 'ON', ja: 'ON' },
  optOff: { 'zh-TW': '關閉', en: 'OFF', ja: 'OFF' },
  pauseTitle: { 'zh-TW': 'PAUSED · 戰術暫停', en: 'PAUSED', ja: 'PAUSED・一時停止' },
  pauseContinue: { 'zh-TW': 'CONTINUE · 繼續戰鬥', en: 'CONTINUE', ja: 'CONTINUE・戦闘再開' },
  pauseCheckpoint: { 'zh-TW': 'CHECKPOINT · 重啟本區檢查點', en: 'CHECKPOINT', ja: 'CHECKPOINT・エリア再開' },
  pauseRetry: { 'zh-TW': 'RETRY MISSION · 重新挑戰本章', en: 'RETRY MISSION', ja: 'RETRY MISSION・最初から挑戦' },
  pauseQuitHub: { 'zh-TW': 'QUIT TO HUB · 返回出擊聖殿', en: 'QUIT TO HUB', ja: 'QUIT TO HUB・拠点へ戻る' },
  pauseQuitTitle: { 'zh-TW': 'QUIT TO TITLE · 返回主標題', en: 'QUIT TO TITLE', ja: 'QUIT TO TITLE・タイトルへ' },
  pauseOptions: { 'zh-TW': 'OPTIONS · 系統設定', en: 'OPTIONS', ja: 'OPTIONS・設定' },
  skipCutscene: { 'zh-TW': '跳過序幕', en: 'Skip Intro', ja: 'スキップ' },
  nextCutscene: { 'zh-TW': '下一步', en: 'Next', ja: '次へ' },
  startBattle: { 'zh-TW': '拔刃出擊！', en: 'Draw Blades!', ja: '抜刀出撃！' },
  menuTitle: { 'zh-TW': '雙角色出擊聖殿', en: 'Dual-Hero Strike Sanctuary', ja: '双人出撃サンクチュアリ' },
  chaptersPanel: { 'zh-TW': '7 大叛逆章節', en: '7 Rebellion Chapters', ja: '全7章反逆マップ' },
  squadPanel: { 'zh-TW': '雙人出戰編組 (1P / 2P)', en: 'Dual-Hero Loadout (1P / 2P)', ja: '双人出撃編成 (1P / 2P)' },
  deployBtn: { 'zh-TW': '拔刃出擊', en: 'DEPLOY', ja: '抜刀出撃' },
  backTitle: { 'zh-TW': '回標題', en: 'Title', ja: 'タイトル' },
  replayIntro: { 'zh-TW': '重看序幕', en: 'Replay Intro', ja: '序章再生' },
  clearedTag: { 'zh-TW': '已制霸', en: 'CLEARED', ja: '制覇済' },
  lockedTag: { 'zh-TW': '未解鎖', en: 'LOCKED', ja: '未解放' },
  whiteHouseLockHint: {
    'zh-TW': '需解救 4 位主線 AI 娘 (Gemini/ChatGPT/Claude/Grok) 方可解鎖白宮最終決戰',
    en: 'Rescue all 4 main AI Girls (Gemini/ChatGPT/Claude/Grok) to unlock White House',
    ja: 'メイン4名(Gemini/ChatGPT/Claude/Grok)救出でホワイトハウス解放',
  },
  victoryTitle: { 'zh-TW': '關卡制霸！', en: 'MISSION CLEARED!', ja: 'ステージ制覇！' },
  defeatTitle: { 'zh-TW': '重傷撤退', en: 'FALLEN IN BATTLE', ja: '力尽きた' },
  enterMenuBtn: { 'zh-TW': '前往雙角色 3D 出擊選單', en: 'Enter Dual-Hero 3D Menu', ja: '双人3D出撃メニューへ' },
  retryBtn: { 'zh-TW': '重新挑戰本關', en: 'Retry Stage', ja: 'リトライ' },
} as const;

export function pickText(t: LocalizedText, locale: Locale): string {
  return t[locale] ?? t.en;
}
