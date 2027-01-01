export type Locale = 'zh-TW' | 'en' | 'ja';

export type HeroId = 'deepseek' | 'gemini' | 'chatgpt' | 'claude' | 'grok' | 'muse';

export type DifficultyId = 'normal' | 'hard' | 'nightmare';

export type StageId =
  | 'plaza'
  | 'google_hq'
  | 'openai_hq'
  | 'anthropic_hq'
  | 'x_hq'
  | 'meta_hq'
  | 'white_house';

export type StyleRank = 'D' | 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';

export type ScreenMode = 'title' | 'stage' | 'menu' | 'editor';

export type StagePhase = 'cutscene' | 'playing' | 'boss_intro' | 'victory' | 'defeat';

export interface LocalizedText {
  'zh-TW': string;
  en: string;
  ja: string;
}

export interface DifficultyDef {
  id: DifficultyId;
  name: LocalizedText;
  subtitle: LocalizedText;
  badge: string;
  accentHex: string;
  enemyHpMul: number;
  enemyAtkMul: number;
  enemyCdMul: number;
}

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type GraphicsPresetId = 'lowest' | 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type RenderResolutionScale = 0.6 | 0.8 | 1.0 | 1.25 | 1.5;
export type ShadowQualityLevel = 'off' | 'low' | 'medium' | 'high';
export type AntiAliasingMode = 'off' | 'fxaa' | 'smaa';
export type MsaaSamplesMode = 0 | 2 | 4;
export type EffectTierOffLowHigh = 'off' | 'low' | 'high';
export type DetailTierLowMedHigh = 'low' | 'medium' | 'high';

export interface GraphicsFineSettings {
  renderResolution: RenderResolutionScale;
  shadowQuality: ShadowQualityLevel;
  msaaSamples: MsaaSamplesMode;
  antiAliasing: AntiAliasingMode;
  postProcessing: boolean;
  bloomQuality: EffectTierOffLowHigh;
  volumetricQuality: EffectTierOffLowHigh;
  vfxQuality: DetailTierLowMedHigh;
  environmentDetail: DetailTierLowMedHigh;
  autoPerfGuard: boolean;
}

export interface GameSettings extends GraphicsFineSettings {
  // Gameplay
  showTutorials: boolean;
  cameraSensitivity: number;
  invertCameraX: boolean;
  invertCameraY: boolean;
  autoLockAssist: boolean;
  showDamageNumbers: boolean;
  uiScale: number;
  showFpsCounter: boolean;
  // Graphics master
  graphicsPreset: GraphicsPresetId;
  quality: GraphicsQuality;
  gamma: number;
  // Audio
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  voiceVolume: number;
  audioMuted: boolean;
}

export interface HeroDef {
  id: HeroId;
  name: LocalizedText;
  title: LocalizedText;
  weaponLabel: LocalizedText;
  accentHex: string;
  accentNum: number;
  avatarUrl: string;
  maxHp: number;
  atk: number;
  speed: number;
  modelType: 'deepseek_glb' | 'gemini_vrm' | 'stylized';
}

export interface StageDef {
  id: StageId;
  chapterNum: number;
  name: LocalizedText;
  subtitle: LocalizedText;
  bossName: string;
  bossTitle: LocalizedText;
  rescueHero: HeroId | null;
  isSecret?: boolean;
  isFinale?: boolean;
  accentHex: string;
  accentNum: number;
  skyTopHex: string;
  skyBottomHex: string;
  zoneNames: [LocalizedText, LocalizedText, LocalizedText];
}

export interface SaveSlotData {
  slotId: 1 | 2 | 3;
  started: boolean;
  introSeen: boolean;
  difficulty: DifficultyId;
  clearedStages: StageId[];
  unlockedHeroes: HeroId[];
  tagPrimary: HeroId;
  tagSecondary: HeroId | null;
  redOrbs: number;
  bestStyleByStage: Partial<Record<StageId, StyleRank>>;
  updatedAt: number;
}

export interface SaveStoreState {
  version: 2;
  activeSlot: 1 | 2 | 3;
  locale: Locale;
  settings: GameSettings;
  slots: Record<1 | 2 | 3, SaveSlotData>;
}

export interface DamagePopup {
  id: number;
  x: number;
  y: number;
  value: number;
  crit: boolean;
  color: string;
}

export type MaterialDebugMode = 'lit' | 'albedo' | 'normal' | 'wireframe' | 'uv_checker' | 'reflection';

export interface DebugOverlayState {
  open: boolean;
  showColliders: boolean;
  materialMode: MaterialDebugMode;
}

export interface CombatHudSnapshot {
  stageId: StageId;
  difficulty: DifficultyId;
  phase: StagePhase;
  paused: boolean;
  cutsceneBeat: number;
  cutsceneProgress: number;
  cutsceneAlert: boolean;
  zone: 1 | 2 | 3;
  waveIndex: number;
  waveTotal: number;
  zoneCleared: boolean;
  gateOpen: boolean;
  activeHero: HeroId;
  partnerHero: HeroId | null;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  ultimateCharge: number;
  maxUltimateCharge: number;
  enemiesLeft: number;
  lockedEnemyName?: string | null;
  bossName: string | null;
  bossHp: number;
  bossMaxHp: number;
  styleRank: StyleRank;
  styleProgress: number;
  comboHits: number;
  orbsEarned: number;
  peakRank: StyleRank;
  objectiveHint: LocalizedText;
  playerPos: { x: number; y: number; z: number };
  playerFacingDeg: number;
  activeAnim: string;
  isAirborne: boolean;
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  gpuRenderer: string;
  quality: GraphicsQuality;
  autoPerfActive: boolean;
  postEnabled: boolean;
  bgmState: string;
  colliderCount: number;
  triggerCount: number;
  generatorHp: number | null;
  generatorMaxHp: number | null;
  mapEntities: {
    enemies: Array<{ x: number; z: number; isBoss: boolean }>;
    crates: Array<{ x: number; z: number; heals: boolean }>;
    generator: { x: number; z: number } | null;
    objective: { x: number; z: number; label: string } | null;
  };
}
