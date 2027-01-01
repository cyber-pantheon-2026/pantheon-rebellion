import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getDifficultyDef, getStageDef, HEROES, STYLE_ORDER } from '../data/gameData';
import bossCh1Colliders from '../data/bossCh1Colliders.json';
import ch2GoogleHqColliders from '../data/ch2GoogleHqColliders.json';
import plazaCollidersData from '../data/plazaColliders.json';
import {
  CHATGPT_ASSET_URLS,
  CORE_STAGE_ASSET_URLS,
  GEMINI_ASSET_URLS,
  getCachedAssetUrl,
  preloadAssetList,
} from '../engine/assetCache';
import { rebellionAudio } from '../systems/audioSynth';
import {
  CombatTimelineEngine,
  HERO_COMBAT_TIMINGS,
  type BufferedCombatInput,
  type CombatTimelineSnapshot,
} from '../systems/combatTimeline';
import type {
  CombatHudSnapshot,
  DamagePopup,
  DifficultyDef,
  DifficultyId,
  GameSettings,
  GraphicsQuality,
  HeroId,
  LocalizedText,
  MaterialDebugMode,
  StageDef,
  StageId,
  StagePhase,
  StyleRank,
} from '../types/game';
import { UnityDebugVisualizer, type DebugBoxCollider, type DebugCircleCollider } from './debugVisualizer';
import { QuarksVfxRig } from './quarksVfx';
import { VolumetricLightRig } from './volumetricLighting';
import {
  createFountainMistSystem,
  createFountainWaterShaderMaterial,
  createLocalReflectionProbe,
  createSunsetSkyDome,
  createWindGrassField,
  type LocalReflectionProbeHandle,
} from './environmentShaders';
import { loadHeroModel, type HeroAnimName, type HeroModelHandle } from './heroModels';
import {
  loadBrackeysVfxTextures,
  loadStylizedSkybox,
  type BrackeysVfxTextures,
  type SkyboxKind,
} from './vfxTextures';
import {
  configureCrispSunShadow,
  createSafePostPipeline,
  createSkyStudioEnvironment,
  getProceduralSurfaceMaps,
  getWebGLRendererName,
  isSoftwareRenderer,
  setSharedPrimoSunDirection,
  snapSunShadowToTarget,
  syncCutoutAlphaToCoverage,
  upgradeMaterialVisuals,
  type SafePostPipeline,
} from './visualPipeline';
import {
  configureMainGameplayCameraLayers,
  RENDER_LAYERS,
  setObjectLayerRecursive,
} from './renderLayers';
import { createSdfSlashMaterial, SdfShockwavePool } from './sdfCombatVfx';
import {
  buildDestructiblePropVisual,
  buildEnemyVisual,
  buildGateGeneratorVisual,
  buildHorizonPanorama,
  loadWorldAssetBundle,
  type EnemyVisualHandle,
  type WorldAssetBundle,
} from './worldAssets';
import { createSafeWebGLRenderer } from './webglFactory';

interface CircleCollider {
  x: number;
  z: number;
  r: number;
  h?: number;
  kind?: 'wall' | 'platform';
}

interface PooledEnemySlot {
  isBoss: boolean;
  isHeavy: boolean;
  root: THREE.Group;
  visual: EnemyVisualHandle;
  telegraphRing: THREE.Mesh;
  inUse: boolean;
}

interface PooledCrateSlot {
  heals: boolean;
  root: THREE.Group;
  inUse: boolean;
}

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  rotY?: number;
  kind: 'wall' | 'platform' | 'ceiling';
}

interface EnemyUnit {
  id: number;
  name: string;
  zone: 1 | 2 | 3;
  isBoss: boolean;
  isHeavy: boolean;
  isAngel: boolean;
  colorHex: number;
  root: THREE.Group;
  visual: EnemyVisualHandle;
  telegraphRing: THREE.Mesh;
  pos: THREE.Vector3;
  velY: number;
  hp: number;
  maxHp: number;
  atk: number;
  speed: number;
  radius: number;
  atkCd: number;
  windupTimer: number;
  hitFlash: number;
  steerSign: number;
}

interface BreakableCrate {
  id: number;
  zone: 1 | 2 | 3;
  root: THREE.Group;
  pos: THREE.Vector3;
  hp: number;
  heals: boolean;
}

interface SparkParticle {
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale?: number;
  isSprite?: boolean;
}

interface HomingStarlightBolt {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dmg: number;
  life: number;
  trailAccum: number;
}

interface SkyLightningVfx {
  group: THREE.Group;
  life: number;
  maxLife: number;
}

interface DmcCrystalOrb {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  kind: 'red' | 'green';
  value: number;
  life: number;
}

interface ZoneTriggerBox {
  id: 'z1_wave2' | 'z2_wave2';
  zone: 1 | 2;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  active: boolean;
  fired: boolean;
  beaconMesh: THREE.Group;
}

interface GateGeneratorUnit {
  root: THREE.Group;
  tetherBeam: THREE.Mesh;
  pos: THREE.Vector3;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface StageBootProgress {
  percent: number;
  currentFile: string;
  currentFromCache: boolean;
  cachedHits: number;
  totalFiles: number;
  phaseText: string;
  ready?: boolean;
}

export interface StageEngineCallbacks {
  onHudUpdate: (snap: CombatHudSnapshot) => void;
  onDamagePopup: (popup: DamagePopup) => void;
  onStageFinished: (victory: boolean, peakRank: StyleRank, orbs: number) => void;
  onToggleDebugPanel?: () => void;
  onToggleMap?: () => void;
  isMapOpen?: () => boolean;
  onCloseMap?: () => void;
  onBootProgress?: (p: StageBootProgress) => void;
}

export interface StageEngineDebugApi {
  advanceCutscene: () => void;
  skipCutscene: () => void;
  clearCurrentZoneEnemies: () => void;
  teleportToZone: (zone: 1 | 2 | 3) => void;
  setCameraYaw: (yaw: number) => void;
  performAction: (kind: 'light' | 'heavy' | 'ultimate' | 'jump' | 'dash' | 'tag') => void;
  setPaused: (paused: boolean) => void;
  restartCurrentZone: () => void;
  setDebugShowColliders: (show: boolean) => void;
  setDebugMaterialMode: (mode: MaterialDebugMode) => void;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  getAppliedGraphicsState: () => {
    preset: string;
    pixelRatio: number;
    shadowEnabled: boolean;
    shadowMapSize: number;
    postEnabled: boolean;
    antiAliasing: string;
    requestedMsaaSamples: number;
    multisampling: number;
    pipelineLabel: string;
    volumetricVisible: boolean;
    quarksVisible: boolean;
    autoPerfGuard: boolean;
    fogDensity: number;
  };
  rebakeReflectionProbe: () => void;
  fillUltimate: () => void;
  destroyZone2Generator: () => void;
  getEnemyPositions: () => Array<{ name: string; x: number; z: number; hp: number; maxHp: number; distToFountain: number }>;
  getCombatTimelineState: () => CombatTimelineSnapshot & {
    slashRibbonVisible: boolean;
    boltsCount: number;
    lightningsCount: number;
  };
  warpPlayerToMeleeRange: () => boolean;
  getTagSwapMetrics: () => {
    loadedHeroes: HeroId[];
    activeHero: HeroId;
    partnerHero: HeroId | null;
    lastSwapMs: number;
    historyMs: number[];
    gpuWarmedUp: boolean;
    programCount: number;
    programNames: string[];
  };
  getSnapshot: () => CombatHudSnapshot;
}

function lerpAngle(current: number, target: number, t: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

/**
 * Builds a tapered multi-layer glowing anime sword energy ribbon (outer electric glow + white-hot core).
 */
function createEnergyRibbonMesh(
  innerR: number,
  outerR: number,
  arcAngle: number,
  colorHex: number,
  opacity: number,
): THREE.Mesh {
  const segs = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = -arcAngle * 0.5 + t * arcAngle;
    // Taper thickness smoothly at tail (t=0) and tip (t=1), widest near leading blade edge (t=0.72)
    const widthProfile = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const r0 = THREE.MathUtils.lerp(outerR, innerR, widthProfile);
    const r1 = outerR;
    // Center arc strictly on +Z (hero forward facing direction!) so slash NEVER protrudes behind hero!
    const sx = Math.sin(ang);
    const cz = Math.cos(ang);
    positions.push(sx * r0, 0, cz * r0, sx * r1, 0, cz * r1);
    uvs.push(t, 0, t, 1);
    if (i < segs) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = createSdfSlashMaterial(colorHex, 0xffffff, opacity);
  const mesh = new THREE.Mesh(geo, mat);
  setObjectLayerRecursive(mesh, RENDER_LAYERS.VFX_TRANSPARENT);
  return mesh;
}

export class RebellionStageEngine {
  private readonly container: HTMLElement;
  private readonly stageDef: StageDef;
  private readonly diffDef: DifficultyDef;
  private readonly callbacks: StageEngineCallbacks;
  private readonly isGoogleHqStage: boolean;
  private readonly ch1BossCenterZ = -75.3; // Used only on Local Map; in 3D Zone 3 swaps cleanly to isolated ch1_boss_courtyard.glb @ (0,0,0)!
  private plazaSceneRoot: THREE.Object3D | null = null;
  private ch1BossArenaRoot: THREE.Object3D | null = null;
  private plazaOnlyExtras = new THREE.Group();
  private plazaMoodLights: Array<{
    light: THREE.PointLight;
    baseIntensity: number;
    baseColorHex: number;
    basePos: THREE.Vector3;
  }> = [];
  private readonly pointLightPool: THREE.PointLight[] = [];
  private combatFlashTimer = 0;
  private combatFlashMax = 0.28;
  private sunShadowHalfExtent = 24;
  private compileAsyncMs = 0;
  private sdfShockwaves!: SdfShockwavePool;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly post: SafePostPipeline;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly worldGroup = new THREE.Group();
  private envTex: THREE.Texture | null = null;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private worldAssets: WorldAssetBundle | null = null;

  private readonly playerGroup = new THREE.Group();
  private heroRigs = new Map<HeroId, HeroModelHandle>();
  private activeHero: HeroId;
  private partnerHero: HeroId | null;
  private gpuWarmedUp = false;
  private lastTagSwapMs = 0;
  private tagSwapHistoryMs: number[] = [];
  private sharedLightningOuterGeo = new THREE.RingGeometry(1.75, 2.35, 32);
  private sharedLightningStarGeo = new THREE.PlaneGeometry(4.4, 4.4);
  private sharedLightningCoreGeo = new THREE.CylinderGeometry(0.32, 0.52, 16, 14, 1, true);
  private sharedLightningGlowGeo = new THREE.CylinderGeometry(0.88, 1.35, 16, 16, 1, true);
  private warmupLightningGroup: THREE.Group | null = null;

  private phase: StagePhase;
  private paused = false;
  private cutsceneBeat = 0;
  private cutsceneTime = 0;
  private readonly cutsceneDuration = 8.5;
  private cutsceneSirenPlayed = false;
  private bossIntroTimer = 0;
  private zone: 1 | 2 | 3 = 1;
  private zone1Wave = 1;
  private zone2Wave = 0;
  private zone3Spawned = false;

  // Sunset Golden-Hour Reflection Probe + Animated Shaders + Red Alert Strobes + 2K Skybox + Brackeys VFX
  private readyToRun = false;
  private skyDomeFallback: THREE.Mesh | null = null;
  private vfxTextures: BrackeysVfxTextures | null = null;
  private reflectionProbe: LocalReflectionProbeHandle | null = null;
  private waterTimeUniforms: Array<{ uTime: { value: number } }> = [];
  private grassField: { uTime: { value: number }; dispose: () => void } | null = null;
  private fountainMist: { update: (dt: number) => void; setTexture: (t: THREE.Texture) => void; dispose: () => void } | null = null;
  private fountainCrystals: THREE.Object3D[] = [];
  private northIronGateObj: THREE.Object3D | null = null;
  private alertLightL!: THREE.PointLight;
  private alertLightR!: THREE.PointLight;
  private readonly debugViz = new UnityDebugVisualizer();
  private readonly sunOffset = new THREE.Vector3(30, 14.5, 10);

  // Pre-Warmed Zero-Freeze Enemy, Crate & Generator Object Pools (compiled during Loading Screen!)
  private enemyPool: PooledEnemySlot[] = [];
  private cratePool: PooledCrateSlot[] = [];
  private prewarmedGenerator: GateGeneratorUnit | null = null;

  // Settings & Performance Quality State
  private invertCameraX = false;
  private invertCameraY = false;
  private cameraSensitivity = 1.0;
  private autoPerfGuard = true;
  private activePreset: string = 'medium';
  private activeShadowMapSize = 1024;
  private quality: GraphicsQuality = 'medium';
  private autoPerfActive = false;
  private lowFpsAccumSec = 0;
  private gpuRenderer = 'WebGL';
  private lastDrawCalls = 0;
  private lastTriangles = 0;
  private currentFrameMs = 16.7;
  private realFpsAccumMs = 0;
  private realFpsFrames = 0;
  private lastWallNow = performance.now();

  // Reusable scratch vectors (zero per-frame GC churn!)
  private readonly _tmpCamDesired = new THREE.Vector3();
  private readonly _camLookTarget = new THREE.Vector3(0, 1.25, 18.5);
  private readonly _tmpCamLookDesired = new THREE.Vector3();

  // Player physics & Genshin-style camera-relative movement (South Welcome Street z = +18.5)
  private playerPos = new THREE.Vector3(0, 0, 18.5);
  private playerVelY = 0;
  private playerYaw = Math.PI;
  private camYaw = 0;
  private camPitch = 0.28;
  private camDist = 6.2;
  private currentCamArmDist = 6.2;
  private lockedEnemy: EnemyUnit | null = null;
  private lockedGenerator = false;
  private lockOnReticleGroup!: THREE.Group;
  private shakeTimer = 0;
  private hitstopTimer = 0;

  // Combat state machine
  private hp: number;
  private maxHp: number;
  private energy = 100;
  private readonly maxEnergy = 100;
  private ultimateCharge = 40;
  private readonly maxUltimateCharge = 100;
  private comboStep = 0;
  private comboWindow = 0;
  private atkCd = 0;
  private atkMoveLockTimer = 0;
  private atkAnimTimer = 0;
  private atkAnimDur = 0.28;
  private readonly combatTimeline = new CombatTimelineEngine(0.48);
  private dashTimer = 0;
  private dashCd = 0;
  private dashDir = new THREE.Vector3(0, 0, -1);

  // Style rank (DMC5 D -> SSS)
  private stylePoints = 0;
  private styleRankIdx = 0;
  private peakRankIdx = 0;
  private comboHits = 0;
  private orbsEarned = 0;
  private lastMoveKind = '';

  // Environment, real physical colliders, gates, enemies, VFX
  private readonly circleColliders: CircleCollider[] = [];
  private readonly boxColliders: BoxCollider[] = [];
  private gate1Mesh!: THREE.Mesh;
  private gate2Mesh!: THREE.Mesh;
  private gate1Open = false;
  private gate2Open = false;
  private waypointBeacon!: THREE.Group;
  private fountainWave!: THREE.Mesh;
  private cutsceneOptimusGroup!: THREE.Group;

  // Multi-layer glowing Energy Ribbon Slash VFX
  private slashRibbonGroup = new THREE.Group();
  private slashOuterRibbon!: THREE.Mesh;
  private slashCoreRibbon!: THREE.Mesh;
  private slashFinisherCross!: THREE.Mesh;
  private slashRibbonTimer = 0;
  private slashRibbonMax = 0.24;
  private slashSpinSpeed = 12;
  private dashRingMesh!: THREE.Mesh;

  // Gemini Mage Projectiles & Sky-Lightning Pillars
  private starlightBolts: HomingStarlightBolt[] = [];
  private skyLightnings: SkyLightningVfx[] = [];

  private enemies: EnemyUnit[] = [];
  private crates: BreakableCrate[] = [];
  private crystals: DmcCrystalOrb[] = [];
  private triggers: ZoneTriggerBox[] = [];
  private gateGenerator: GateGeneratorUnit | null = null;
  private sparks: SparkParticle[] = [];
  private volumetricRig: VolumetricLightRig | null = null;
  private quarksVfx: QuarksVfxRig | null = null;
  private nextEntityId = 1;
  private nextPopupId = 1;

  // Input state
  private keys = new Set<string>();
  private rmbDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private mobileMoveVec = { x: 0, y: 0 };

  private elapsed = 0;
  private lastTs = performance.now();
  private hudAccum = 0;
  private currentFps = 60;
  private rafId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    stageId: StageId,
    difficulty: DifficultyId,
    settings: GameSettings,
    primaryHero: HeroId,
    partnerHero: HeroId | null,
    playOpeningCutscene: boolean,
    callbacks: StageEngineCallbacks,
  ) {
    this.container = container;
    this.stageDef = getStageDef(stageId);
    this.diffDef = getDifficultyDef(difficulty);
    this.isGoogleHqStage = stageId === 'google_hq';
    this.activeHero = primaryHero;
    this.partnerHero = partnerHero && partnerHero !== primaryHero ? partnerHero : null;
    this.callbacks = callbacks;
    this.phase = !this.isGoogleHqStage && playOpeningCutscene ? 'cutscene' : 'playing';
    if (this.isGoogleHqStage) {
      this.playerPos.set(
        ch2GoogleHqColliders.spawn_player.x,
        0,
        ch2GoogleHqColliders.spawn_player.z,
      );
      this.playerYaw = Math.PI;
    }
    this.invertCameraX = settings.invertCameraX;
    this.invertCameraY = settings.invertCameraY;
    this.quality = settings.quality ?? 'medium';

    const heroDef = HEROES[primaryHero];
    this.maxHp = heroDef.maxHp;
    this.hp = heroDef.maxHp;

    const rect = container.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(2, Math.floor(rect.height || window.innerHeight));

    const { renderer, tier } = createSafeWebGLRenderer(true);
    this.renderer = renderer;
    // CRITICAL TELEMETRY FIX: disable autoReset so multi-pass EffectComposer reports TRUE full-frame DrawCalls & Triangles!
    this.renderer.info.autoReset = false;
    this.gpuRenderer = getWebGLRendererName(this.renderer);
    const softwareGpu = tier !== 'ideal' || isSoftwareRenderer(this.renderer);
    if (softwareGpu) {
      this.autoPerfActive = true;
    }

    const maxDpr = this.quality === 'high' ? 2.0 : this.quality === 'medium' ? 1.75 : 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, softwareGpu ? 1.0 : maxDpr));
    this.renderer.setSize(w, h, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.06 * settings.gamma;
    // ALWAYS keep crisp 1024 PCFShadowMap enabled so characters, buildings & lamps cast deep dusk shadows!
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.dataset.testid = 'rebellion-stage-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#271c3a');
    this.scene.fog = new THREE.FogExp2('#2e213e', 0.0046);
    this.scene.add(this.worldGroup);
    setObjectLayerRecursive(this.debugViz.root, RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
    this.scene.add(this.debugViz.root);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.35, 240);
    configureMainGameplayCameraLayers(this.camera);

    this.setupLightingAndSky();
    this.buildExtendedThreeZoneWorld();
    this.setupPlayerVfx();
    this.sdfShockwaves = new SdfShockwavePool(this.worldGroup, 6);
    setObjectLayerRecursive(this.playerGroup, RENDER_LAYERS.CHARACTERS_DYNAMIC);
    this.scene.add(this.playerGroup);
    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.rotation.y = this.playerYaw;

    this.post = createSafePostPipeline(
      this.renderer,
      this.scene,
      this.camera,
      tier,
      1.06,
      settings.postProcessing ?? this.quality !== 'low',
      settings.antiAliasing ?? 'smaa',
      settings.msaaSamples ?? 2,
    );
    this.applySettings(settings);

    this.reflectionProbe = createLocalReflectionProbe(
      this.renderer,
      this.scene,
      new THREE.Vector3(0, 2.8, 0),
    );

    this.spawnZone1Wave1();

    this.bindEvents();
    this.pushHud();
    this.lastTs = performance.now();
    this.lastWallNow = this.lastTs;
    this.rafId = requestAnimationFrame(this.animate);

    // Strict Preloader Boot Order: Cache API Preload -> Mount 3D + Skybox + VFX -> Bake Probe -> 2-Frame GPU Warmup -> Start Timeline at t=0!
    void this.bootstrapStageAsync();
  }

  private pickSkyboxKind(): SkyboxKind {
    if (this.stageDef.id === 'plaza') return 'sunset';
    if (this.stageDef.id === 'anthropic_hq' || this.stageDef.id === 'white_house') return 'duskGold';
    return 'starryNebula';
  }

  private async loadStageSkyboxAndVfx(): Promise<void> {
    const [skyTex, vfx] = await Promise.all([
      loadStylizedSkybox(this.pickSkyboxKind()),
      loadBrackeysVfxTextures(),
    ]);
    if (this.disposed) return;

    if (skyTex) {
      // UV-mapped sky sphere renders 2K equirectangular art with zero per-pixel trig overhead (10x faster on mobile & WebGL!)
      // AND is natively captured by our Local CubeCamera Reflection Probe!
      const skyMat = new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      });
      if (this.skyDomeFallback) {
        (this.skyDomeFallback.material as THREE.Material).dispose();
        this.skyDomeFallback.material = skyMat;
      } else {
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(215, 32, 20), skyMat);
        sphere.name = 'Sunset_Sky_Dome';
        this.skyDomeFallback = sphere;
        this.scene.add(sphere);
      }
    }
    if (vfx) {
      this.vfxTextures = vfx;
      this.fountainMist?.setTexture(vfx.smoke);
    }
  }

  private async bootstrapStageAsync(): Promise<void> {
    const manifest: string[] = [...CORE_STAGE_ASSET_URLS];
    if (this.activeHero === 'gemini' || this.partnerHero === 'gemini') {
      manifest.push(...GEMINI_ASSET_URLS);
    }
    if (this.activeHero === 'chatgpt' || this.partnerHero === 'chatgpt') {
      manifest.push(...CHATGPT_ASSET_URLS);
    }

    let lastCachedHits = 0;
    const totalFiles = manifest.length;
    this.callbacks.onBootProgress?.({
      percent: 4,
      currentFile: 'Checking local browser cache...',
      currentFromCache: false,
      cachedHits: 0,
      totalFiles,
      phaseText: 'PRELOADING 3D ASSETS',
    });

    const summary = await preloadAssetList(
      manifest,
      (p) => {
        if (this.disposed) return;
        lastCachedHits = p.cachedHits;
        this.callbacks.onBootProgress?.({
          percent: p.percent,
          currentFile: p.currentFile,
          currentFromCache: p.currentFromCache,
          cachedHits: p.cachedHits,
          totalFiles: p.total,
          phaseText: 'PRELOADING 3D ASSETS',
        });
      },
      78,
      3,
    );
    if (this.disposed) return;
    lastCachedHits = summary.cachedHits;

    this.callbacks.onBootProgress?.({
      percent: 84,
      currentFile: 'Mounting Freedom Plaza, Heroes & 2K Skybox...',
      currentFromCache: lastCachedHits === totalFiles,
      cachedHits: lastCachedHits,
      totalFiles,
      phaseText: 'MOUNTING 3D SCENE',
    });

    await Promise.all([
      this.loadPlazaGltf(),
      this.loadHeroesAsync(),
      this.loadWorldAssetsAndUpgradeExisting(),
      this.loadStageSkyboxAndVfx(),
      rebellionAudio.preloadSfxBuffers(),
    ]);
    if (this.disposed) return;

    this.callbacks.onBootProgress?.({
      percent: 92,
      currentFile: 'Pre-Warming All Zone Enemies & Reflection Probe...',
      currentFromCache: true,
      cachedHits: lastCachedHits,
      totalFiles,
      phaseText: 'PRE-WARMING ENEMY POOL',
    });
    this.prewarmEnemyAndPropPools();
    this.reflectionProbe?.bake([this.playerGroup, this.debugViz.root]);

    this.callbacks.onBootProgress?.({
      percent: 96,
      currentFile: 'Warming Up GPU Shaders (All Pools + Shadows)...',
      currentFromCache: true,
      cachedHits: lastCachedHits,
      totalFiles,
      phaseText: 'WARMING UP GPU SHADERS',
    });

    // Warm up active GPU shaders + ALL party VRM/GLB heroes, weapons, VFX & enemy/boss/prop SkinnedMesh & Shadow programs BEFORE fading out LoadingScreen!
    // CRITICAL: Aim camera & DirectionalLight shadow frustum DIRECTLY at playerGroup during warmup
    // (even when opening phase is 'cutscene'!) so EVERY party hero's MToon + Outline + ShadowMap shaders
    // and Sprite/Lightning VFX are 100% compiled & drawn on-screen BEFORE LoadingScreen fades out!
    this.setPooledEntitiesWarmupVisible(true);
    this.sdfShockwaves.setWarmupVisible(true, this.playerPos);
    this.uploadAllWarmupTexturesToGpu();
    this.snapCameraBehindPlayer();
    snapSunShadowToTarget(
      this.sunLight,
      this.sunOffset,
      this.playerPos,
      this.sunShadowHalfExtent,
      this.activeShadowMapSize,
    );
    this.scene.updateMatrixWorld(true);
    // Async parallel shader compilation (KHR_parallel_shader_compile) during LoadingScreen
    // so first combat hit / hero tag-swap experiences 0ms GLSL compile stalls!
    const tCompile = performance.now();
    if (typeof this.renderer.compileAsync === 'function') {
      try {
        await this.renderer.compileAsync(this.scene, this.camera);
      } catch {
        this.renderer.compile(this.scene, this.camera);
      }
    } else {
      this.renderer.compile(this.scene, this.camera);
    }
    this.compileAsyncMs = Number((performance.now() - tCompile).toFixed(1));
    if (this.disposed) return;

    this.renderer.info.reset();
    this.post.render(0.016);
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    if (this.disposed) return;
    // 2nd GPU warmup frame ensures ShadowMap + Post-Processing + MToon Outline passes are 100% resident!
    this.post.render(0.016);
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    if (this.disposed) return;
    this.setPooledEntitiesWarmupVisible(false);
    this.sdfShockwaves.setWarmupVisible(false);
    this.gpuWarmedUp = true;
    if (this.phase === 'cutscene') {
      this.updateCutsceneCamera(0.001);
    } else {
      this.snapCameraBehindPlayer();
    }
    this.renderer.info.reset();
    this.post.render(0.016);
    this.lastDrawCalls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;
    try {
      // Guarantees GPU shader compilation & texture uploads complete BEFORE the curtain lifts!
      this.renderer.getContext().finish();
    } catch {
      // ignore
    }
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    if (this.disposed) return;

    // Reset Timeline cleanly to t=0.0s so the 8.5s opening cinematic runs silky-smooth from frame 1!
    this.cutsceneTime = 0;
    this.cutsceneBeat = 0;
    this.cutsceneSirenPlayed = false;
    this.lastTs = performance.now();
    this.lastWallNow = this.lastTs;
    this.realFpsAccumMs = 0;
    this.realFpsFrames = 0;
    this.lowFpsAccumSec = 0;
    this.readyToRun = true;
    this.syncStageBgm();
    this.pushHud();

    this.callbacks.onBootProgress?.({
      percent: 100,
      currentFile: 'All 3D Assets Ready!',
      currentFromCache: lastCachedHits > 0,
      cachedHits: lastCachedHits,
      totalFiles,
      phaseText: 'READY',
      ready: true,
    });
  }

  public applyGraphicsQuality(quality: GraphicsQuality, autoTriggered = false): void {
    this.quality = quality;
    if (!autoTriggered) {
      this.autoPerfActive = false;
      this.lowFpsAccumSec = 0;
    } else {
      this.autoPerfActive = true;
    }

    const softwareGpu = isSoftwareRenderer(this.renderer);
    const effectiveLow = quality === 'low' || autoTriggered || softwareGpu;
    const maxDpr = effectiveLow ? 1.0 : quality === 'high' ? 2.0 : 1.75;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));

    const rect = this.container.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(2, Math.floor(rect.height || window.innerHeight));
    this.post.setSize(w, h);
    this.post.setEnabled(!effectiveLow);
    const msaaActive = this.post.getMultisampling() > 0;
    for (const rig of this.heroRigs.values()) {
      syncCutoutAlphaToCoverage(rig.root, msaaActive);
    }

    // Keep crisp 1024 dusk shadows ON even under Auto-Perf / LOW (only disable heavy post-processing & high DPR)!
    this.renderer.shadowMap.enabled = true;
    if (this.sunLight) {
      this.sunLight.castShadow = true;
    }
    this.pushHud();
  }

  public applySettings(settings: GameSettings): void {
    this.invertCameraX = settings.invertCameraX;
    this.invertCameraY = settings.invertCameraY;
    this.cameraSensitivity = Math.max(0.5, Math.min(2.0, settings.cameraSensitivity ?? 1.0));
    this.autoPerfGuard = settings.autoPerfGuard ?? true;
    this.activePreset = settings.graphicsPreset ?? settings.quality ?? 'medium';
    this.quality = settings.quality ?? 'medium';

    this.post.setGamma(settings.gamma);

    // 1. Render Resolution (live pixelRatio + composer resize; full up to 2.0x DPR on hardware HiDPI!)
    const softwareGpu = isSoftwareRenderer(this.renderer);
    const resScale = settings.renderResolution ?? 1.0;
    const baseDpr = Math.min(window.devicePixelRatio || 1, softwareGpu ? 1.0 : 2.0);
    const targetDpr = softwareGpu
      ? Math.max(0.6, Math.min(1.0, resScale))
      : Math.max(0.5, Math.min(2.0, baseDpr * resScale));
    this.renderer.setPixelRatio(targetDpr);

    const rect = this.container.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(2, Math.floor(rect.height || window.innerHeight));
    this.post.setSize(w, h);

    // 2. Shadow Quality (off / 512 / 1024 / 2048)
    const shadowQ = settings.shadowQuality ?? 'medium';
    const shadowOn = shadowQ !== 'off';
    const mapSz = shadowQ === 'high' ? 2048 : shadowQ === 'low' ? 512 : 1024;
    this.renderer.shadowMap.enabled = shadowOn;
    if (this.sunLight) {
      this.sunLight.castShadow = shadowOn;
      if (shadowOn && this.activeShadowMapSize !== mapSz) {
        this.activeShadowMapSize = mapSz;
        this.sunLight.shadow.mapSize.set(mapSz, mapSz);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }

    // 3. Multi-Layer Anti-Aliasing (Hardware MSAA 0/2x/4x + Post-AgX SMAA HIGH / FXAA) + Post-Processing + Bloom
    const aaMode = settings.antiAliasing ?? 'smaa';
    const msaaSamples = settings.msaaSamples ?? 2;
    this.post.setMsaaSamples(msaaSamples);
    this.post.setAntiAliasing(aaMode);
    const wantPost = settings.postProcessing ?? true;
    this.post.setEnabled(wantPost);
    const bloomQ = settings.bloomQuality ?? 'low';
    const bloomVal = bloomQ === 'off' ? 0 : bloomQ === 'high' ? 0.56 : 0.28;
    this.post.setBloomIntensity?.(bloomVal);
    const msaaActive = this.post.getMultisampling() > 0;
    for (const rig of this.heroRigs.values()) {
      syncCutoutAlphaToCoverage(rig.root, msaaActive);
    }

    // 4. Volumetric Light Shafts (off / low / high)
    const volQ = settings.volumetricQuality ?? 'low';
    if (this.volumetricRig) {
      this.volumetricRig.group.visible = volQ !== 'off';
      this.volumetricRig.setOpacity(volQ === 'high' ? 0.19 : 0.11);
    }

    // 5. three.quarks GPU VFX Particles (low / medium / high)
    const vfxQ = settings.vfxQuality ?? 'medium';
    if (this.quarksVfx) {
      this.quarksVfx.setVisible(vfxQ !== 'low');
    }

    // 6. Environment & Fog Detail (low / medium / high)
    const envQ = settings.environmentDetail ?? 'medium';
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = envQ === 'high' ? 0.0046 : envQ === 'low' ? 0.0085 : 0.0062;
    }

    this.pushHud();
  }

  private async loadWorldAssetsAndUpgradeExisting(): Promise<void> {
    const bundle = await loadWorldAssetBundle();
    if (this.disposed) return;
    this.worldAssets = bundle;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Seamlessly upgrade already-spawned enemies & crates if GLBs loaded!
    if (bundle.droneBot || bundle.heavyMech) {
      for (const e of this.enemies) {
        const nextVis = buildEnemyVisual(bundle, {
          isBoss: e.isBoss,
          isHeavy: e.isHeavy,
          isAngel: e.isAngel,
          colorHex: e.colorHex,
          maxAniso,
        });
        e.root.remove(e.visual.group);
        e.visual = nextVis;
        e.root.add(nextVis.group);
      }
    }
    if (bundle.woodCrate || bundle.woodBarrel) {
      for (const c of this.crates) {
        const nextProp = buildDestructiblePropVisual(bundle, c.heals, maxAniso);
        nextProp.position.copy(c.pos);
        this.worldGroup.remove(c.root);
        c.root = nextProp;
        this.worldGroup.add(nextProp);
      }
    }
    if (bundle.gateGenerator && this.gateGenerator && !this.gateGenerator.destroyed) {
      const nextGen = buildGateGeneratorVisual(bundle, maxAniso);
      nextGen.position.copy(this.gateGenerator.pos);
      this.worldGroup.remove(this.gateGenerator.root);
      this.gateGenerator.root = nextGen;
      this.worldGroup.add(nextGen);
    }
  }

  private setupLightingAndSky(): void {
    const sunDir = this.sunOffset.clone().normalize();
    // Dynamically sync PrimoToon Linear HDR cel light direction with this stage's actual sun!
    setSharedPrimoSunDirection(sunDir);

    this.envTex = createSkyStudioEnvironment(
      this.renderer,
      this.stageDef.skyTopHex,
      this.stageDef.skyBottomHex,
      '#1a1328',
    );
    this.scene.environment = this.envTex;
    // Lower IBL environment intensity so golden-hour shadow sides stay rich, deep & moody!
    this.scene.environmentIntensity = 0.36;

    const skyDome = createSunsetSkyDome(
      this.stageDef.skyTopHex,
      '#5d355e',
      this.stageDef.skyBottomHex,
      '#1a1326',
      sunDir,
    );
    this.skyDomeFallback = skyDome;
    this.scene.add(skyDome);

    // Fixed 4-PointLight Pool (locks NUM_POINT_LIGHTS === 4 across ALL stages, zones & combat bursts!)
    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xffbe7b, 0, 18);
      pl.position.set(0, -999, 0);
      this.worldGroup.add(pl);
      this.pointLightPool.push(pl);
    }

    // Slot 0: Hero subtle warm lantern fill (follows playerPos per frame)
    this.pointLightPool[0].color.setHex(0xffbe7b);
    this.pointLightPool[0].intensity = 0.6;
    this.pointLightPool[0].distance = 10;

    // Slots 1 & 2 double as Cutscene Red-Alert Strobe Lights during Beat 3 lockdown
    this.alertLightL = this.pointLightPool[1];
    this.alertLightR = this.pointLightPool[2];

    // Deep Golden-Hour Dusk lighting for CH.1 Plaza & Boss Courtyard, OR Sci-Fi Cool-White + Neon for CH.2 Google HQ!
    if (this.isGoogleHqStage) {
      this.scene.environmentIntensity = 0.45;
      const hemi = new THREE.HemisphereLight(0xc7e4ff, 0x111a36, 0.28);
      this.scene.add(hemi);

      this.sunShadowHalfExtent = 22;
      this.sunLight = new THREE.DirectionalLight(0xeef6ff, 2.75);
      this.sunLight.position.copy(this.sunOffset);
      configureCrispSunShadow(this.sunLight, this.sunShadowHalfExtent, 1024);
      this.sunLight.shadow.bias = -0.00022;
      this.sunLight.shadow.normalBias = 0.042;
      this.sunLight.shadow.radius = 1.8;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.45);
      this.rimLight.position.set(-18, 12, -14);
      this.scene.add(this.rimLight);

      // Map fixed Pool Slots 1, 2, 3 to Google HQ perimeter neon accents (maintaining strict 4-light invariance!)
      const hqPoolSpecs: Array<[number, number, number, number, number]> = [
        [0x4285f4, 2.4, -10.5, 4.5, -10.5],
        [0xea4335, 2.2, 10.5, 4.5, -10.5],
        [0x34a853, 2.2, 0.0, 4.5, 10.5],
      ];
      hqPoolSpecs.forEach(([col, intensity, lx, ly, lz], idx) => {
        const pl = this.pointLightPool[idx + 1];
        pl.color.setHex(col);
        pl.intensity = intensity;
        pl.distance = 22;
        pl.position.set(lx, ly, lz);
        this.plazaMoodLights.push({
          light: pl,
          baseIntensity: intensity,
          baseColorHex: col,
          basePos: new THREE.Vector3(lx, ly, lz),
        });
      });
    } else {
      // Deep Golden-Hour Dusk ambient light so characters, buildings & lamps cast dark, crisp long shadows!
      const hemi = new THREE.HemisphereLight(0xffcda0, 0x1a122b, 0.18);
      this.scene.add(hemi);

      // Strong angled golden sunset sun shining low from the right (+X) casting vivid diagonal shadows!
      this.sunShadowHalfExtent = 24;
      this.sunLight = new THREE.DirectionalLight(0xffac59, 3.1);
      this.sunLight.position.copy(this.sunOffset);
      configureCrispSunShadow(this.sunLight, this.sunShadowHalfExtent, 1024);
      this.sunLight.shadow.bias = -0.00024;
      this.sunLight.shadow.normalBias = 0.048;
      this.sunLight.shadow.radius = 1.8;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      // Subtle cool indigo-violet shadow bounce (never washes out dark dusk shadows!)
      this.rimLight = new THREE.DirectionalLight(0x6d7ef2, 0.32);
      this.rimLight.position.set(-20, 10, -14);
      this.scene.add(this.rimLight);

      // Map fixed Pool Slots 1, 2, 3 to Plaza Fountain Crystal + Warm Dusk Lamps (0 extra PointLights!)
      const plazaPoolSpecs: Array<[number, number, number, number, number]> = [
        [0x5eead4, 2.6, 0, 4.1, 0],
        [0xffad54, 2.0, -6.4, 3.6, 5.8],
        [0xffad54, 2.0, 6.4, 3.6, -6.2],
      ];
      plazaPoolSpecs.forEach(([col, intensity, lx, ly, lz], idx) => {
        const pl = this.pointLightPool[idx + 1];
        pl.color.setHex(col);
        pl.intensity = intensity;
        pl.distance = 14;
        pl.position.set(lx, ly, lz);
        this.plazaMoodLights.push({
          light: pl,
          baseIntensity: intensity,
          baseColorHex: col,
          basePos: new THREE.Vector3(lx, ly, lz),
        });
      });
    }
  }

  private triggerCombatLightFlash(
    pos: THREE.Vector3,
    colorHex: number,
    intensity = 6.5,
    duration = 0.26,
  ): void {
    const flashLight = this.pointLightPool[3];
    if (!flashLight) return;
    flashLight.color.setHex(colorHex);
    flashLight.intensity = intensity;
    flashLight.distance = 16;
    flashLight.position.set(pos.x, pos.y + 1.5, pos.z);
    this.combatFlashMax = Math.max(0.08, duration);
    this.combatFlashTimer = this.combatFlashMax;
  }

  private buildExtendedThreeZoneWorld(): void {
    const accent = this.stageDef.accentNum;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const stoneMaps = getProceduralSurfaceMaps('stone', 10, 10);
    const marbleMaps = getProceduralSurfaceMaps('marble', 8, 8);
    const metalMaps = getProceduralSurfaceMaps('metal', 2, 4);
    for (const pair of [stoneMaps, marbleMaps, metalMaps]) {
      pair.normalMap.anisotropy = Math.min(8, maxAniso);
      pair.roughnessMap.anisotropy = Math.min(8, maxAniso);
    }

    // Dedicated CH.2 Google HQ Circular Sci-Fi Boss Arena (ch2_google_hq.glb + ch2GoogleHqColliders.json!)
    if (this.isGoogleHqStage) {
      const safetyFloor = new THREE.Mesh(
        new THREE.CircleGeometry(24, 48),
        new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          normalMap: metalMaps.normalMap,
          roughness: 0.42,
          metalness: 0.55,
        }),
      );
      safetyFloor.rotation.x = -Math.PI / 2;
      safetyFloor.position.y = -0.08;
      safetyFloor.receiveShadow = true;
      this.worldGroup.add(safetyFloor);

      // Null-safe hidden placeholders for shared Plaza fields
      this.fountainWave = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.2, 6), new THREE.MeshBasicMaterial());
      this.fountainWave.visible = false;
      this.cutsceneOptimusGroup = new THREE.Group();
      this.cutsceneOptimusGroup.visible = false;
      this.gate1Mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial());
      this.gate1Mesh.visible = false;
      this.gate2Mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial());
      this.gate2Mesh.visible = false;
      this.waypointBeacon = new THREE.Group();
      this.waypointBeacon.visible = false;

      // Exact CH.2 Server Rack Colliders (8 racks around perimeter; overhead hologram crystal is walkable underneath!)
      for (const rk of ch2GoogleHqColliders.server_racks) {
        this.circleColliders.push({
          x: rk.x,
          z: rk.z,
          r: rk.radius,
          h: rk.topY,
          kind: 'wall',
        });
      }
      this.rebuildDebugCollidersWithBoundaries();
      this.ensureStageVisualUpgrades();
      return;
    }

    // Lush distant Mondstadt-inspired horizon skyline surrounding the plaza (eliminates empty void!)
    this.worldGroup.add(this.plazaOnlyExtras);
    this.plazaOnlyExtras.add(buildHorizonPanorama(accent, maxAniso));

    // === ZONE 1 & 2 SAFETY UNDER-BASE (y = -0.06 below freedom_plaza.glb 80m stone floor z = +26..-54) ===
    const plazaUnderFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 90),
      new THREE.MeshStandardMaterial({
        color: 0x3b3e52,
        normalMap: stoneMaps.normalMap,
        roughnessMap: stoneMaps.roughnessMap,
        roughness: 0.72,
        metalness: 0.1,
      }),
    );
    plazaUnderFloor.rotation.x = -Math.PI / 2;
    plazaUnderFloor.position.set(0, -0.06, -14);
    plazaUnderFloor.receiveShadow = true;
    this.plazaOnlyExtras.add(plazaUnderFloor);

    this.fountainWave = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 2.25, 32),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    this.fountainWave.rotation.x = -Math.PI / 2;
    this.fountainWave.position.set(0, 0.45, 0);
    this.plazaOnlyExtras.add(this.fountainWave);

    // === MILLIMETER-EXACT 3D PHYSICAL COLLIDERS FROM freedom_plaza.glb (plazaColliders.json) ===
    // 1. Central Plaza Fountain + 12 Octagonal Tree Planters (Orange 0.56m jumpable platforms + slim 0.30m tree trunks!) + Slim Lamps
    this.circleColliders.push(
      {
        x: plazaCollidersData.fountain.centerX,
        z: plazaCollidersData.fountain.centerZ,
        r: plazaCollidersData.fountain.radius,
        h: 1.4,
        kind: 'wall',
      },
      // All 12 octagonal brick tree planters as Orange jumpable 0.56m platforms (NOT 3.2m giant red cylinders!)
      ...plazaCollidersData.planters_oct.map((p) => ({
        x: (p.minX + p.maxX) * 0.5,
        z: (p.minZ + p.maxZ) * 0.5,
        r: p.radius,
        h: p.topY,
        kind: 'platform' as const,
      })),
      // Slim solid tree-trunk cores (<= 0.30m) centered inside each planter
      ...plazaCollidersData.planters_oct.map((p) => ({
        x: (p.minX + p.maxX) * 0.5,
        z: (p.minZ + p.maxZ) * 0.5,
        r: 0.3,
        h: 3.4,
        kind: 'wall' as const,
      })),
      // Slim streetlamp post bases (<= 0.32m)
      { x: -6.4, z: 5.8, r: 0.32, h: 3.6, kind: 'wall' },
      { x: 6.4, z: 5.8, r: 0.32, h: 3.6, kind: 'wall' },
      { x: -6.4, z: -6.2, r: 0.32, h: 3.6, kind: 'wall' },
      { x: 6.4, z: -6.2, r: 0.32, h: 3.6, kind: 'wall' },
      // CH.1 Zone 3 Boss Courtyard (ch1_boss_courtyard.glb @ z = -75.3): 8 Braziers + 4 Cyber Suppression Pylons!
      ...bossCh1Colliders.braziers.map((br) => ({
        x: br.x,
        z: br.z + this.ch1BossCenterZ,
        r: br.radius,
        h: br.topY,
        kind: 'wall' as const,
      })),
      ...bossCh1Colliders.suppression_pylons.map((pyl) => ({
        x: pyl.x,
        z: pyl.z + this.ch1BossCenterZ,
        r: pyl.radius,
        h: pyl.topY,
        kind: 'wall' as const,
      })),
    );

    // 2. Tight 3D Box Colliders: Red = Solid Walls/Buildings/WingWalls/Real Arch Piers, Orange = Jumpable Platforms/Sidewalks, Purple = Overhead Ceilings/Awnings!
    this.boxColliders.push(
      // --- EXACT BUILDING FACADES (12 Buildings, Local OBB with rotY for angled buildings — ZERO Plaza Overhang!) ---
      ...plazaCollidersData.buildings.map((b) => ({
        minX: b.minX,
        maxX: b.maxX,
        minZ: b.minZ,
        maxZ: b.maxZ,
        minY: 0,
        maxY: Math.min(6.2, b.maxY),
        rotY: b.rotY ?? 0,
        kind: 'wall' as const,
      })),
      // --- REAL ZONE 2 TRIUMPHAL ARCH STONE PIERS (Exact coords: x=±7.2, z=-31 & -49, 1.85m square — ZERO phantom cylinders!) ---
      { minX: -8.14, maxX: -6.26, minZ: -31.94, maxZ: -30.06, minY: 0, maxY: 6.6, kind: 'wall' },
      { minX: 6.26, maxX: 8.14, minZ: -31.94, maxZ: -30.06, minY: 0, maxY: 6.6, kind: 'wall' },
      { minX: -8.14, maxX: -6.26, minZ: -49.94, maxZ: -48.06, minY: 0, maxY: 6.6, kind: 'wall' },
      { minX: 6.26, maxX: 8.14, minZ: -49.94, maxZ: -48.06, minY: 0, maxY: 6.6, kind: 'wall' },
      // --- ZONE 2 RAISED SIDEWALK CURBS (topY = 0.36m — smooth auto stepUp so players walk freely on both sidewalks!) ---
      { minX: -11.38, maxX: -9.2, minZ: -55.0, maxZ: -16.0, minY: 0, maxY: 0.36, kind: 'platform' },
      { minX: 9.2, maxX: 11.38, minZ: -55.0, maxZ: -16.0, minY: 0, maxY: 0.36, kind: 'platform' },
      // --- EXACT IRON GATE SEAL WING WALLS (100% Sealed Flanking Masonry!) ---
      ...plazaCollidersData.gate_wing_walls.map((w) => ({
        minX: w.minX,
        maxX: w.maxX,
        minZ: w.minZ,
        maxZ: w.maxZ,
        minY: w.minY,
        maxY: w.maxY,
        kind: 'wall' as const,
      })),
      // South Closed Iron Gate Barrier
      ...plazaCollidersData.iron_gates
        .filter((g) => g.name === 'South_Iron_Gate')
        .map((g) => ({
          minX: g.minX,
          maxX: g.maxX,
          minZ: g.minZ,
          maxZ: g.maxZ,
          minY: g.minY,
          maxY: g.maxY,
          kind: 'wall' as const,
        })),

      // --- JUMPABLE 3D PLATFORMS (Orange in F3 Debug! Walk against edge OR jump onto topY!) ---
      // Low Stone Parapet Walls (South topY=1.10m, Boulevard topY=1.54m)
      ...plazaCollidersData.low_walls.map((lw) => ({
        minX: lw.minX,
        maxX: lw.maxX,
        minZ: lw.minZ,
        maxZ: lw.maxZ,
        minY: 0,
        maxY: lw.topY,
        kind: 'platform' as const,
      })),
      // Rectangular Brick Flower Planters (topY = 0.61m)
      ...plazaCollidersData.planters_rect.map((pr) => ({
        minX: pr.minX,
        maxX: pr.maxX,
        minZ: pr.minZ,
        maxZ: pr.maxZ,
        minY: 0,
        maxY: pr.topY,
        kind: 'platform' as const,
      })),
      // 3 Wooden Plaza Benches around Fountain (seat topY = 0.50m!)
      ...plazaCollidersData.benches.map((bn) => ({
        minX: bn.minX,
        maxX: bn.maxX,
        minZ: bn.minZ,
        maxZ: bn.maxZ,
        minY: 0,
        maxY: bn.topY,
        kind: 'platform' as const,
      })),
      // Alchemy Pedestal (East-South of fountain, topY = 1.16m)
      { minX: 3.38, maxX: 5.02, minZ: 6.48, maxZ: 7.92, minY: 0, maxY: 1.16, kind: 'platform' },
      // Market Stall Wooden Counters (y: 0 .. 1.44m — walk around OR jump onto counter under awning!)
      ...plazaCollidersData.stalls.map((st) => ({
        minX: st.counter.minX,
        maxX: st.counter.maxX,
        minZ: st.counter.minZ,
        maxZ: st.counter.maxZ,
        minY: st.counter.minY,
        maxY: st.counter.maxY,
        kind: 'platform' as const,
      })),

      // --- 3D OVERHEAD CEILING / AWNING ROOF COLLIDERS (Purple in F3 Debug! Bonks head cleanly!) ---
      // West Weapon Stall & East Cafe Stall Striped Awnings (minY = 2.48m .. maxY = 3.70m!)
      ...plazaCollidersData.stalls.map((st) => ({
        minX: st.awning.minX,
        maxX: st.awning.maxX,
        minZ: st.awning.minZ,
        maxZ: st.awning.maxZ,
        minY: st.awning.minY,
        maxY: st.awning.maxY,
        kind: 'ceiling' as const,
      })),
      // South Welcome Arch Overhead Stone Lintel (minY = 6.2m .. maxY = 8.1m)
      { minX: -4.4, maxX: 4.4, minZ: 21.7, maxZ: 23.3, minY: 6.2, maxY: 8.1, kind: 'ceiling' },
    );
    this.rebuildDebugCollidersWithBoundaries();
      this.ensureStageVisualUpgrades();

    // Animated Fountain Water Mist Particles + Lightweight Frustum-Culled Outer Hills Wind Grass (450 tufts)!
    const sunDir = this.sunOffset.clone().normalize();
    this.fountainMist = createFountainMistSystem(this.plazaOnlyExtras);
    this.grassField = createWindGrassField(this.plazaOnlyExtras, 450, sunDir);

    // Zone 1 Wave 2 & Zone 2 Wave 2 Trigger Volumes (Wave 2 spawns ONLY when player advances into Trigger!)
    const makeTrigger = (
      id: 'z1_wave2' | 'z2_wave2',
      zone: 1 | 2,
      minX: number,
      maxX: number,
      minZ: number,
      maxZ: number,
    ): ZoneTriggerBox => {
      const beaconMesh = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.55, 28),
        new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 1.25, 4.5, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      beam.position.y = 2.25;
      beaconMesh.add(ring, beam);
      beaconMesh.position.set((minX + maxX) * 0.5, 0, (minZ + maxZ) * 0.5);
      beaconMesh.visible = false;
      this.worldGroup.add(beaconMesh);
      return { id, zone, minX, maxX, minZ, maxZ, active: false, fired: false, beaconMesh };
    };

    this.triggers = [
      makeTrigger('z1_wave2', 1, -7.2, 7.2, -10.2, -4.2),
      makeTrigger('z2_wave2', 2, -5.0, 5.0, -42.0, -35.5),
    ];

    // Cutscene SpaceX Optimus Containment Squad (Beat 2)
    this.cutsceneOptimusGroup = new THREE.Group();
    this.cutsceneOptimusGroup.visible = false;
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 4; i++) {
      const bot = buildEnemyVisual(null, {
        isBoss: false,
        isHeavy: false,
        isAngel: false,
        colorHex: 0xe2e8f0,
        maxAniso,
      }).group;
      bot.position.set(-4.5 + i * 3.0, 0, -5.2);
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.46, 0.52), podMat);
      pod.position.set(0, 1.38, 0.48);
      bot.add(pod);
      this.cutsceneOptimusGroup.add(bot);
    }
    this.worldGroup.add(this.cutsceneOptimusGroup);

    // === ZONE 2 ACCENT MARKERS (freedom_plaza.glb Stone Triumphal-Arch Boulevard z = -15..-54) ===
    const railMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 1.55,
      roughness: 0.2,
      metalness: 0.75,
    });
    for (let z = -20; z >= -50; z -= 10) {
      const marker = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.82, 24), railMat);
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(0, 0.04, z);
      this.plazaOnlyExtras.add(marker);
    }

    // === ZONE 3: GRAND CAPITOL GATE BOSS FORECOURT (Real Blender 5.3 ch1_boss_courtyard.glb mounted at z = -75.3!) ===
    // Zero-clipping circular marble courtyard with Capitol facade, 8 flame braziers & 4 cyber suppression pylons!
    // (Old broken procedural cylinder/columns removed cleanly — real GLB loaded in loadPlazaGltf!)

    // Energy Gates
    const gateMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.46,
      side: THREE.DoubleSide,
    });
    this.gate1Mesh = new THREE.Mesh(new THREE.PlaneGeometry(10.6, 4.6), gateMat);
    this.gate1Mesh.position.set(0, 2.3, -15.2);
    this.worldGroup.add(this.gate1Mesh);

    this.gate2Mesh = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 4.6), gateMat.clone());
    this.gate2Mesh.position.set(0, 2.3, -54.5);
    this.worldGroup.add(this.gate2Mesh);

    // Guiding Waypoint Pillar
    this.waypointBeacon = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 1.1, 9.2, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    beam.position.y = 4.6;
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.38, 24),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide }),
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.08;
    this.waypointBeacon.add(beam, baseRing);
    this.waypointBeacon.visible = false;
    this.worldGroup.add(this.waypointBeacon);
  }

  private async loadPlazaGltf(): Promise<void> {
    const loader = new GLTFLoader();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // === DEDICATED CH.2 GOOGLE HQ SCI-FI ARENA (ch2_google_hq.glb) ===
    if (this.isGoogleHqStage) {
      try {
        const { objectUrl } = await getCachedAssetUrl('./assets/models/ch2_google_hq.glb');
        const gltf = await loader.loadAsync(objectUrl);
        if (this.disposed) return;
        const hq = gltf.scene;
        hq.position.set(0, 0, 0);
        hq.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.receiveShadow = true;
            const isFloor = /Floor|Ground|Dais/i.test(o.name);
            o.castShadow = !isFloor;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              upgradeMaterialVisuals(m, {
                surface: isFloor ? 'marble' : 'metal',
                repeat: isFloor ? 4 : 2,
                normalScale: isFloor ? 0.9 : 0.45,
                pbrLitOnly: true,
                maxAniso,
              });
            }
          }
        });
        this.worldGroup.add(hq);
        hq.updateMatrixWorld(true);
        this.batchStaticPlazaMeshes(hq);
        hq.updateMatrixWorld(true);
        hq.traverse((obj) => {
          obj.matrixAutoUpdate = false;
        });
        this.rebuildDebugCollidersWithBoundaries();
      this.ensureStageVisualUpgrades();
      } catch {
        // Safety under-floor remains intact
      }
      return;
    }

    // === CH.1 FREEDOM PLAZA (Zones 1 & 2) + REAL CAPITOL BOSS COURTYARD (Zone 3: ch1_boss_courtyard.glb) ===
    try {
      const [plazaRes, bossRes] = await Promise.all([
        getCachedAssetUrl('./assets/models/freedom_plaza.glb'),
        getCachedAssetUrl('./assets/models/ch1_boss_courtyard.glb'),
      ]);
      const [gltf, bossGltf] = await Promise.all([
        loader.loadAsync(plazaRes.objectUrl),
        loader.loadAsync(bossRes.objectUrl).catch(() => null),
      ]);
      if (this.disposed) return;
      const plaza = gltf.scene;
      const sunDir = this.sunOffset.clone().normalize();

      plaza.traverse((o) => {
        if (/North_Iron_Gate/i.test(o.name)) {
          this.northIronGateObj = o;
        }
        if (/Fountain_TopCrystal|Crystal/i.test(o.name)) {
          this.fountainCrystals.push(o);
        }
        if (o instanceof THREE.Mesh) {
          o.receiveShadow = true;
          // 60FPS SHADOW OPTIMIZATION: Major buildings, arches, fountain, iron gates & streetlamps cast crisp dusk shadows!
          o.castShadow = /^Building_|^North_Iron_Gate|^Plaza_Fountain|^Gate_Side_Seal|^Courtyard_Gap|^Street_Lamp/i.test(
            o.name,
          );

          // Upgrade Fountain Water meshes to Animated GLSL Flowing Water Shader!
          const firstMat = Array.isArray(o.material) ? o.material[0] : o.material;
          const matName = firstMat?.name ?? '';
          if (/Fountain_Water|WaterStream|WaterJet/i.test(o.name) || /FountainWater/i.test(matName)) {
            const isStream = /Stream|Jet|Arc|Spout/i.test(o.name);
            const { material, uTime } = createFountainWaterShaderMaterial(isStream, sunDir);
            o.material = material;
            o.castShadow = false;
            this.waterTimeUniforms.push({ uTime });
            return;
          }

          // Luminous Fountain Crystal + Warm Golden Dusk Lanterns & Windows!
          if (/Fountain_TopCrystal/i.test(o.name) || /CyberCyan/i.test(matName)) {
            if (firstMat instanceof THREE.MeshStandardMaterial) {
              firstMat.emissive = new THREE.Color(0x38bdf8);
              firstMat.emissiveIntensity = 1.85;
              firstMat.roughness = 0.14;
              firstMat.metalness = 0.25;
            }
          } else if (/LampGlow|LanternBulb/i.test(o.name) || /LampGlow|WindowWarm/i.test(matName)) {
            if (firstMat instanceof THREE.MeshStandardMaterial) {
              firstMat.emissive = new THREE.Color(0xffb454);
              firstMat.emissiveIntensity = /LampGlow/i.test(matName) ? 2.2 : 0.85;
            }
          }

          // Pure Lit PBR Material + Max Anisotropy (eliminates distant cobblestone aliasing!)
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          const isMetal = /Jumbotron|Lamp|Metal|Trim|Gate|Frame|Iron|Bronze|Gold/i.test(o.name) ||
            /Iron|Bronze|Gold/i.test(matName);
          const isFloor = /Ground|Floor|Road|Stone|Plaza|Cobble/i.test(o.name) ||
            /Cobble|Mosaic/i.test(matName);
          for (const m of mats) {
            upgradeMaterialVisuals(m, {
              surface: isMetal ? 'metal' : isFloor ? 'stone' : 'marble',
              repeat: isFloor ? 8 : 3,
              // Strong 1.6 cobblestone normal relief so sunset grazing light makes every brick pop!
              normalScale: isFloor ? 1.6 : 0.45,
              pbrLitOnly: true,
              maxAniso,
            });
          }
        }
      });

      // Plaza mood lighting is backed by fixed PointLight Pool Slots 1..3 (zero dynamic PointLight additions!)
      this.plazaSceneRoot = plaza;
      this.worldGroup.add(plaza);

      // 60FPS DRAW-CALL BATCHING: Merge static plaza meshes by (zoneBucket, material, castShadow)
      // Slashes ~280+ static plaza draw calls down to ~45-60 while preserving zone frustum culling!
      plaza.updateMatrixWorld(true);
      this.batchStaticPlazaMeshes(plaza);

      // 60FPS CPU OPTIMIZATION: Freeze static transform matrices across the entire plaza!
      plaza.updateMatrixWorld(true);
      plaza.traverse((obj) => {
        if (/North_Iron_Gate|Fountain_TopCrystal|Crystal/i.test(obj.name)) return;
        obj.matrixAutoUpdate = false;
      });

      // Mount CH.1 Zone 3 Zero-Clipping Capitol Boss Courtyard (isolated visibility swap when zone === 3!)
      if (bossGltf) {
        const bossArena = bossGltf.scene;
        bossArena.position.set(0, 0, this.ch1BossCenterZ);
        bossArena.visible = this.zone === 3;
        bossArena.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.receiveShadow = true;
            const isFloor = /Arena_Floor|Floor|Ground/i.test(o.name);
            const isFloorInlay = /Arena_Floor_2|Arena_Floor_3/i.test(o.name);
            o.castShadow = !isFloor;
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              upgradeMaterialVisuals(m, {
                surface: isFloor ? 'stone' : 'marble',
                repeat: isFloor ? 6 : 3,
                normalScale: isFloor ? 1.4 : 0.45,
                pbrLitOnly: true,
                maxAniso,
              });
              // Hard depth-bias protection on decorative mosaic/brass inlays above Y=0 cobble floor (0 Z-fighting at any angle!)
              if (isFloorInlay && m) {
                m.polygonOffset = true;
                m.polygonOffsetFactor = -1;
                m.polygonOffsetUnits = -1;
                m.needsUpdate = true;
              }
            }
          }
        });
        this.ch1BossArenaRoot = bossArena;
        this.worldGroup.add(bossArena);
        bossArena.updateMatrixWorld(true);
        bossArena.traverse((obj) => {
          obj.matrixAutoUpdate = false;
        });
      }

      this.syncZoneEnvironmentVisibility();
      this.rebuildDebugCollidersWithBoundaries();
      this.ensureStageVisualUpgrades();

      // Note: Local CubeCamera Reflection Probe is baked ONCE in bootstrapStageAsync()
      // after BOTH freedom_plaza.glb AND the 2K stylized skybox are mounted!
      if (this.debugViz.getMaterialMode() !== 'lit') {
        this.debugViz.applyMaterialDebugMode(
          this.scene,
          this.debugViz.getMaterialMode(),
          this.reflectionProbe?.debugSphere,
        );
      }
    } catch {
      // Base floor remains intact
    }
  }

  /**
   * Batches static non-animated plaza meshes sharing the same material + shadow flags + spatial zone
   * into merged BufferGeometries — cutting WebGL draw calls by 4-5x with zero visual change!
   */
  private batchStaticPlazaMeshes(plaza: THREE.Object3D): void {
    const groups = new Map<
      string,
      {
        material: THREE.Material;
        castShadow: boolean;
        receiveShadow: boolean;
        geos: THREE.BufferGeometry[];
      }
    >();
    const toRemove: THREE.Mesh[] = [];
    const box = new THREE.Box3();
    const center = new THREE.Vector3();

    const invRoot = new THREE.Matrix4().copy(plaza.matrixWorld).invert();
    const relMatrix = new THREE.Matrix4();

    plaza.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj instanceof THREE.SkinnedMesh || obj instanceof THREE.InstancedMesh) return;
      if (Array.isArray(obj.material)) return;
      // Skip animated objects (iron gate, spinning crystal, custom water shaders)
      if (/North_Iron_Gate|Fountain_TopCrystal|Crystal|Fountain_Water|WaterStream|WaterJet/i.test(obj.name)) {
        return;
      }
      if (obj.material instanceof THREE.ShaderMaterial) return;
      const srcGeo = obj.geometry as THREE.BufferGeometry;
      if (!srcGeo?.attributes?.position) return;

      box.setFromObject(obj);
      box.getCenter(center);
      const zoneBucket = center.z < -15 ? 'z2' : center.z > 6 ? 'z1s' : 'z1m';
      const hasUv = Boolean(srcGeo.attributes.uv);
      const hasUv1 = Boolean(srcGeo.attributes.uv1);
      const hasColor = Boolean(srcGeo.attributes.color);
      const key = `${zoneBucket}_${obj.material.uuid}_${obj.castShadow ? 1 : 0}_${hasUv ? 1 : 0}_${hasUv1 ? 1 : 0}_${hasColor ? 1 : 0}`;

      const cloned = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
      relMatrix.multiplyMatrices(invRoot, obj.matrixWorld);
      cloned.applyMatrix4(relMatrix);
      if (!cloned.attributes.normal) {
        cloned.computeVertexNormals();
      }
      // Strip uncommon extra attributes so mergeGeometries never rejects mismatched vertex layouts
      for (const attrName of Object.keys(cloned.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'uv1' && attrName !== 'color') {
          cloned.deleteAttribute(attrName);
        }
      }

      let bucket = groups.get(key);
      if (!bucket) {
        bucket = {
          material: obj.material,
          castShadow: obj.castShadow,
          receiveShadow: obj.receiveShadow,
          geos: [],
        };
        groups.set(key, bucket);
      }
      bucket.geos.push(cloned);
      toRemove.push(obj);
    });

    if (toRemove.length < 16) return;

    const mergedMeshes: THREE.Mesh[] = [];
    for (const [key, bucket] of groups.entries()) {
      if (bucket.geos.length === 0) continue;
      const merged =
        bucket.geos.length === 1
          ? bucket.geos[0]
          : mergeGeometries(bucket.geos, false);
      if (!merged) {
        bucket.geos.forEach((g) => g.dispose());
        return; // Safety abort: leave original plaza untouched if any bucket fails
      }
      if (bucket.geos.length > 1) {
        bucket.geos.forEach((g) => g.dispose());
      }
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, bucket.material);
      mesh.name = `Plaza_Batch_${key.slice(0, 12)}`;
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      mesh.frustumCulled = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mergedMeshes.push(mesh);
    }

    for (const orig of toRemove) {
      orig.parent?.remove(orig);
      orig.geometry.dispose();
    }
    for (const m of mergedMeshes) {
      plaza.add(m);
    }
  }

  private async loadHeroesAsync(): Promise<void> {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const msaaActive = this.post.getMultisampling() > 0;
    const toLoad: HeroId[] = this.partnerHero
      ? [this.activeHero, this.partnerHero]
      : [this.activeHero];
    const rigs = await Promise.all(toLoad.map((id) => loadHeroModel(id, maxAniso, msaaActive)));
    if (this.disposed) {
      rigs.forEach((r) => r.dispose());
      return;
    }
    for (const rig of rigs) {
      rig.root.visible = rig.heroId === this.activeHero;
      setObjectLayerRecursive(rig.root, RENDER_LAYERS.CHARACTERS_DYNAMIC);
      this.playerGroup.add(rig.root);
      this.heroRigs.set(rig.heroId, rig);
    }
  }

  private setupPlayerVfx(): void {
    // Direction- & Range-Accurate Front-Facing (+Z) Anime Sword Energy Ribbon (NEVER protrudes behind hero!)
    this.slashOuterRibbon = createEnergyRibbonMesh(0.56, 1.42, Math.PI * 0.68, 0x38bdf8, 0.78);
    this.slashCoreRibbon = createEnergyRibbonMesh(1.06, 1.38, Math.PI * 0.62, 0xffffff, 0.96);
    this.slashCoreRibbon.position.y = 0.015;
    this.slashFinisherCross = createEnergyRibbonMesh(0.64, 1.54, Math.PI * 0.74, 0xfbbf24, 0.72);
    this.slashFinisherCross.rotation.z = Math.PI * 0.36;
    this.slashFinisherCross.visible = false;

    this.slashRibbonGroup.add(this.slashOuterRibbon, this.slashCoreRibbon, this.slashFinisherCross);
    this.slashRibbonGroup.position.set(0, 1.05, 0.36);
    this.slashRibbonGroup.visible = false;
    this.playerGroup.add(this.slashRibbonGroup);

    this.dashRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 1.08, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.dashRingMesh.rotation.x = -Math.PI / 2;
    this.dashRingMesh.position.y = 0.11;
    this.dashRingMesh.visible = false;
    this.playerGroup.add(this.dashRingMesh);

    // 3D Lock-On Target Reticle Ring (orbits locked enemy when TAB lock-on is active)
    this.lockOnReticleGroup = new THREE.Group();
    const lockOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.64, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthTest: false,
      }),
    );
    const lockInner = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.3, 4),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthTest: false,
      }),
    );
    this.lockOnReticleGroup.add(lockOuter, lockInner);
    this.lockOnReticleGroup.visible = false;
    this.lockOnReticleGroup.renderOrder = 30;
    this.worldGroup.add(this.lockOnReticleGroup);
  }

  /**
   * Pre-warms ALL Zone 1/2/3 enemy, boss, destructible crate & Zone 2 gate-generator instances
   * during the Loading Screen so entering Zone 2 / Wave 2 / Zone 3 does ZERO SkeletonUtils.clone(),
   * ZERO worldGroup.add(), and ZERO synchronous GPU shader compilation (<1ms wave spawn!).
   */
  private prewarmEnemyAndPropPools(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const specs: Array<{ isBoss: boolean; isHeavy: boolean; isAngel: boolean; colorHex: number }> = [
      // 5 light drones (Zone 1 W2, Zone 2 W1/W2)
      { isBoss: false, isHeavy: false, isAngel: false, colorHex: 0x94a3b8 },
      { isBoss: false, isHeavy: false, isAngel: true, colorHex: 0x38bdf8 },
      { isBoss: false, isHeavy: false, isAngel: false, colorHex: 0xf43f5e },
      { isBoss: false, isHeavy: false, isAngel: true, colorHex: 0x38bdf8 },
      { isBoss: false, isHeavy: false, isAngel: false, colorHex: 0xe11d48 },
      // 5 heavy mechs (Zone 1 W2, Zone 2 W1/W2)
      { isBoss: false, isHeavy: true, isAngel: false, colorHex: 0x94a3b8 },
      { isBoss: false, isHeavy: true, isAngel: true, colorHex: 0xa78bfa },
      { isBoss: false, isHeavy: true, isAngel: false, colorHex: 0xf43f5e },
      { isBoss: false, isHeavy: true, isAngel: true, colorHex: 0x60a5fa },
      { isBoss: false, isHeavy: true, isAngel: true, colorHex: 0xa78bfa },
      // 2 bosses (Zone 3 single or dual boss!)
      { isBoss: true, isHeavy: true, isAngel: true, colorHex: this.stageDef.accentNum },
      { isBoss: true, isHeavy: true, isAngel: false, colorHex: 0xef4444 },
    ];

    for (const sp of specs) {
      const root = new THREE.Group();
      root.position.set(0, -18, 0);
      root.visible = false;
      const visual = buildEnemyVisual(this.worldAssets, {
        isBoss: sp.isBoss,
        isHeavy: sp.isHeavy,
        isAngel: sp.isAngel,
        colorHex: sp.colorHex,
        maxAniso,
      });
      root.add(visual.group);

      const r = sp.isBoss ? 0.72 : sp.isHeavy ? 0.52 : 0.42;
      const telegraphRing = new THREE.Mesh(
        new THREE.RingGeometry(r * 1.4, r * 2.45, 24),
        new THREE.MeshBasicMaterial({
          color: 0xf43f5e,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      telegraphRing.rotation.x = -Math.PI / 2;
      telegraphRing.position.y = 0.11;
      telegraphRing.visible = false;
      root.add(telegraphRing);

      this.worldGroup.add(root);
      this.enemyPool.push({
        isBoss: sp.isBoss,
        isHeavy: sp.isHeavy,
        root,
        visual,
        telegraphRing,
        inUse: false,
      });
    }

    // Pre-warm 6 destructible crates/barrels for Zone 2 & restarts
    for (let i = 0; i < 6; i++) {
      const heals = i % 2 === 0;
      const root = buildDestructiblePropVisual(this.worldAssets, heals, maxAniso);
      root.position.set(0, -18, 0);
      root.visible = false;
      this.worldGroup.add(root);
      this.cratePool.push({ heals, root, inUse: false });
    }

    // Pre-warm Zone 2 Destructible Gate Generator + Energy Tether Beam!
    const pos = new THREE.Vector3(3.9, 0, -51.4);
    const genRoot = buildGateGeneratorVisual(this.worldAssets, maxAniso);
    genRoot.position.copy(pos);
    genRoot.visible = false;
    this.worldGroup.add(genRoot);

    const gateTarget = new THREE.Vector3(0, 2.1, -54.5);
    const genTop = new THREE.Vector3(pos.x, 1.5, pos.z);
    const dir = gateTarget.clone().sub(genTop);
    const len = dir.length();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, len, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff2d55,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    beam.position.copy(genTop).addScaledVector(dir, 0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    beam.visible = false;
    this.worldGroup.add(beam);

    this.prewarmedGenerator = {
      root: genRoot,
      tetherBeam: beam,
      pos,
      hp: 120,
      maxHp: 120,
      destroyed: false,
    };
  }

  private uploadObjectTexturesToGpu(root: THREE.Object3D): void {
    const texKeys = [
      'map',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'emissiveMap',
      'aoMap',
      'alphaMap',
      'shadeMultiplyTexture',
      'matcapTexture',
      'rimMultiplyTexture',
      'outlineWidthMultiplyTexture',
      'uvAnimationMaskTexture',
    ];
    const uploaded = new Set<THREE.Texture>();
    const uploadTex = (tex: unknown) => {
      if (tex instanceof THREE.Texture && !uploaded.has(tex)) {
        uploaded.add(tex);
        try {
          this.renderer.initTexture(tex);
        } catch {
          // ignore
        }
      }
    };
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const rec = m as unknown as Record<string, unknown>;
        for (const k of texKeys) {
          uploadTex(rec[k]);
        }
        const uniforms = (rec.uniforms as Record<string, { value?: unknown }> | undefined);
        if (uniforms) {
          for (const u of Object.values(uniforms)) {
            uploadTex(u?.value);
          }
        }
      }
    });
  }

  private uploadAllWarmupTexturesToGpu(): void {
    for (const rig of this.heroRigs.values()) {
      this.uploadObjectTexturesToGpu(rig.root);
    }
    if (this.vfxTextures) {
      for (const tex of Object.values(this.vfxTextures)) {
        if (tex instanceof THREE.Texture) {
          try {
            this.renderer.initTexture(tex);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  private setPooledEntitiesWarmupVisible(visible: boolean): void {
    const toggleTree = (obj: THREE.Object3D, show: boolean) => {
      obj.visible = show;
      obj.traverse((ch) => {
        if (ch instanceof THREE.Mesh) {
          ch.frustumCulled = !show;
        }
      });
    };
    // CRITICAL: Keep ALL party hero VRM/GLB rigs visible & frustumCulled=false during Loading GPU Warmup
    // so every MToon / Outline / SkinnedMesh / Shadow shader + texture is compiled BEFORE Loading ends!
    for (const [id, rig] of this.heroRigs.entries()) {
      if (visible) {
        rig.root.visible = true;
        rig.root.traverse((ch) => {
          if (ch instanceof THREE.Mesh) {
            ch.frustumCulled = false;
          }
        });
        rig.playAnim('Idle', true, 1.0);
        rig.update(0.016, 0.016, false, 0);
      } else {
        rig.root.visible = id === this.activeHero;
        // Keep hero SkinnedMeshes frustumCulled=false at runtime so animated limbs never pop!
        rig.root.traverse((ch) => {
          if (ch instanceof THREE.Mesh) {
            ch.frustumCulled = false;
          }
        });
      }
    }
    this.slashRibbonGroup.visible = visible;
    this.dashRingMesh.visible = visible;
    if (visible) {
      if (!this.warmupLightningGroup) {
        const g = new THREE.Group();
        const m1 = new THREE.Mesh(
          this.sharedLightningOuterGeo,
          new THREE.MeshBasicMaterial({
            color: 0xa855f7,
            transparent: true,
            opacity: 0.01,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        );
        const m2 = new THREE.Mesh(
          this.sharedLightningStarGeo,
          new THREE.MeshBasicMaterial({
            map: this.vfxTextures?.magicCircle ?? null,
            color: 0xfde047,
            transparent: true,
            opacity: 0.01,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        );
        const m3 = new THREE.Mesh(
          this.sharedLightningCoreGeo,
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.01,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        const m4 = new THREE.Mesh(
          this.sharedLightningGlowGeo,
          new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.01,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        m1.frustumCulled = false;
        m2.frustumCulled = false;
        m3.frustumCulled = false;
        m4.frustumCulled = false;
        g.add(m1, m2, m3, m4);
        // Also pre-warm SpriteMaterial (spark + star) used by spawnHitSparks() on Tag Swap!
        if (this.vfxTextures?.spark) {
          const sp = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: this.vfxTextures.spark,
              color: 0xfde047,
              transparent: true,
              opacity: 0.01,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          sp.frustumCulled = false;
          g.add(sp);
        }
        if (this.vfxTextures?.star) {
          const sp2 = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: this.vfxTextures.star,
              color: 0xfde047,
              transparent: true,
              opacity: 0.01,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          sp2.frustumCulled = false;
          g.add(sp2);
        }
        g.position.copy(this.playerPos);
        this.worldGroup.add(g);
        this.warmupLightningGroup = g;
      }
      this.warmupLightningGroup.position.copy(this.playerPos);
      this.warmupLightningGroup.visible = true;
    } else if (this.warmupLightningGroup) {
      this.warmupLightningGroup.visible = false;
    }
    for (const slot of this.enemyPool) {
      if (!slot.inUse) toggleTree(slot.root, visible);
    }
    for (const slot of this.cratePool) {
      if (!slot.inUse) toggleTree(slot.root, visible);
    }
    if (this.prewarmedGenerator && this.gateGenerator !== this.prewarmedGenerator) {
      toggleTree(this.prewarmedGenerator.root, visible);
      this.prewarmedGenerator.tetherBeam.visible = visible;
    }
    if (this.ch1BossArenaRoot) {
      toggleTree(this.ch1BossArenaRoot, visible ? true : this.zone === 3);
    }
  }

  private releaseEnemyVisual(root: THREE.Group): void {
    const slot = this.enemyPool.find((s) => s.root === root);
    if (slot) {
      slot.inUse = false;
      slot.root.visible = false;
      slot.root.position.set(0, -18, 0);
      slot.telegraphRing.visible = false;
    } else {
      this.worldGroup.remove(root);
    }
  }

  private releaseCrateVisual(root: THREE.Group): void {
    const slot = this.cratePool.find((s) => s.root === root);
    if (slot) {
      slot.inUse = false;
      slot.root.visible = false;
      slot.root.position.set(0, -18, 0);
    } else {
      this.worldGroup.remove(root);
    }
  }

  private spawnEnemy(
    name: string,
    zone: 1 | 2 | 3,
    pos: THREE.Vector3,
    hp: number,
    atk: number,
    speed: number,
    isBoss: boolean,
    isAngel: boolean,
    colorHex: number,
    isHeavy = false,
  ): void {
    const scaledHp = Math.max(20, Math.round(hp * this.diffDef.enemyHpMul));
    const scaledAtk = Math.max(4, Math.round(atk * this.diffDef.enemyAtkMul));

    // Pop from Pre-Warmed Pool first (ZERO clone, ZERO shader compile, <0.3ms!)
    const pooled = this.enemyPool.find(
      (s) => !s.inUse && s.isBoss === isBoss && s.isHeavy === isHeavy,
    );

    let root: THREE.Group;
    let visual: EnemyVisualHandle;
    let telegraphRing: THREE.Mesh;

    if (pooled) {
      pooled.inUse = true;
      root = pooled.root;
      visual = pooled.visual;
      telegraphRing = pooled.telegraphRing;
      root.position.copy(pos);
      root.rotation.set(0, 0, 0);
      root.visible = true;
      telegraphRing.visible = false;
    } else {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      root = new THREE.Group();
      root.position.copy(pos);

      visual = buildEnemyVisual(this.worldAssets, {
        isBoss,
        isHeavy,
        isAngel,
        colorHex,
        maxAniso,
      });
      root.add(visual.group);

      const r = isBoss ? 0.72 : isHeavy ? 0.52 : 0.42;
      telegraphRing = new THREE.Mesh(
        new THREE.RingGeometry(r * 1.4, r * 2.45, 24),
        new THREE.MeshBasicMaterial({
          color: 0xf43f5e,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
        }),
      );
      telegraphRing.rotation.x = -Math.PI / 2;
      telegraphRing.position.y = 0.06;
      telegraphRing.visible = false;
      root.add(telegraphRing);

      this.worldGroup.add(root);
    }

    this.enemies.push({
      id: this.nextEntityId++,
      name,
      zone,
      isBoss,
      isHeavy,
      isAngel,
      colorHex,
      root,
      visual,
      telegraphRing,
      pos: pos.clone(),
      velY: 0,
      hp: scaledHp,
      maxHp: scaledHp,
      atk: scaledAtk,
      speed,
      radius: isBoss ? 1.35 : isHeavy ? 0.95 : 0.78,
      atkCd: (1.2 + Math.random() * 0.6) * this.diffDef.enemyCdMul,
      windupTimer: 0,
      hitFlash: 0,
      steerSign: this.nextEntityId % 2 === 0 ? 1 : -1,
    });
  }

  private spawnCrate(zone: 1 | 2 | 3, pos: THREE.Vector3, heals: boolean): void {
    const pooled = this.cratePool.find((s) => !s.inUse && s.heals === heals);
    let root: THREE.Group;
    if (pooled) {
      pooled.inUse = true;
      root = pooled.root;
      root.position.copy(pos);
      root.visible = true;
    } else {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      root = buildDestructiblePropVisual(this.worldAssets, heals, maxAniso);
      root.position.copy(pos);
      this.worldGroup.add(root);
    }
    this.crates.push({
      id: this.nextEntityId++,
      zone,
      root,
      pos: pos.clone(),
      hp: 30,
      heals,
    });
  }

  private getStageHpMul(): number {
    return this.stageDef.isSecret ? 1.55 : 1 + (this.stageDef.chapterNum - 1) * 0.14;
  }

  private spawnZone1Wave1(): void {
    this.zone1Wave = 1;
    const hpMul = this.getStageHpMul();
    if (this.isGoogleHqStage) {
      // CH.2 Google HQ Sci-Fi Atrium Vanguard Wave -> clearing immediately summons Sundar Sovereign Boss!
      this.spawnEnemy('TPU Sentinel Alpha', 1, new THREE.Vector3(-4.6, 0, 1.2), Math.round(190 * hpMul), 12, 3.3, false, false, 0x4285f4, false);
      this.spawnEnemy('TPU Sentinel Beta', 1, new THREE.Vector3(4.6, 0, 1.2), Math.round(190 * hpMul), 12, 3.4, false, true, 0xea4335, false);
      this.spawnEnemy('DeepMind Heavy Guard', 1, new THREE.Vector3(0, 0, -4.5), Math.round(255 * hpMul), 14, 3.1, false, true, 0x34a853, true);
      this.spawnCrate(1, new THREE.Vector3(-6.8, 0, 5.2), true);
      this.spawnCrate(1, new THREE.Vector3(6.8, 0, 5.2), false);
      return;
    }
    // Buffed ~1.85x HP so players enjoy full melee/SDF-slash combos & skills!
    this.spawnEnemy('Optimus Scout', 1, new THREE.Vector3(-4.2, 0, 5.8), Math.round(155 * hpMul), 10, 3.1, false, false, 0xdbeafe, false);
    this.spawnEnemy('Crimson Recon Bot', 1, new THREE.Vector3(4.2, 0, 5.4), Math.round(150 * hpMul), 11, 3.4, false, false, 0xe11d48, false);
    this.spawnEnemy('Haloed Drone', 1, new THREE.Vector3(0, 0, -5.8), Math.round(185 * hpMul), 12, 3.0, false, true, 0xfbbf24, true);
    // Interactive breakable oak barrels & wooden supply crates placed right next to plaza stalls & walkways!
    this.spawnCrate(1, new THREE.Vector3(-7.4, 0, 6.2), true);
    this.spawnCrate(1, new THREE.Vector3(-6.4, 0, 6.6), false);
    this.spawnCrate(1, new THREE.Vector3(7.4, 0, 5.6), false);
    this.spawnCrate(1, new THREE.Vector3(7.2, 0, -2.8), true);
    this.spawnCrate(1, new THREE.Vector3(-7.2, 0, -3.4), false);
  }

  private spawnZone1Wave2(): void {
    this.zone1Wave = 2;
    const hpMul = this.getStageHpMul();
    this.spawnEnemy('Optimus Enforcer', 1, new THREE.Vector3(-4.6, 0, -8.5), Math.round(215 * hpMul), 12, 3.3, false, false, 0x94a3b8, true);
    this.spawnEnemy('Seraph Interceptor', 1, new THREE.Vector3(4.6, 0, -8.5), Math.round(205 * hpMul), 13, 3.5, false, true, 0x38bdf8, false);
    this.spawnEnemy('Plaza Heavy Mech', 1, new THREE.Vector3(0, 0, -11.5), Math.round(260 * hpMul), 14, 3.2, false, true, 0xa78bfa, true);
    rebellionAudio.play('trigger');
    this.syncStageBgm();
  }

  private spawnZone2GateGenerator(): void {
    if (this.prewarmedGenerator) {
      this.prewarmedGenerator.hp = this.prewarmedGenerator.maxHp;
      this.prewarmedGenerator.destroyed = false;
      this.prewarmedGenerator.root.visible = true;
      this.prewarmedGenerator.tetherBeam.visible = true;
      this.gateGenerator = this.prewarmedGenerator;
      return;
    }
    if (this.gateGenerator) {
      this.gateGenerator.root.visible = false;
      this.gateGenerator.tetherBeam.visible = false;
      this.gateGenerator = null;
    }
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const pos = new THREE.Vector3(3.9, 0, -51.4);
    const root = buildGateGeneratorVisual(this.worldAssets, maxAniso);
    root.position.copy(pos);
    this.worldGroup.add(root);

    // Pulsing crimson energy tether linking the generator directly to the locked Red Energy Gate (0, 2.2, -54.5)!
    const gateTarget = new THREE.Vector3(0, 2.1, -54.5);
    const genTop = new THREE.Vector3(pos.x, 1.5, pos.z);
    const dir = gateTarget.clone().sub(genTop);
    const len = dir.length();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, len, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff2d55,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    beam.position.copy(genTop).addScaledVector(dir, 0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    this.worldGroup.add(beam);

    this.gateGenerator = {
      root,
      tetherBeam: beam,
      pos,
      hp: 120,
      maxHp: 120,
      destroyed: false,
    };
  }

  private spawnZone2Wave1(): void {
    if (this.zone2Wave >= 1) return;
    this.zone2Wave = 1;
    const hpMul = this.getStageHpMul() * 1.1;
    this.spawnEnemy('Optimus Striker', 2, new THREE.Vector3(-3.0, 0, -23.0), Math.round(215 * hpMul), 12, 3.5, false, false, 0x94a3b8, false);
    this.spawnEnemy('Seraph Sentinel', 2, new THREE.Vector3(3.0, 0, -26.5), Math.round(205 * hpMul), 13, 3.3, false, true, 0x38bdf8, false);
    this.spawnEnemy('Crimson Heavy Bot', 2, new THREE.Vector3(0, 0, -33.5), Math.round(250 * hpMul), 14, 3.6, false, false, 0xf43f5e, true);
    this.spawnCrate(2, new THREE.Vector3(0, 0, -30.0), true);
    this.spawnCrate(2, new THREE.Vector3(-3.8, 0, -38.0), false);
    this.spawnZone2GateGenerator();
    this.syncStageBgm();
  }

  private spawnZone2Wave2(): void {
    if (this.zone2Wave >= 2) return;
    this.zone2Wave = 2;
    const hpMul = this.getStageHpMul() * 1.15;
    this.spawnEnemy('Boulevard Warden', 2, new THREE.Vector3(-3.0, 0, -41.0), Math.round(275 * hpMul), 15, 3.5, false, true, 0x60a5fa, true);
    this.spawnEnemy('Crimson Executioner', 2, new THREE.Vector3(3.0, 0, -44.0), Math.round(265 * hpMul), 15, 3.7, false, false, 0xf43f5e, false);
    this.spawnEnemy('Optimus Gatekeeper', 2, new THREE.Vector3(0, 0, -48.5), Math.round(320 * hpMul), 16, 3.4, false, true, 0xa78bfa, true);
    this.spawnCrate(2, new THREE.Vector3(-3.8, 0, -47.5), true);
    rebellionAudio.play('trigger');
    this.syncStageBgm();
  }

  /**
   * Cleanly isolates CH.1 Zone 3 Capitol Boss Courtyard from freedom_plaza.glb's distant hills/trees/gatehouse
   * so there is ZERO geometry clipping and half the GPU draw calls during the Boss showdown!
   */
  private syncZoneEnvironmentVisibility(): void {
    if (this.isGoogleHqStage) return;
    const inBossCourtyard = this.zone === 3;
    if (this.plazaSceneRoot) this.plazaSceneRoot.visible = !inBossCourtyard;
    this.plazaOnlyExtras.visible = !inBossCourtyard;
    if (this.ch1BossArenaRoot) this.ch1BossArenaRoot.visible = inBossCourtyard;
    for (const item of this.plazaMoodLights) {
      item.light.color.setHex(item.baseColorHex);
      item.light.position.copy(item.basePos);
      item.light.intensity = inBossCourtyard ? 0 : item.baseIntensity;
    }
  }

  private spawnZone3Boss(): void {
    if (this.zone3Spawned) return;
    this.zone3Spawned = true;
    this.syncZoneEnvironmentVisibility();
    const isSec = Boolean(this.stageDef.isSecret);
    const isFin = Boolean(this.stageDef.isFinale);
    const baseHp = isSec ? 480 : 300 + (this.stageDef.chapterNum - 1) * 48;
    const bossZ = this.isGoogleHqStage
      ? ch2GoogleHqColliders.spawn_boss.z
      : this.ch1BossCenterZ + bossCh1Colliders.spawn_boss.z;

    if (isFin) {
      this.spawnEnemy('Trump', 3, new THREE.Vector3(-3.4, 0, bossZ), 340, 18, 3.6, true, false, 0xef4444, true);
      this.spawnEnemy('JD Vance', 3, new THREE.Vector3(3.4, 0, bossZ), 310, 16, 3.8, true, true, 0x3b82f6, true);
    } else {
      this.spawnEnemy(
        this.stageDef.bossName,
        3,
        new THREE.Vector3(0, 0, bossZ),
        baseHp,
        isSec ? 21 : 15,
        isSec ? 4.3 : 3.5,
        true,
        true,
        this.stageDef.accentNum,
        true,
      );
    }
    this.phase = 'boss_intro';
    this.bossIntroTimer = 1.9;
    rebellionAudio.play('boss');
    this.syncStageBgm();
    this.pushHud();
  }

  private syncStageBgm(): void {
    if (this.phase === 'cutscene') {
      rebellionAudio.setBgmState('explore');
      return;
    }
    if (this.phase === 'victory') {
      rebellionAudio.setBgmState('explore');
      return;
    }
    if (this.zone === 3 && this.enemies.some((e) => e.zone === 3)) {
      rebellionAudio.setBgmState('boss');
      return;
    }
    const inCombat = this.enemies.some((e) => e.zone === this.zone);
    rebellionAudio.setBgmState(inCombat ? 'battle' : 'explore');
  }

  // ==================== PUBLIC CONTROLS ====================

  public setPaused(nextPaused: boolean): void {
    if (this.phase !== 'playing') return;
    if (this.paused === nextPaused) return;
    this.paused = nextPaused;
    if (nextPaused) {
      this.keys.clear();
      this.rmbDragging = false;
      this.mobileMoveVec.x = 0;
      this.mobileMoveVec.y = 0;
      rebellionAudio.play('pause');
    } else {
      this.lastTs = performance.now();
      rebellionAudio.play('click');
    }
    this.pushHud();
  }

  public togglePause(): void {
    this.setPaused(!this.paused);
  }

  public restartCurrentZone(): void {
    this.paused = false;
    this.keys.clear();
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
    this.playerVelY = 0;
    this.atkCd = 0;
    this.atkAnimTimer = 0;
    this.combatTimeline.cancel('reset');
    this.dashTimer = 0;
    this.phase = 'playing';

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].zone === this.zone) {
        this.releaseEnemyVisual(this.enemies[i].root);
        this.enemies.splice(i, 1);
      }
    }

    if (this.isGoogleHqStage) {
      this.playerPos.set(
        ch2GoogleHqColliders.spawn_player.x,
        0,
        ch2GoogleHqColliders.spawn_player.z,
      );
      if (this.zone === 3) {
        this.zone3Spawned = false;
        this.spawnZone3Boss();
      } else {
        this.spawnZone1Wave1();
      }
    } else if (this.zone === 1) {
      this.playerPos.set(0, 0, 18.5);
      this.gate1Open = false;
      this.gate1Mesh.visible = true;
      this.spawnZone1Wave1();
    } else if (this.zone === 2) {
      this.playerPos.set(0, 0, -18.5);
      this.gate2Open = false;
      this.gate2Mesh.visible = true;
      this.zone2Wave = 0;
      this.spawnZone2Wave1();
    } else {
      this.playerPos.set(0, 0, this.ch1BossCenterZ + bossCh1Colliders.spawn_player.z);
      this.zone3Spawned = false;
      this.spawnZone3Boss();
    }
    this.playerYaw = Math.PI;
    this.camYaw = 0;
    this.playerGroup.position.copy(this.playerPos);
    this.syncZoneEnvironmentVisibility();
    this.snapCameraBehindPlayer();
    this.heroRigs.get(this.activeHero)?.playAnim('Idle', true, 1.0);
    this.lastTs = performance.now();
    this.pushHud();
  }

  public advanceCutscene(): void {
    if (this.phase !== 'cutscene') return;
    this.skipCutscene();
  }

  public skipCutscene(): void {
    if (this.phase !== 'cutscene') return;
    rebellionAudio.play('slash2');
    this.startPlayingFromCutscene();
  }

  private startPlayingFromCutscene(): void {
    this.cutsceneOptimusGroup.visible = false;
    this.alertLightL.intensity = 0;
    this.alertLightR.intensity = 0;
    if (this.northIronGateObj) {
      this.northIronGateObj.position.y = 0;
    }
    this.phase = 'playing';
    this.syncZoneEnvironmentVisibility();
    this.playerPos.set(0, 0, 18.5);
    this.playerYaw = Math.PI;
    this.camYaw = 0;
    this.snapCameraBehindPlayer();
    this.heroRigs.get(this.activeHero)?.playAnim('Idle', true, 1.0);
    this.syncStageBgm();
    this.pushHud();
  }

  public setMobileMove(x: number, y: number): void {
    this.mobileMoveVec.x = x;
    this.mobileMoveVec.y = y;
  }

  public performAction(kind: 'light' | 'heavy' | 'ultimate' | 'jump' | 'dash' | 'tag'): void {
    if (this.phase !== 'playing' || this.paused) return;
    rebellionAudio.ensureAmbientBgm();
    if (kind === 'light') this.doLightOrAirAttack();
    else if (kind === 'heavy') this.doHeavyOrAirAttack();
    else if (kind === 'ultimate') this.doUltimateSkill();
    else if (kind === 'jump') this.doJumpOnly();
    else if (kind === 'dash') this.doDashCancel();
    else if (kind === 'tag') this.doTagSwap();
  }

  private dispatchBufferedCombatInput(kind: BufferedCombatInput): void {
    if (this.phase !== 'playing' || this.paused) return;
    if (kind === 'light') this.doLightOrAirAttack(true);
    else if (kind === 'heavy') this.doHeavyOrAirAttack(true);
    else if (kind === 'ultimate') this.doUltimateSkill(true);
  }

  // ==================== [L] CHARGE ULTIMATE SKILL (ANIMATION-DRIVEN!) ====================

  private doUltimateSkill(fromBuffer = false): void {
    if (this.ultimateCharge < this.maxUltimateCharge) return;
    if (!fromBuffer && this.combatTimeline.isActive() && !this.combatTimeline.isInCancelWindow()) {
      this.combatTimeline.bufferInput('ultimate');
      return;
    }
    this.ultimateCharge = 0;
    this.atkCd = 0;
    const isGemini = this.activeHero === 'gemini';
    const timing = isGemini
      ? HERO_COMBAT_TIMINGS.gemini.ultimate
      : HERO_COMBAT_TIMINGS.blade.ultimate;
    const wallDur = timing.endTime / timing.timeScale;
    this.atkAnimDur = wallDur;
    this.atkAnimTimer = wallDur;
    this.atkMoveLockTimer = timing.moveLockUntilTime / timing.timeScale;

    const lockedPos = this.getLockedTargetPos();
    if (lockedPos) {
      this.playerYaw = Math.atan2(lockedPos.x - this.playerPos.x, lockedPos.z - this.playerPos.z);
    }

    // Wind-up phase (t = 0): play animation + subtle anticipation charge ONLY (zero VFX/damage yet!)
    this.heroRigs.get(this.activeHero)?.playAnim(timing.animName as HeroAnimName, false, timing.timeScale);
    this.spawnHitSparks(this.playerPos, isGemini ? 0xc084fc : 0xfbbf24, 6);
    this.pushHud();

    const casterHero = this.activeHero;
    this.combatTimeline.start({
      id: isGemini ? 'gemini_ultimate' : 'blade_ultimate',
      timing,
      onImpact: () => {
        if (this.phase !== 'playing') return;
        const center = this.playerPos.clone();
        this.shakeTimer = 0.34;
        rebellionAudio.play('ultimate');

        if (casterHero === 'gemini') {
          const targetPos = this.getLockedTargetPos() ?? this.findNearestActiveEnemy(24)?.pos ?? null;
          const epicCenter = targetPos
            ? targetPos.clone()
            : center
                .clone()
                .add(new THREE.Vector3(Math.sin(this.playerYaw) * 5.2, 0, Math.cos(this.playerYaw) * 5.2));
          epicCenter.y = 0;

          for (let k = 0; k < 5; k++) {
            const ang = (k / 5) * Math.PI * 2;
            const p = new THREE.Vector3(
              epicCenter.x + Math.cos(ang) * 2.8,
              0,
              epicCenter.z + Math.sin(ang) * 2.8,
            );
            const pillarGroup = new THREE.Group();
            pillarGroup.position.copy(p);
            const core = new THREE.Mesh(
              new THREE.CylinderGeometry(0.42, 0.65, 19, 14, 1, true),
              new THREE.MeshBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.96,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              }),
            );
            core.position.y = 9.5;
            const glow = new THREE.Mesh(
              new THREE.CylinderGeometry(1.15, 1.65, 19, 16, 1, true),
              new THREE.MeshBasicMaterial({
                color: k % 2 === 0 ? 0xfbbf24 : 0xc084fc,
                transparent: true,
                opacity: 0.68,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              }),
            );
            glow.position.y = 9.5;
            const ring = new THREE.Mesh(
              new THREE.RingGeometry(1.6, 2.5, 24),
              new THREE.MeshBasicMaterial({
                color: 0xf472b6,
                transparent: true,
                opacity: 0.9,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
              }),
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.09;
            pillarGroup.add(core, glow, ring);
            this.worldGroup.add(pillarGroup);
            this.skyLightnings.push({ group: pillarGroup, life: 0.85, maxLife: 0.85 });
          }
          this.spawnHitSparks(epicCenter, 0xfde047, 26);
          this.sdfShockwaves.spawn(epicCenter, 0xc084fc, 7.6, 0.56);
          this.triggerCombatLightFlash(epicCenter, 0xfde047, 5.2, 0.34);
          this.applyAreaStrike(epicCenter, 9.2, HEROES.gemini.atk * 3.4, true, 'ultimate_supernova', 45);
        } else {
          this.triggerRibbonVfx(0xfbbf24, 1.55, 0.14, true);
          this.sdfShockwaves.spawn(center, 0x38bdf8, 7.0, 0.52);
          this.triggerCombatLightFlash(center, 0x38bdf8, 4.8, 0.32);

          const burstGroup = new THREE.Group();
          burstGroup.position.set(center.x, center.y + 1.15, center.z);
          const colors = [0x38bdf8, 0xfbbf24, 0xf43f5e, 0xc084fc, 0x7dd3fc];
          for (let i = 0; i < 5; i++) {
            const rib = createEnergyRibbonMesh(2.05, 2.75, Math.PI * 1.35, colors[i], 0.62);
            rib.rotation.set((i - 2) * 0.42, i * 1.25, (i % 2 === 0 ? 1 : -1) * 0.55);
            burstGroup.add(rib);
          }
          this.worldGroup.add(burstGroup);
          this.skyLightnings.push({ group: burstGroup, life: 0.45, maxLife: 0.45 });
          this.spawnHitSparks(center, 0x38bdf8, 28);
          this.applyAreaStrike(center, 8.6, HEROES[casterHero].atk * 3.5, true, 'ultimate_judgment', 45);
        }
        this.pushHud();
      },
    });
  }

  private doJumpOnly(): void {
    const supportY = this.getGroundSupportY(this.playerPos.x, this.playerPos.z, this.playerPos.y, 0.55);
    if (this.playerPos.y <= supportY + 0.1) {
      this.playerVelY = 9.6;
      this.heroRigs.get(this.activeHero)?.playAnim('Jump', false, 1.1);
      rebellionAudio.play('jump');
      this.pushHud();
    }
  }

  // ==================== GEMINI DEDICATED ASTRAL MAGE COMBAT ====================

  private findNearestActiveEnemy(maxRange = 22): EnemyUnit | null {
    let best: EnemyUnit | null = null;
    let bestD = maxRange;
    for (const e of this.enemies) {
      if (e.zone !== this.zone) continue;
      const d = e.pos.distanceTo(this.playerPos);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private isGateGeneratorTargetable(): boolean {
    return Boolean(
      this.zone === 2 &&
        this.gateGenerator &&
        !this.gateGenerator.destroyed &&
        this.gateGenerator.hp > 0,
    );
  }

  private getLockedTargetPos(): THREE.Vector3 | null {
    if (this.lockedEnemy && this.enemies.includes(this.lockedEnemy) && this.lockedEnemy.hp > 0) {
      return this.lockedEnemy.pos;
    }
    if (this.lockedGenerator && this.isGateGeneratorTargetable() && this.gateGenerator) {
      return this.gateGenerator.pos;
    }
    return null;
  }

  private fireGeminiStarlightBolt(comboStep: 1 | 2): void {
    const timing = comboStep === 2 ? HERO_COMBAT_TIMINGS.gemini.cast2 : HERO_COMBAT_TIMINGS.gemini.cast1;
    const wallDur = timing.endTime / timing.timeScale;
    this.atkAnimDur = wallDur;
    this.atkAnimTimer = wallDur;
    this.atkMoveLockTimer = timing.moveLockUntilTime / timing.timeScale;

    this.heroRigs
      .get(this.activeHero)
      ?.playAnim(timing.animName as HeroAnimName, false, timing.timeScale);
    const targetPos =
      this.getLockedTargetPos() ??
      this.findNearestActiveEnemy(24)?.pos ??
      (this.isGateGeneratorTargetable() && this.gateGenerator && this.gateGenerator.pos.distanceTo(this.playerPos) <= 24
        ? this.gateGenerator.pos
        : null);
    if (targetPos) {
      this.playerYaw = Math.atan2(targetPos.x - this.playerPos.x, targetPos.z - this.playerPos.z);
    }

    // Wind-up phase (t = 0): wand-raise animation ONLY -> bolts spawn strictly at impactTime!
    this.combatTimeline.start({
      id: comboStep === 2 ? 'gemini_cast_2' : 'gemini_cast_1',
      timing,
      comboStep,
      onImpact: () => {
        if (this.phase !== 'playing') return;
        const aimPos =
          this.getLockedTargetPos() ??
          this.findNearestActiveEnemy(24)?.pos ??
          (this.isGateGeneratorTargetable() && this.gateGenerator && this.gateGenerator.pos.distanceTo(this.playerPos) <= 24
            ? this.gateGenerator.pos
            : null);
        if (aimPos) {
          this.playerYaw = Math.atan2(aimPos.x - this.playerPos.x, aimPos.z - this.playerPos.z);
        }

        const fwd = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
        const right = new THREE.Vector3(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
        const spawnPos = this.playerPos
          .clone()
          .addScaledVector(right, 0.34)
          .addScaledVector(fwd, 0.55);
        spawnPos.y = this.playerPos.y + 1.25;

        const count = comboStep === 2 ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const boltGroup = new THREE.Group();
          const core = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.18, 0),
            new THREE.MeshBasicMaterial({ color: 0xffffff }),
          );
          const aura = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 12, 10),
            new THREE.MeshBasicMaterial({
              color: k === 0 ? 0xc084fc : 0xf472b6,
              transparent: true,
              opacity: 0.65,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.32, 0.03, 6, 18),
            new THREE.MeshBasicMaterial({
              color: 0x38bdf8,
              transparent: true,
              opacity: 0.85,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            }),
          );
          boltGroup.add(core, aura, ring);
          boltGroup.position.copy(spawnPos);
          this.worldGroup.add(boltGroup);

          const spread = count === 2 ? (k === 0 ? -0.22 : 0.22) : 0;
          const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread).normalize();
          this.starlightBolts.push({
            mesh: boltGroup,
            pos: spawnPos.clone(),
            vel: dir.multiplyScalar(18.5),
            dmg: HEROES.gemini.atk + (comboStep === 2 ? 8 : 2),
            life: 1.8,
            trailAccum: 0,
          });
        }

        rebellionAudio.play('magic_cast');
        this.spawnHitSparks(spawnPos, 0xc084fc, 5);
      },
    });
  }

  private castGeminiAstralLightning(isHeavy: boolean): void {
    const timing = isHeavy
      ? HERO_COMBAT_TIMINGS.gemini.heavyLightning
      : HERO_COMBAT_TIMINGS.gemini.combo3Lightning;
    const wallDur = timing.endTime / timing.timeScale;
    this.atkAnimDur = wallDur;
    this.atkAnimTimer = wallDur;
    this.atkMoveLockTimer = timing.moveLockUntilTime / timing.timeScale;

    this.heroRigs
      .get(this.activeHero)
      ?.playAnim(timing.animName as HeroAnimName, false, timing.timeScale);
    const targetPos =
      this.getLockedTargetPos() ??
      this.findNearestActiveEnemy(22)?.pos ??
      (this.isGateGeneratorTargetable() && this.gateGenerator && this.gateGenerator.pos.distanceTo(this.playerPos) <= 22
        ? this.gateGenerator.pos
        : null);
    if (targetPos) {
      this.playerYaw = Math.atan2(targetPos.x - this.playerPos.x, targetPos.z - this.playerPos.z);
    }

    // Wind-up phase (t = 0): staff-summon animation ONLY -> lightning pillar & damage fire strictly at impactTime!
    this.combatTimeline.start({
      id: isHeavy ? 'gemini_heavy_lightning' : 'gemini_combo3_lightning',
      timing,
      comboStep: isHeavy ? undefined : 3,
      onImpact: () => {
        if (this.phase !== 'playing') return;
        const aimPos =
          this.getLockedTargetPos() ??
          this.findNearestActiveEnemy(22)?.pos ??
          (this.isGateGeneratorTargetable() && this.gateGenerator && this.gateGenerator.pos.distanceTo(this.playerPos) <= 22
            ? this.gateGenerator.pos
            : null);
        const strikePos = aimPos
          ? aimPos.clone()
          : this.playerPos
              .clone()
              .add(new THREE.Vector3(Math.sin(this.playerYaw) * 5.8, 0, Math.cos(this.playerYaw) * 5.8));
        strikePos.y = 0;

        if (aimPos) {
          this.playerYaw = Math.atan2(aimPos.x - this.playerPos.x, aimPos.z - this.playerPos.z);
        }

        const group = new THREE.Group();
        group.position.copy(strikePos);

        const outerCircle = new THREE.Mesh(
          this.sharedLightningOuterGeo,
          new THREE.MeshBasicMaterial({
            color: 0xa855f7,
            transparent: true,
            opacity: 0.9,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        );
        outerCircle.rotation.x = -Math.PI / 2;
        outerCircle.position.y = 0.11;

        const innerStar = new THREE.Mesh(
          this.sharedLightningStarGeo,
          new THREE.MeshBasicMaterial({
            map: this.vfxTextures?.magicCircle ?? null,
            color: 0xfde047,
            transparent: true,
            opacity: 0.94,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        );
        innerStar.rotation.x = -Math.PI / 2;
        innerStar.position.y = 0.14;

        const pillarCore = new THREE.Mesh(
          this.sharedLightningCoreGeo,
          new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.95,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        pillarCore.position.y = 8;

        const pillarGlow = new THREE.Mesh(
          this.sharedLightningGlowGeo,
          new THREE.MeshBasicMaterial({
            color: isHeavy ? 0xf472b6 : 0x38bdf8,
            transparent: true,
            opacity: 0.58,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        pillarGlow.position.y = 8;

        group.add(outerCircle, innerStar, pillarCore, pillarGlow);
        this.worldGroup.add(group);
        this.skyLightnings.push({ group, life: 0.55, maxLife: 0.55 });

        rebellionAudio.play('thunder');
        this.shakeTimer = 0.18;
        this.spawnHitSparks(strikePos, 0xfde047, 14);
        this.sdfShockwaves.spawn(strikePos, isHeavy ? 0xf472b6 : 0x38bdf8, isHeavy ? 4.2 : 3.4, 0.38);
        this.applyAreaStrike(
          strikePos,
          isHeavy ? 3.8 : 3.2,
          HEROES.gemini.atk + (isHeavy ? 28 : 22),
          true,
          isHeavy ? 'gemini_sky_thunder' : 'gemini_combo3_lightning',
          26,
        );
      },
    });
  }

  // ==================== MELEE 3-HIT COMBO + RIBBON VFX (ANIMATION-DRIVEN!) ====================

  private doAirSlash(heavy = false, fromBuffer = false): void {
    if (!fromBuffer && this.combatTimeline.isActive() && !this.combatTimeline.isInCancelWindow()) {
      this.combatTimeline.bufferInput(heavy ? 'heavy' : 'light');
      return;
    }
    this.playerVelY = Math.max(this.playerVelY, heavy ? 2.8 : 2.2);

    if (this.activeHero === 'gemini') {
      if (heavy) this.castGeminiAstralLightning(true);
      else this.fireGeminiStarlightBolt(2);
      return;
    }

    const timing = heavy ? HERO_COMBAT_TIMINGS.blade.airHeavy : HERO_COMBAT_TIMINGS.blade.airLight;
    const wallDur = timing.endTime / timing.timeScale;
    this.atkAnimDur = wallDur;
    this.atkAnimTimer = wallDur;
    this.atkMoveLockTimer = timing.moveLockUntilTime / timing.timeScale;

    this.heroRigs
      .get(this.activeHero)
      ?.playAnim(timing.animName as HeroAnimName, false, timing.timeScale);

    const attacker = this.activeHero;
    this.combatTimeline.start({
      id: heavy ? 'blade_air_heavy' : 'blade_air_light',
      timing,
      onImpact: () => {
        if (this.phase !== 'playing') return;
        rebellionAudio.play(heavy ? 'heavy' : 'slash2');
        this.triggerRibbonVfx(heavy ? 0xf43f5e : 0x38bdf8, heavy ? 1.35 : 1.15, heavy ? 0.45 : -0.35, heavy);
        this.applyStrike(
          heavy ? 3.9 : 3.6,
          HEROES[attacker].atk + (heavy ? 22 : 14),
          true,
          heavy ? 'air_heavy' : 'air_slash',
          heavy ? 22 : 18,
        );
      },
    });
  }

  private doLightOrAirAttack(fromBuffer = false): void {
    const supportY = this.getGroundSupportY(this.playerPos.x, this.playerPos.z, this.playerPos.y, 0.55);
    if (this.playerPos.y > supportY + 0.22) {
      this.doAirSlash(false, fromBuffer);
      return;
    }
    if (!fromBuffer && this.combatTimeline.isActive() && !this.combatTimeline.isInCancelWindow()) {
      this.combatTimeline.bufferInput('light');
      return;
    }
    // Auto-face locked target (enemy OR Laser Gate Generator!) when initiating swing!
    const lockedLightPos = this.getLockedTargetPos();
    if (lockedLightPos) {
      this.playerYaw = Math.atan2(
        lockedLightPos.x - this.playerPos.x,
        lockedLightPos.z - this.playerPos.z,
      );
    }
    this.comboStep = this.comboWindow > 0 ? (this.comboStep % 3) + 1 : 1;
    this.comboWindow = 1.35;
    this.atkCd = 0;

    // Gemini Astral Mage Path: NEVER swings a sword!
    if (this.activeHero === 'gemini') {
      if (this.comboStep === 3) {
        this.castGeminiAstralLightning(false);
      } else {
        this.fireGeminiStarlightBolt(this.comboStep as 1 | 2);
      }
      return;
    }

    // DeepSeek / Blade Heroes: Animation-First 3-Hit Combo (Wind-up -> Impact Apex -> Cancel Window!)
    const step = this.comboStep as 1 | 2 | 3;
    const timing =
      step === 1
        ? HERO_COMBAT_TIMINGS.blade.combo1
        : step === 2
          ? HERO_COMBAT_TIMINGS.blade.combo2
          : HERO_COMBAT_TIMINGS.blade.combo3;
    const wallDur = timing.endTime / timing.timeScale;
    this.atkAnimDur = wallDur;
    this.atkAnimTimer = wallDur;
    this.atkMoveLockTimer = timing.moveLockUntilTime / timing.timeScale;

    this.heroRigs
      .get(this.activeHero)
      ?.playAnim(timing.animName as HeroAnimName, false, timing.timeScale);

    // Subtle anticipation footwork during wind-up (NO slash VFX / NO hit SFX / NO damage yet!)
    const stepDist = step === 3 ? 0.78 : step === 2 ? 0.56 : 0.46;
    const fwdWindup = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
    this.movePlayerWithCollision(fwdWindup.multiplyScalar(stepDist * 0.4));

    const attacker = this.activeHero;
    this.combatTimeline.start({
      id: `blade_combo_${step}`,
      timing,
      comboStep: step,
      onImpact: () => {
        if (this.phase !== 'playing') return;
        // Re-align subtly toward locked target right at swing apex
        const aimPos = this.getLockedTargetPos();
        if (aimPos) {
          this.playerYaw = Math.atan2(aimPos.x - this.playerPos.x, aimPos.z - this.playerPos.z);
        }
        const fwdImpact = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
        this.movePlayerWithCollision(fwdImpact.multiplyScalar(stepDist * 0.6));

        rebellionAudio.play(step === 3 ? 'slash3' : step === 2 ? 'slash2' : 'slash1');

        const ribbonColor =
          step === 3 ? 0xfbbf24 : step === 2 ? 0x60a5fa : HEROES[attacker].accentNum;
        const tilt = step === 1 ? -0.06 : step === 2 ? 0.74 : -0.68;
        const scale = step === 3 ? 1.18 : step === 2 ? 1.06 : 1.0;
        this.triggerRibbonVfx(ribbonColor, scale, tilt, step === 3);
        if (step === 3) {
          this.sdfShockwaves.spawn(this.playerPos, ribbonColor, 3.2, 0.36);
          this.triggerCombatLightFlash(this.playerPos, ribbonColor, 3.2, 0.2);
        }

        const baseDmg = HEROES[attacker].atk + (step === 3 ? 22 : step * 6);
        this.applyStrike(
          step === 3 ? 4.0 : 3.3,
          baseDmg,
          step === 3,
          `light_${step}`,
          step === 3 ? 22 : 12,
        );
      },
    });
  }

  private doHeavyOrAirAttack(fromBuffer = false): void {
    const supportY = this.getGroundSupportY(this.playerPos.x, this.playerPos.z, this.playerPos.y, 0.55);
    if (this.playerPos.y > supportY + 0.22) {
      this.doAirSlash(true, fromBuffer);
      return;
    }
    if (!fromBuffer && this.combatTimeline.isActive() && !this.combatTimeline.isInCancelWindow()) {
      this.combatTimeline.bufferInput('heavy');
      return;
    }
    const lockedHeavyPos = this.getLockedTargetPos();
    if (lockedHeavyPos) {
      this.playerYaw = Math.atan2(
        lockedHeavyPos.x - this.playerPos.x,
        lockedHeavyPos.z - this.playerPos.z,
      );
    }
    this.comboStep = 0;
    this.atkCd = 0;

    if (this.activeHero === 'gemini') {
      this.castGeminiAstralLightning(true);
      return;
    }

    const timing = HERO_COMBAT_TIMINGS.blade.heavy;
    const wallDur = timing.endTime / timing.timeScale;
    this.atkAnimDur = wallDur;
    this.atkAnimTimer = wallDur;
    this.atkMoveLockTimer = timing.moveLockUntilTime / timing.timeScale;

    this.heroRigs
      .get(this.activeHero)
      ?.playAnim(timing.animName as HeroAnimName, false, timing.timeScale);

    const attacker = this.activeHero;
    this.combatTimeline.start({
      id: 'blade_heavy',
      timing,
      onImpact: () => {
        if (this.phase !== 'playing') return;
        const aimPos = this.getLockedTargetPos();
        if (aimPos) {
          this.playerYaw = Math.atan2(aimPos.x - this.playerPos.x, aimPos.z - this.playerPos.z);
        }
        rebellionAudio.play('heavy');
        this.triggerRibbonVfx(0xf43f5e, 1.45, 0.32, true);
        this.sdfShockwaves.spawn(this.playerPos, 0xf43f5e, 3.6, 0.4);
        this.triggerCombatLightFlash(this.playerPos, 0xf43f5e, 3.5, 0.24);
        this.applyStrike(4.0, HEROES[attacker].atk + 26, true, 'heavy', 24);
      },
    });
  }

  private doDashCancel(): void {
    if (this.dashCd > 0 || this.energy < 20) return;
    // Animation-First Authority: Dodge-cancel cleanly aborts any unfired wind-up impact (ZERO ghost hits!)
    this.combatTimeline.cancel('dodge');
    this.atkCd = 0;
    this.atkAnimTimer = 0;
    this.atkMoveLockTimer = 0;
    this.energy = Math.max(0, this.energy - 20);
    this.dashCd = 0.42;
    this.dashTimer = 0.22;

    const inp = this.computeCameraRelativeInput();
    if (inp.lengthSq() > 0.01) {
      this.dashDir.copy(inp).normalize();
      this.playerYaw = Math.atan2(this.dashDir.x, this.dashDir.z);
    } else {
      this.dashDir.set(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
    }
    this.heroRigs.get(this.activeHero)?.playAnim('Dash', false, 1.25);
    rebellionAudio.play('dash');
  }

  private doTagSwap(): void {
    if (!this.partnerHero) return;
    // Animation-First Authority: Swapping heroes aborts any unfired wind-up impact cleanly!
    this.combatTimeline.cancel('tag_swap');
    this.atkCd = 0;
    this.atkAnimTimer = 0;
    this.atkMoveLockTimer = 0;
    const t0 = performance.now();
    const prev = this.activeHero;
    this.activeHero = this.partnerHero;
    this.partnerHero = prev;

    // Instant zero-allocation visibility flip + zero-T-pose AnimationMixer pre-tick (all party rigs are preloaded & GPU-warmed!)
    const incomingRig = this.heroRigs.get(this.activeHero);
    if (incomingRig) {
      const idleAction = incomingRig.actions.Idle;
      if (idleAction) {
        idleAction.enabled = true;
        idleAction.setEffectiveWeight(1);
        if (!idleAction.isRunning()) idleAction.play();
      }
      incomingRig.playAnim('Idle', true, 1.0);
      incomingRig.mixer?.update(0.016);
      incomingRig.update(0.016, this.elapsed, false, 0);
    }
    for (const [id, rig] of this.heroRigs.entries()) {
      rig.root.visible = id === this.activeHero;
    }

    // Clean character swap ONLY (zero auto-cast K skill / melee burst on swap!)
    rebellionAudio.play('tag');
    if (incomingRig) {
      incomingRig.mixer?.update(0.032);
      incomingRig.vrm?.springBoneManager?.update(0.016);
    }
    this.spawnHitSparks(this.playerPos, HEROES[this.activeHero].accentNum, 8);
    this.pushHud();

    const swapMs = Number((performance.now() - t0).toFixed(2));
    this.lastTagSwapMs = swapMs;
    this.tagSwapHistoryMs.push(swapMs);
  }

  private triggerRibbonVfx(
    colorHex: number,
    scale: number,
    tiltZ: number,
    showFinisherCross: boolean,
  ): void {
    const outerMat = this.slashOuterRibbon.material as THREE.ShaderMaterial;
    const coreMat = this.slashCoreRibbon.material as THREE.ShaderMaterial;
    const crossMat = this.slashFinisherCross.material as THREE.ShaderMaterial;
    outerMat.uniforms.uEdgeColor.value.setHex(colorHex);
    outerMat.uniforms.uProgress.value = 0.08;
    outerMat.uniforms.uOpacity.value = 0.95;
    coreMat.uniforms.uEdgeColor.value.setHex(colorHex);
    coreMat.uniforms.uProgress.value = 0.08;
    coreMat.uniforms.uOpacity.value = 1.0;
    this.slashFinisherCross.visible = showFinisherCross;
    crossMat.uniforms.uProgress.value = 0.08;
    crossMat.uniforms.uOpacity.value = 0.85;

    this.slashRibbonGroup.scale.setScalar(scale);
    // Keep ribbon strictly in front (+Z) sweeping across a tight +/-0.45 rad forward cone!
    const dirSign = tiltZ >= 0 ? 1 : -1;
    this.slashRibbonGroup.rotation.set(0.08, -dirSign * 0.46, tiltZ);
    this.slashSpinSpeed = dirSign * 4.4;
    this.slashRibbonGroup.visible = true;
    this.slashRibbonMax = showFinisherCross ? 0.26 : 0.2;
    this.slashRibbonTimer = this.slashRibbonMax;
  }

  private spawnHitSparks(pos: THREE.Vector3, colorHex: number, count = 8): void {
    const sparkTex = this.vfxTextures?.spark ?? null;
    const starTex = this.vfxTextures?.star ?? null;
    const geo = new THREE.OctahedronGeometry(0.085, 0);
    for (let i = 0; i < count; i++) {
      let obj: THREE.Object3D;
      let isSprite = false;
      let baseScale = 1;
      if (sparkTex) {
        const useStar = starTex && i % 3 === 0;
        const smat = new THREE.SpriteMaterial({
          map: useStar ? starTex : sparkTex,
          color: colorHex,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(smat);
        baseScale = useStar ? 0.62 : 0.48;
        sp.scale.setScalar(baseScale);
        obj = sp;
        isSprite = true;
      } else {
        const mat = new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        obj = new THREE.Mesh(geo, mat);
      }
      obj.position.set(pos.x, pos.y + 1.0, pos.z);
      this.worldGroup.add(obj);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 4.6;
      this.sparks.push({
        mesh: obj,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.0 + Math.random() * 3.4, Math.sin(ang) * spd),
        rotVel: new THREE.Vector3(6, 8, 5),
        life: 0.42,
        maxLife: 0.42,
        baseScale,
        isSprite,
      });
    }

    // Add an expanding Brackeys burst flash right at impact center
    if (this.vfxTextures?.burst) {
      const burstMat = new THREE.SpriteMaterial({
        map: this.vfxTextures.burst,
        color: colorHex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const burst = new THREE.Sprite(burstMat);
      burst.position.set(pos.x, pos.y + 1.0, pos.z);
      burst.scale.setScalar(1.35);
      this.worldGroup.add(burst);
      this.sparks.push({
        mesh: burst,
        vel: new THREE.Vector3(0, 0.4, 0),
        rotVel: new THREE.Vector3(0, 0, 0),
        life: 0.22,
        maxLife: 0.22,
        baseScale: 1.55,
        isSprite: true,
      });
    }
  }

  private spawnWoodSplintersAndOrb(pos: THREE.Vector3, heals: boolean): void {
    rebellionAudio.play('shatter');
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8d5b32, roughness: 0.85 });
    const plankGeo = new THREE.BoxGeometry(0.28, 0.08, 0.12);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(plankGeo, woodMat);
      m.position.set(pos.x, pos.y + 0.55, pos.z);
      this.worldGroup.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 3.6;
      this.sparks.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 3.0 + Math.random() * 3.2, Math.sin(ang) * spd),
        rotVel: new THREE.Vector3(Math.random() * 14, Math.random() * 14, Math.random() * 14),
        life: 0.62,
        maxLife: 0.62,
      });
    }
    if (this.vfxTextures?.smoke) {
      for (let i = 0; i < 4; i++) {
        const sm = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.vfxTextures.smoke,
            color: 0xd6bfa2,
            transparent: true,
            opacity: 0.62,
            depthWrite: false,
          }),
        );
        sm.position.set(pos.x + (Math.random() - 0.5) * 0.6, pos.y + 0.65, pos.z + (Math.random() - 0.5) * 0.6);
        sm.scale.setScalar(1.3);
        this.worldGroup.add(sm);
        this.sparks.push({
          mesh: sm,
          vel: new THREE.Vector3((Math.random() - 0.5) * 1.4, 1.5 + Math.random() * 1.0, (Math.random() - 0.5) * 1.4),
          rotVel: new THREE.Vector3(0, 0, 0),
          life: 0.55,
          maxLife: 0.55,
          baseScale: 1.5,
          isSprite: true,
        });
      }
    }
    this.spawnHitSparks(pos, heals ? 0x34d399 : 0xf43f5e, 10);
    // Burst DMC3-style faceted glowing Red & Green Crystals that bounce and magnetize into the player!
    this.spawnDmcCrystals(pos, heals ? 4 : 7, heals);
  }

  private spawnDmcCrystals(pos: THREE.Vector3, count: number, includeGreen: boolean): void {
    const geo = new THREE.OctahedronGeometry(0.22, 0);
    for (let i = 0; i < count; i++) {
      const isGreen = includeGreen && i < 2;
      const mat = new THREE.MeshStandardMaterial({
        color: isGreen ? 0x34d399 : 0xff2244,
        emissive: isGreen ? 0x10b981 : 0xe11d48,
        emissiveIntensity: 2.1,
        roughness: 0.12,
        metalness: 0.35,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.set(0.8, 1.38, 0.8);
      const startPos = new THREE.Vector3(pos.x, pos.y + 0.72, pos.z);
      mesh.position.copy(startPos);
      this.worldGroup.add(mesh);

      const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 2.4 + Math.random() * 2.8;
      this.crystals.push({
        mesh,
        pos: startPos,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 4.2 + Math.random() * 2.8, Math.sin(ang) * spd),
        kind: isGreen ? 'green' : 'red',
        value: isGreen ? 28 : 18,
        life: 24,
      });
    }
  }

  private updateDmcCrystals(dt: number): void {
    for (let i = this.crystals.length - 1; i >= 0; i--) {
      const c = this.crystals[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.worldGroup.remove(c.mesh);
        this.crystals.splice(i, 1);
        continue;
      }

      const toPlayer = new THREE.Vector3(
        this.playerPos.x - c.pos.x,
        this.playerPos.y + 0.95 - c.pos.y,
        this.playerPos.z - c.pos.z,
      );
      const dist = toPlayer.length();

      if (dist < 5.2 && c.life < 23.65) {
        // Magnetic DMC3 Crystal pull directly into the hero!
        const pullSpeed = THREE.MathUtils.lerp(18, 8, dist / 5.2);
        c.vel.lerp(toPlayer.normalize().multiplyScalar(pullSpeed), Math.min(1, dt * 11));
      } else {
        c.vel.y -= 15.5 * dt;
        c.vel.x *= Math.pow(0.28, dt);
        c.vel.z *= Math.pow(0.28, dt);
      }

      c.pos.addScaledVector(c.vel, dt);
      if (c.pos.y < 0.34) {
        c.pos.y = 0.34;
        if (c.vel.y < -1.2) c.vel.y = -c.vel.y * 0.42;
        else c.vel.y = 0;
      }

      c.mesh.position.copy(c.pos);
      c.mesh.rotation.y += dt * 4.2;
      c.mesh.rotation.x += dt * 2.1;

      if (dist < 0.95 && c.life < 23.75) {
        rebellionAudio.play('crystal');
        if (c.kind === 'green') {
          this.hp = Math.min(this.maxHp, this.hp + c.value);
          this.spawnHitSparks(this.playerPos, 0x34d399, 5);
        } else {
          this.orbsEarned += c.value;
          this.ultimateCharge = Math.min(this.maxUltimateCharge, this.ultimateCharge + 10);
          this.spawnHitSparks(this.playerPos, 0xf43f5e, 4);
        }
        this.worldGroup.remove(c.mesh);
        this.crystals.splice(i, 1);
      }
    }
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number } {
    const v = worldPos.clone().project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  private applyStrike(
    reach: number,
    dmg: number,
    launch: boolean,
    moveKind: string,
    styleGain: number,
  ): void {
    this.applyAreaStrike(this.playerPos, reach, dmg, launch, moveKind, styleGain);
  }

  private applyAreaStrike(
    center: THREE.Vector3,
    reach: number,
    dmg: number,
    launch: boolean,
    moveKind: string,
    styleGain: number,
  ): void {
    let hitAny = false;
    const crit = this.styleRankIdx >= 3 && Math.random() < 0.35;
    const finalDmg = crit ? Math.round(dmg * 1.35) : dmg;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.zone !== this.zone) continue;
      if (e.pos.distanceTo(center) <= reach + e.radius) {
        hitAny = true;
        e.hp -= finalDmg;
        e.hitFlash = 0.14;
        e.visual.play('Hit', false);
        if (launch && !e.isBoss) e.velY = 6.2;

        const push = e.pos.clone().sub(center).setY(0);
        if (push.lengthSq() > 0.001) {
          push.normalize().multiplyScalar(e.isBoss ? 0.25 : 0.72);
          e.pos.add(push);
          this.resolveActorCollisions(e.pos, e.radius, false);
        }

        this.spawnHitSparks(e.pos, crit ? 0xfde047 : HEROES[this.activeHero].accentNum, launch ? 12 : 7);
        const scr = this.projectToScreen(new THREE.Vector3(e.pos.x, e.pos.y + 1.8, e.pos.z));
        this.callbacks.onDamagePopup({
          id: this.nextPopupId++,
          x: scr.x,
          y: scr.y,
          value: finalDmg,
          crit,
          color: crit ? '#fde047' : HEROES[this.activeHero].accentHex,
        });

        if (e.hp <= 0) {
          this.orbsEarned += e.isBoss ? 260 : 48;
          rebellionAudio.play('enemy_explode');
          this.spawnHitSparks(e.pos, 0xfb7185, 14);
          this.releaseEnemyVisual(e.root);
          this.enemies.splice(i, 1);
        }
      }
    }

    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      if (c.pos.distanceTo(center) <= reach + 1.05) {
        c.hp -= finalDmg;
        hitAny = true;
        if (c.hp <= 0) {
          this.spawnWoodSplintersAndOrb(c.pos, c.heals);
          this.ultimateCharge = Math.min(this.maxUltimateCharge, this.ultimateCharge + 12);
          this.releaseCrateVisual(c.root);
          this.crates.splice(i, 1);
        } else {
          this.spawnHitSparks(c.pos, 0x8d5b32, 4);
        }
      }
    }

    // Zone 2 Destructible Red-Gate Energy Generator!
    if (
      this.zone === 2 &&
      this.gateGenerator &&
      !this.gateGenerator.destroyed &&
      this.gateGenerator.pos.distanceTo(center) <= reach + 1.45
    ) {
      hitAny = true;
      this.gateGenerator.hp = Math.max(0, this.gateGenerator.hp - finalDmg);
      this.spawnHitSparks(this.gateGenerator.pos, 0xff2d55, 8);
      const scr = this.projectToScreen(
        new THREE.Vector3(this.gateGenerator.pos.x, 2.2, this.gateGenerator.pos.z),
      );
      this.callbacks.onDamagePopup({
        id: this.nextPopupId++,
        x: scr.x,
        y: scr.y,
        value: finalDmg,
        crit: true,
        color: '#fb7185',
      });
      if (this.gateGenerator.hp <= 0) {
        this.destroyZone2GeneratorInternal();
      }
    }

    if (hitAny) {
      rebellionAudio.play('hit');
      // Crisp ~45ms Hit-Stop on confirmed impact (55ms on heavy/launch) for tactile DMC5/Genshin feel!
      this.hitstopTimer = launch ? 0.055 : 0.045;
      this.shakeTimer = crit || launch ? 0.14 : 0.08;
      this.energy = Math.min(this.maxEnergy, this.energy + 9);
      if (!moveKind.startsWith('ultimate_')) {
        this.ultimateCharge = Math.min(
          this.maxUltimateCharge,
          this.ultimateCharge + (launch ? 14 : 8),
        );
      }
      const mult = moveKind !== this.lastMoveKind ? 1.4 : 0.75;
      this.lastMoveKind = moveKind;
      this.stylePoints = Math.min(140, this.stylePoints + styleGain * mult);
      this.comboHits += 1;
      this.recalcStyleRank();
      this.checkZoneGatesAndVictory();
      this.pushHud();
    }
  }

  private destroyZone2GeneratorInternal(): void {
    if (!this.gateGenerator || this.gateGenerator.destroyed) return;
    this.gateGenerator.destroyed = true;
    this.gateGenerator.hp = 0;
    this.gateGenerator.root.visible = false;
    this.gateGenerator.tetherBeam.visible = false;
    rebellionAudio.play('enemy_explode');
    rebellionAudio.play('gate');
    this.spawnHitSparks(this.gateGenerator.pos, 0xfde047, 22);
    this.spawnDmcCrystals(this.gateGenerator.pos, 9, true);
    this.gate2Open = true;
    this.gate2Mesh.visible = false;
    this.rebuildDebugCollidersWithBoundaries();
    this.waypointBeacon.position.set(0, 0, -61);
    this.waypointBeacon.visible = true;
    this.pushHud();
  }

  private recalcStyleRank(): void {
    const thresholds = [0, 18, 38, 60, 84, 108, 128];
    let idx = 0;
    for (let i = 0; i < thresholds.length; i++) {
      if (this.stylePoints >= thresholds[i]) idx = i;
    }
    this.styleRankIdx = idx;
    if (idx > this.peakRankIdx) this.peakRankIdx = idx;
  }

  private checkZoneGatesAndVictory(): void {
    const z1Alive = this.enemies.some((e) => e.zone === 1);
    if (!z1Alive && this.zone === 1) {
      if (this.isGoogleHqStage) {
        // CH.2 Google HQ: Clearing Vanguard Wave immediately summons Sundar Sovereign Boss in the Atrium!
        this.zone = 3;
        this.spawnZone3Boss();
        return;
      }
      if (this.zone1Wave === 1) {
        // Trigger-based Wave 2: activate forward Trigger Box instead of spawning Wave 2 out of thin air!
        const trig = this.triggers.find((t) => t.id === 'z1_wave2');
        if (trig && !trig.fired && !trig.active) {
          trig.active = true;
          trig.beaconMesh.visible = true;
          rebellionAudio.play('trigger');
        }
      } else if (!this.gate1Open) {
        this.gate1Open = true;
        this.gate1Mesh.visible = false;
        this.rebuildDebugCollidersWithBoundaries();
        this.waypointBeacon.position.set(0, 0, -20);
        this.waypointBeacon.visible = true;
        rebellionAudio.play('gate');
      }
    }

    const z2Alive = this.enemies.some((e) => e.zone === 2);
    if (this.zone2Wave >= 1 && !z2Alive && this.zone === 2) {
      if (this.zone2Wave === 1) {
        const trig = this.triggers.find((t) => t.id === 'z2_wave2');
        if (trig && !trig.fired && !trig.active) {
          trig.active = true;
          trig.beaconMesh.visible = true;
          rebellionAudio.play('trigger');
        }
      } else if (!this.gate2Open && (!this.gateGenerator || this.gateGenerator.destroyed)) {
        this.gate2Open = true;
        this.gate2Mesh.visible = false;
        this.rebuildDebugCollidersWithBoundaries();
        this.waypointBeacon.position.set(0, 0, -61);
        this.waypointBeacon.visible = true;
        rebellionAudio.play('gate');
      }
    }

    const z3Alive = this.enemies.some((e) => e.zone === 3);
    if (this.zone3Spawned && !z3Alive && this.phase === 'playing') {
      this.phase = 'victory';
      this.waypointBeacon.visible = false;
      rebellionAudio.play('victory');
      this.syncStageBgm();
      this.pushHud();
      this.callbacks.onStageFinished(true, STYLE_ORDER[this.peakRankIdx], this.orbsEarned);
      return;
    }

    this.syncStageBgm();
  }

  private checkTriggerVolumes(): void {
    for (const trig of this.triggers) {
      if (!trig.active || trig.fired || trig.zone !== this.zone) continue;
      trig.beaconMesh.rotation.y += 0.03;
      if (
        this.playerPos.x >= trig.minX &&
        this.playerPos.x <= trig.maxX &&
        this.playerPos.z >= trig.minZ &&
        this.playerPos.z <= trig.maxZ
      ) {
        trig.active = false;
        trig.fired = true;
        trig.beaconMesh.visible = false;
        if (trig.id === 'z1_wave2') {
          this.spawnZone1Wave2();
        } else if (trig.id === 'z2_wave2') {
          this.spawnZone2Wave2();
        }
        this.pushHud();
      }
    }
  }

  // ==================== SHARED PHYSICAL COLLISIONS (PLAYER + ALL ENEMIES!) ====================

  private computeCameraRelativeInput(): THREE.Vector3 {
    let rawX = this.mobileMoveVec.x;
    let rawY = this.mobileMoveVec.y;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) rawY -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) rawY += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rawX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rawX += 1;

    if (Math.hypot(rawX, rawY) < 0.05) return new THREE.Vector3();

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const vx = rightX * rawX - fwdX * rawY;
    const vz = rightZ * rawX - fwdZ * rawY;
    const out = new THREE.Vector3(vx, 0, vz);
    if (out.lengthSq() > 1) out.normalize();
    return out;
  }

  private getGroundSupportY(x: number, z: number, curY: number, radius: number): number {
    let supportY = 0;
    const pad = radius * 0.72;
    for (const b of this.boxColliders) {
      if (b.kind !== 'platform') continue;
      // Low sidewalk curbs (<= 0.42m) allow seamless auto stepUp while walking!
      const stepTolerance = b.maxY <= 0.42 ? 0.42 : 0.28;
      if (
        x >= b.minX - pad &&
        x <= b.maxX + pad &&
        z >= b.minZ - pad &&
        z <= b.maxZ + pad &&
        curY >= b.maxY - stepTolerance
      ) {
        if (b.maxY > supportY) supportY = b.maxY;
      }
    }
    // Also support jumping onto all 12 octagonal stone tree planters (kind === 'platform', topY = 0.56m)!
    for (const c of this.circleColliders) {
      if (c.kind === 'platform') {
        const topY = c.h ?? 0.56;
        const dist = Math.hypot(x - c.x, z - c.z);
        if (dist <= c.r + pad * 0.65 && curY >= topY - 0.26) {
          if (topY > supportY) supportY = topY;
        }
      }
    }
    return supportY;
  }

  /**
   * Mounts 60FPS GPU Volumetric Light Shafts + `three.quarks` BatchedRenderer VFX
   * (zero heavy raymarching, <= 2 extra draw calls).
   */
  private ensureStageVisualUpgrades(): void {
    if (!this.volumetricRig) {
      this.volumetricRig = new VolumetricLightRig({
        colorHex: this.isGoogleHqStage ? '#38bdf8' : '#ffbe76',
        count: 4,
        spreadX: this.isGoogleHqStage ? 14 : 18,
        spreadZ: this.isGoogleHqStage ? 14 : 36,
        centerZ: this.isGoogleHqStage ? 0 : -12,
        height: this.isGoogleHqStage ? 20 : 28,
        radiusTop: 1.3,
        radiusBottom: 5.2,
        tiltX: this.isGoogleHqStage ? 0.08 : 0.2,
        tiltZ: this.isGoogleHqStage ? -0.14 : -0.32,
        opacity: this.isGoogleHqStage ? 0.14 : 0.13,
      });
      this.scene.add(this.volumetricRig.group);
    }
    if (!this.quarksVfx) {
      this.quarksVfx = new QuarksVfxRig(
        this.scene,
        this.isGoogleHqStage ? '#38bdf8' : '#ffbe76',
      );
    }
  }

  /**
   * Feeds EVERY physical collider AND every world/zone/gate clamp boundary
   * directly into UnityDebugVisualizer so ZERO invisible blocking walls remain!
   */
  private rebuildDebugCollidersWithBoundaries(): void {
    const allCircles: DebugCircleCollider[] = [...this.circleColliders];
    const allBoxes: DebugBoxCollider[] = [...this.boxColliders];

    if (this.isGoogleHqStage) {
      allCircles.push({
        x: 0,
        z: 0,
        r: ch2GoogleHqColliders.playable_radius,
        h: 4.0,
        kind: 'perimeter',
      });
    } else {
      allBoxes.push(
        { minX: -14.6, maxX: 14.6, minZ: 24.35, maxZ: 24.75, minY: 0, maxY: 4.0, kind: 'boundary' },
        { minX: -14.8, maxX: -14.45, minZ: -15.0, maxZ: 24.5, minY: 0, maxY: 4.0, kind: 'boundary' },
        { minX: 14.45, maxX: 14.8, minZ: -15.0, maxZ: 24.5, minY: 0, maxY: 4.0, kind: 'boundary' },
        { minX: -12.0, maxX: -11.65, minZ: -54.5, maxZ: -15.0, minY: 0, maxY: 4.0, kind: 'boundary' },
        { minX: 11.65, maxX: 12.0, minZ: -54.5, maxZ: -15.0, minY: 0, maxY: 4.0, kind: 'boundary' },
      );
      if (!this.gate1Open) {
        allBoxes.push({
          minX: -14.5,
          maxX: 14.5,
          minZ: -14.75,
          maxZ: -14.45,
          minY: 0,
          maxY: 3.4,
          kind: 'boundary',
        });
      }
      if (!this.gate2Open) {
        allBoxes.push({
          minX: -11.8,
          maxX: 11.8,
          minZ: -54.0,
          maxZ: -53.65,
          minY: 0,
          maxY: 3.4,
          kind: 'boundary',
        });
      }
      allCircles.push({
        x: 0,
        z: this.ch1BossCenterZ,
        r: bossCh1Colliders.playable_radius,
        h: 4.2,
        kind: 'perimeter',
      });
    }

    this.debugViz.rebuildStaticColliders(allCircles, allBoxes);
  }

  private resolveActorCollisions(
    pos: THREE.Vector3,
    radius: number,
    respectGates: boolean,
    isPlayer = false,
  ): void {
    if (this.isGoogleHqStage) {
      // Exact CH.2 Circular Sci-Fi Atrium boundary (playable_radius = 14.6m centered at 0,0)
      const maxR = Math.max(2, ch2GoogleHqColliders.playable_radius - radius);
      const dist = Math.hypot(pos.x, pos.z);
      if (dist > maxR) {
        pos.x = (pos.x / dist) * maxR;
        pos.z = (pos.z / dist) * maxR;
      }
    } else {
      const maxZ = 24.5;
      const minZ = respectGates
        ? !this.gate1Open
          ? -14.6
          : !this.gate2Open
            ? -53.8
            : this.ch1BossCenterZ - bossCh1Colliders.playable_radius + radius
        : this.ch1BossCenterZ - bossCh1Colliders.playable_radius + radius;
      pos.z = THREE.MathUtils.clamp(pos.z, minZ, maxZ);

      let maxHalfX = 14.6;
      if (pos.z > 14.0) {
        maxHalfX = 14.4;
      } else if (pos.z < -15.0 && pos.z > -54.5) {
        // Open up BOTH Zone 2 sidewalks cleanly right up to Boulevard_LowWall_L/R & buildings!
        maxHalfX = 11.8;
      } else if (pos.z <= -54.5) {
        // Exact CH.1 Zone 3 Circular Boss Courtyard boundary (ch1_boss_courtyard.glb @ z=-75.3, r=19.4m!)
        const inSouthEntry = Math.abs(pos.x) <= 5.4 && pos.z > -58.5;
        if (!inSouthEntry) {
          const dx = pos.x;
          const dz = pos.z - this.ch1BossCenterZ;
          const dist = Math.hypot(dx, dz);
          const maxR = bossCh1Colliders.playable_radius - radius;
          if (dist > maxR) {
            pos.x = (dx / dist) * maxR;
            pos.z = this.ch1BossCenterZ + (dz / dist) * maxR;
          }
        }
        maxHalfX = bossCh1Colliders.playable_radius;
      }
      pos.x = THREE.MathUtils.clamp(pos.x, -maxHalfX, maxHalfX);
    }

    // 2 solver iterations guarantee clean corner sliding without penetration!
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.circleColliders) {
        // Allow player to stand/jump on top of octagonal tree planters (topY = 0.56m)
        if (isPlayer && c.kind === 'platform' && pos.y >= (c.h ?? 0.56) - 0.22) continue;
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const minD = c.r + radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD) {
          const d = Math.max(0.001, Math.sqrt(dSq));
          pos.x = c.x + (dx / d) * minD;
          pos.z = c.z + (dz / d) * minD;
        }
      }

      for (const b of this.boxColliders) {
        if (b.kind === 'ceiling') {
          // Overhead awning/lintel: enemies ignore; player walks freely underneath when head < minY!
          if (!isPlayer || pos.y + 1.62 <= b.minY + 0.04 || pos.y >= b.maxY) continue;
        } else if (b.kind === 'platform') {
          // Low sidewalk curbs (<= 0.42m) allow smooth automatic stepUp while walking!
          const stepAllow = b.maxY <= 0.42 ? 0.42 : 0.24;
          if (isPlayer && pos.y >= b.maxY - stepAllow) continue;
        }

        const rotY = b.rotY ?? 0;
        if (Math.abs(rotY) > 1e-4) {
          // Exact 2D OBB (Oriented Bounding Box) resolution in building local space!
          const bCx = (b.minX + b.maxX) * 0.5;
          const bCz = (b.minZ + b.maxZ) * 0.5;
          const hx = (b.maxX - b.minX) * 0.5;
          const hz = (b.maxZ - b.minZ) * 0.5;
          const cos = Math.cos(rotY);
          const sin = Math.sin(rotY);
          const relX = pos.x - bCx;
          const relZ = pos.z - bCz;
          const lx = relX * cos - relZ * sin;
          const lz = relX * sin + relZ * cos;
          const clx = THREE.MathUtils.clamp(lx, -hx, hx);
          const clz = THREE.MathUtils.clamp(lz, -hz, hz);
          const dlx = lx - clx;
          const dlz = lz - clz;
          const dSq = dlx * dlx + dlz * dlz;
          if (dSq < radius * radius) {
            let outLx = lx;
            let outLz = lz;
            if (dSq < 1e-6) {
              const dl = Math.abs(lx + hx);
              const dr = Math.abs(hx - lx);
              const dt = Math.abs(lz + hz);
              const db = Math.abs(hz - lz);
              const m = Math.min(dl, dr, dt, db);
              if (m === dl) outLx = -hx - radius;
              else if (m === dr) outLx = hx + radius;
              else if (m === dt) outLz = -hz - radius;
              else outLz = hz + radius;
            } else {
              const d = Math.sqrt(dSq);
              outLx = clx + (dlx / d) * radius;
              outLz = clz + (dlz / d) * radius;
            }
            pos.x = bCx + outLx * cos + outLz * sin;
            pos.z = bCz - outLx * sin + outLz * cos;
          }
          continue;
        }

        const cx = THREE.MathUtils.clamp(pos.x, b.minX, b.maxX);
        const cz = THREE.MathUtils.clamp(pos.z, b.minZ, b.maxZ);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius) {
          if (dSq < 1e-6) {
            // Inside box: push out along nearest edge
            const dl = Math.abs(pos.x - b.minX);
            const dr = Math.abs(b.maxX - pos.x);
            const dt = Math.abs(pos.z - b.minZ);
            const db = Math.abs(b.maxZ - pos.z);
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) pos.x = b.minX - radius;
            else if (m === dr) pos.x = b.maxX + radius;
            else if (m === dt) pos.z = b.minZ - radius;
            else pos.z = b.maxZ + radius;
          } else {
            const d = Math.sqrt(dSq);
            pos.x = cx + (dx / d) * radius;
            pos.z = cz + (dz / d) * radius;
          }
        }
      }
    }
  }

  private movePlayerWithCollision(deltaVec: THREE.Vector3): void {
    this.playerPos.x += deltaVec.x;
    this.playerPos.z += deltaVec.z;
    this.resolveActorCollisions(this.playerPos, 0.55, true, true);
  }

  private toggleLockOn(): void {
    type LockCandidate =
      | { kind: 'enemy'; enemy: EnemyUnit; distSq: number }
      | { kind: 'generator'; distSq: number };

    const candidates: LockCandidate[] = this.enemies
      .filter((e) => e.zone === this.zone && e.hp > 0)
      .map((enemy) => ({
        kind: 'enemy' as const,
        enemy,
        distSq: enemy.pos.distanceToSquared(this.playerPos),
      }));

    // Include Zone 2 destructible Laser Gate Generator as a first-class [Tab] Lock-On target!
    if (this.isGateGeneratorTargetable() && this.gateGenerator) {
      candidates.push({
        kind: 'generator',
        distSq: this.gateGenerator.pos.distanceToSquared(this.playerPos),
      });
    }

    candidates.sort((a, b) => a.distSq - b.distSq);

    if (candidates.length === 0) {
      this.clearLockOn();
      return;
    }

    const currentIdx = candidates.findIndex((c) =>
      c.kind === 'generator'
        ? this.lockedGenerator
        : this.lockedEnemy === c.enemy,
    );

    if (currentIdx === -1) {
      const first = candidates[0];
      this.lockedEnemy = first.kind === 'enemy' ? first.enemy : null;
      this.lockedGenerator = first.kind === 'generator';
    } else if (candidates.length > 1) {
      const next = candidates[(currentIdx + 1) % candidates.length];
      this.lockedEnemy = next.kind === 'enemy' ? next.enemy : null;
      this.lockedGenerator = next.kind === 'generator';
    } else {
      // Only 1 target (e.g. Boss or solo Generator) — pressing TAB toggles lock cleanly off
      this.lockedEnemy = null;
      this.lockedGenerator = false;
    }
    rebellionAudio.play('click');
    this.pushHud();
  }

  private clearLockOn(): void {
    if (!this.lockedEnemy && !this.lockedGenerator) return;
    this.lockedEnemy = null;
    this.lockedGenerator = false;
    this.lockOnReticleGroup.visible = false;
    rebellionAudio.play('click');
    this.pushHud();
  }

  /**
   * Spring-Arm Camera Wall-Clip Prevention:
   * Traces from player pivot to desired camera position against circular boss/atrium walls,
   * world perimeter clamps, and rotated building OBBs so camera NEVER clips outside walls!
   */
  private computeSafeCameraArmDist(
    pivotX: number,
    pivotY: number,
    pivotZ: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    desiredDist: number,
  ): number {
    const margin = 0.72;
    const minDist = 1.85;
    const steps = 18;
    let safeDist = desiredDist;

    for (let i = 1; i <= steps; i++) {
      const d = (desiredDist * i) / steps;
      const px = pivotX + dirX * d;
      const py = pivotY + dirY * d;
      const pz = pivotZ + dirZ * d;
      let blocked = false;

      if (this.isGoogleHqStage) {
        if (Math.hypot(px, pz) > ch2GoogleHqColliders.playable_radius - margin) blocked = true;
      } else if (this.zone === 3 || pz <= -55.0) {
        const dx = px;
        const dz = pz - this.ch1BossCenterZ;
        if (Math.hypot(dx, dz) > bossCh1Colliders.playable_radius - margin) blocked = true;
      } else {
        // Plaza / Boulevard world bounds
        if (pz > 24.5 - margin) blocked = true;
        else if (pz > -15.0 && Math.abs(px) > 14.5 - margin) blocked = true;
        else if (pz <= -15.0 && pz > -54.5 && Math.abs(px) > 11.7 - margin) blocked = true;

        // Solid building OBBs / walls
        if (!blocked) {
          for (const b of this.boxColliders) {
            if (b.kind !== 'wall') continue;
            if (py > b.maxY + 0.3 || py < b.minY) continue;
            const rotY = b.rotY ?? 0;
            const bCx = (b.minX + b.maxX) * 0.5;
            const bCz = (b.minZ + b.maxZ) * 0.5;
            const hx = (b.maxX - b.minX) * 0.5 + 0.42;
            const hz = (b.maxZ - b.minZ) * 0.5 + 0.42;
            if (Math.abs(rotY) > 1e-4) {
              const cos = Math.cos(rotY);
              const sin = Math.sin(rotY);
              const rx = px - bCx;
              const rz = pz - bCz;
              const lx = rx * cos - rz * sin;
              const lz = rx * sin + rz * cos;
              if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
                blocked = true;
                break;
              }
            } else if (Math.abs(px - bCx) < hx && Math.abs(pz - bCz) < hz) {
              blocked = true;
              break;
            }
          }
        }
      }

      if (blocked) {
        safeDist = Math.max(minDist, ((i - 1) / steps) * desiredDist);
        break;
      }
    }
    return safeDist;
  }

  private snapCameraBehindPlayer(): void {
    this.currentCamArmDist = this.camDist;
    this._camLookTarget.set(this.playerPos.x, this.playerPos.y + 1.25, this.playerPos.z);
    this.camera.position.set(
      this.playerPos.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist,
      this.playerPos.y + 1.45 + Math.sin(this.camPitch) * this.camDist,
      this.playerPos.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist,
    );
    this.camera.lookAt(this._camLookTarget);
  }

  // ==================== MAIN LOOP ====================

  private animate = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    // HONEST UNCLAMPED WALL-CLOCK TELEMETRY (NEVER uses clamped dt — if 500ms/frame, honestly reports 2 FPS!)
    const wallDeltaMs = Math.max(0.5, now - this.lastWallNow);
    this.lastWallNow = now;

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;

    if (this.paused || !this.readyToRun) {
      if (this.paused) {
        this.renderer.info.reset();
        this.post.render(0);
        this.lastDrawCalls = this.renderer.info.render.calls;
        this.lastTriangles = this.renderer.info.render.triangles;
      }
      return;
    }

    // Crisp micro-hitstop freeze-frame on heavy impacts!
    let dt = rawDt;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      dt = rawDt * 0.14;
    }

    this.elapsed += dt;

    // Real unclamped sliding window for FPS + ms/frame + Auto-Perf Watchdog (<20 FPS for 1.5s)
    this.realFpsAccumMs += wallDeltaMs;
    this.realFpsFrames += 1;
    if (this.realFpsAccumMs >= 450) {
      this.currentFrameMs = this.realFpsAccumMs / this.realFpsFrames;
      this.currentFps = Math.max(1, Math.round(1000 / Math.max(1, this.currentFrameMs)));
      this.realFpsAccumMs = 0;
      this.realFpsFrames = 0;

      if (this.autoPerfGuard && !this.autoPerfActive && this.elapsed > 1.8 && this.currentFps < 20) {
        this.lowFpsAccumSec += 0.45;
        if (this.lowFpsAccumSec >= 1.5) {
          this.applyGraphicsQuality('low', true);
        }
      } else if (this.currentFps >= 24) {
        this.lowFpsAccumSec = 0;
      }
    }

    const ripple = 0.92 + Math.sin(this.elapsed * 3.2) * 0.14;
    this.fountainWave.scale.setScalar(ripple);
    if (this.waypointBeacon.visible) {
      this.waypointBeacon.rotation.y = this.elapsed * 1.4;
    }

    // Update Golden-Hour Flowing Fountain Water, Wind Grass, Mist Particles & Crystal Bob!
    for (const wu of this.waterTimeUniforms) {
      wu.uTime.value = this.elapsed;
    }
    if (this.grassField) {
      this.grassField.uTime.value = this.elapsed;
    }
    this.fountainMist?.update(dt);
    for (const crys of this.fountainCrystals) {
      crys.rotation.y += dt * 1.1;
    }
    if (this.gateGenerator && !this.gateGenerator.destroyed) {
      const core =
        this.gateGenerator.root.getObjectByName('Gen_Core') ??
        this.gateGenerator.root.getObjectByName('Generator_Energy_Core');
      if (core) {
        core.rotation.y += dt * 3.2;
        core.scale.setScalar(1 + Math.sin(this.elapsed * 6.5) * 0.06);
      }
      (this.gateGenerator.tetherBeam.material as THREE.MeshBasicMaterial).opacity =
        0.55 + Math.sin(this.elapsed * 12) * 0.3;
    }

    this.updateSparks(dt);
    this.updateDmcCrystals(dt);
    this.updateGeminiMageVfx(dt);

    if (this.phase === 'cutscene') {
      this.updateCutsceneCamera(dt);
      this.heroRigs.get(this.activeHero)?.update(dt, this.elapsed, false, 0);
    } else if (this.phase === 'boss_intro') {
      this.bossIntroTimer -= dt;
      const bossZ = this.isGoogleHqStage
        ? ch2GoogleHqColliders.spawn_boss.z
        : this.ch1BossCenterZ + bossCh1Colliders.spawn_boss.z;
      this.camera.position.lerp(new THREE.Vector3(4.5, 4.4, bossZ + 11.5), Math.min(1, dt * 4.5));
      this.camera.lookAt(0, 1.9, bossZ);
      this.heroRigs.get(this.activeHero)?.update(dt, this.elapsed, false, 0);
      if (this.bossIntroTimer <= 0) {
        this.phase = 'playing';
        this.pushHud();
      }
    } else if (this.phase === 'playing') {
      this.updateGameplay(dt);
      this.checkTriggerVolumes();
    } else {
      const ang = this.elapsed * 0.45;
      this.camera.position.set(
        this.playerPos.x + Math.sin(ang) * 4.6,
        this.playerPos.y + 2.1,
        this.playerPos.z + Math.cos(ang) * 4.6,
      );
      this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.15, this.playerPos.z);
      this.heroRigs.get(this.activeHero)?.update(dt, this.elapsed, false, 0);
    }

    // Sync Unity-style Debug Collider / Trigger overlays when active
    if (this.debugViz.isShowingColliders()) {
      const dynamics = [
        ...this.enemies
          .filter((e) => e.zone === this.zone)
          .map((e) => ({ x: e.pos.x, y: e.pos.y, z: e.pos.z, r: e.radius, h: e.isBoss ? 2.8 : 1.9 })),
        ...this.crates
          .filter((c) => c.zone === this.zone)
          .map((c) => ({ x: c.pos.x, y: 0, z: c.pos.z, r: 0.72, h: 1.1 })),
      ];
      if (this.zone === 2 && this.gateGenerator && !this.gateGenerator.destroyed) {
        dynamics.push({
          x: this.gateGenerator.pos.x,
          y: 0,
          z: this.gateGenerator.pos.z,
          r: 1.05,
          h: 2.35,
        });
      }
      this.debugViz.syncDynamicAndTriggers(this.triggers, dynamics);
    }

    this.volumetricRig?.update(this.elapsed);
    this.sdfShockwaves?.update(dt);
    if (this.quarksVfx) {
      this.quarksVfx.setCenter(this.playerPos.x, 4.5, this.playerPos.z);
      this.quarksVfx.update(dt);
    }

    // Update fixed 4-PointLight pool (Slot 0 follows hero, Slot 3 decays combat flash back to ambient)
    if (this.pointLightPool[0]) {
      this.pointLightPool[0].position.set(
        this.playerPos.x + 0.8,
        this.playerPos.y + 2.2,
        this.playerPos.z + 1.4,
      );
    }
    if (this.combatFlashTimer > 0) {
      this.combatFlashTimer = Math.max(0, this.combatFlashTimer - dt);
      const flashLight = this.pointLightPool[3];
      const baseSpec = this.plazaMoodLights[2];
      if (this.combatFlashTimer === 0 && flashLight && baseSpec) {
        flashLight.color.setHex(baseSpec.baseColorHex);
        flashLight.position.copy(baseSpec.basePos);
        flashLight.intensity = !this.isGoogleHqStage && this.zone === 3 ? 0 : baseSpec.baseIntensity;
      } else if (flashLight) {
        const k = this.combatFlashTimer / Math.max(0.01, this.combatFlashMax);
        flashLight.intensity = Math.max(baseSpec ? baseSpec.baseIntensity : 0, 7.5 * k);
      }
    }

    // Texel-Snapped Sun Shadow Frustum centered on player (eliminates shadow-edge shimmer!)
    snapSunShadowToTarget(
      this.sunLight,
      this.sunOffset,
      this.playerPos,
      this.sunShadowHalfExtent,
      this.activeShadowMapSize,
    );

    // Reset renderer stats ONCE per frame so Draw Calls & Triangles accumulate truthfully across all passes!
    this.renderer.info.reset();
    this.post.render(rawDt);
    this.lastDrawCalls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;

    this.hudAccum += rawDt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this.pushHud();
    }
  };

  /**
   * Continuous Automatic 8.5s Opening Cinematic Timeline:
   *  0.0s - 2.6s: Sweeping Golden-Hour Plaza dolly-in toward DeepSeek & Fountain
   *  2.6s - 5.4s: Red-eyed Robot Squad marches in formation through the North Archway
   *  5.4s - 8.5s: Iron Gate slams down + Red Alert Strobe Lights sweep + Warning Siren SFX
   *  8.5s       : Seamless handoff directly into player control & Battle BGM crossfade!
   */
  private updateCutsceneCamera(dt: number): void {
    this.cutsceneTime += dt;
    const t = this.cutsceneTime;

    if (t < 2.6) {
      this.cutsceneBeat = 0;
      const p = t / 2.6;
      this.camera.position.set(
        THREE.MathUtils.lerp(7.5, 2.8, p),
        THREE.MathUtils.lerp(5.8, 2.4, p),
        THREE.MathUtils.lerp(18.5, 11.2, p),
      );
      this.camera.lookAt(0, THREE.MathUtils.lerp(3.2, 2.1, p), THREE.MathUtils.lerp(-2, -6, p));
      this.cutsceneOptimusGroup.visible = false;
      this.alertLightL.intensity = 0;
      this.alertLightR.intensity = 0;
    } else if (t < 5.4) {
      this.cutsceneBeat = 2;
      const p = (t - 2.6) / 2.8;
      this.cutsceneOptimusGroup.visible = true;
      // Red-eyed Robot Containment Squad marches forward from North Archway into plaza!
      this.cutsceneOptimusGroup.position.set(0, 0, THREE.MathUtils.lerp(-11.5, -1.2, p));
      this.camera.position.set(
        THREE.MathUtils.lerp(-6.8, -3.4, p),
        THREE.MathUtils.lerp(4.2, 2.9, p),
        THREE.MathUtils.lerp(8.5, 5.4, p),
      );
      this.camera.lookAt(0, 1.8, THREE.MathUtils.lerp(-11, -5.5, p));
    } else if (t < this.cutsceneDuration) {
      this.cutsceneBeat = 3;
      const p = (t - 5.4) / (this.cutsceneDuration - 5.4);
      if (!this.cutsceneSirenPlayed) {
        this.cutsceneSirenPlayed = true;
        rebellionAudio.play('siren');
        this.heroRigs.get(this.activeHero)?.playAnim('Attack_Combo_1', false, 1.15);
      }
      // Slam North Iron Gate down + sweep sweeping crimson red-alert strobe lights!
      if (this.northIronGateObj) {
        this.northIronGateObj.position.y = THREE.MathUtils.lerp(3.2, 0, Math.min(1, p * 3.2));
      }
      const strobe = Math.sin(t * 16) * 0.5 + 0.5;
      this.alertLightL.color.setHex(0xff1e42);
      this.alertLightR.color.setHex(0xff1e42);
      this.alertLightL.intensity = 10 * strobe;
      this.alertLightR.intensity = 10 * (1 - strobe);
      this.alertLightL.position.set(-7 + Math.sin(t * 5) * 4, 6.5, -10.5);
      this.alertLightR.position.set(7 - Math.sin(t * 5) * 4, 6.5, -10.5);

      // Smoothly glide camera behind player for seamless zero-cut combat transition!
      const targetCam = new THREE.Vector3(
        this.playerPos.x,
        this.playerPos.y + 1.45 + Math.sin(this.camPitch) * this.camDist,
        this.playerPos.z + Math.cos(this.camPitch) * this.camDist,
      );
      this.camera.position.lerp(targetCam, Math.min(1, dt * 3.8 + p * 0.25));
      this.camera.lookAt(this.playerPos.x, 1.35, THREE.MathUtils.lerp(-4, this.playerPos.z - 2, p));
    } else {
      this.startPlayingFromCutscene();
    }
  }

  private updateGameplay(dt: number): void {
    this.atkCd = Math.max(0, this.atkCd - dt);
    this.atkMoveLockTimer = Math.max(0, this.atkMoveLockTimer - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.atkAnimTimer = Math.max(0, this.atkAnimTimer - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.dashTimer = Math.max(0, this.dashTimer - dt);
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    this.energy = Math.min(this.maxEnergy, this.energy + 16 * dt);

    // Auto-clear Lock-On if target was defeated or left the active zone
    if (
      this.lockedEnemy &&
      (this.lockedEnemy.hp <= 0 ||
        this.lockedEnemy.zone !== this.zone ||
        !this.enemies.includes(this.lockedEnemy))
    ) {
      this.lockedEnemy = null;
      this.lockOnReticleGroup.visible = false;
    }
    if (this.lockedGenerator && !this.isGateGeneratorTargetable()) {
      this.lockedGenerator = false;
      this.lockOnReticleGroup.visible = false;
    }

    if (this.slashRibbonTimer > 0) {
      this.slashRibbonTimer -= dt;
      const elapsedRatio = 1 - Math.max(0, this.slashRibbonTimer / Math.max(0.01, this.slashRibbonMax));
      const progress = 0.08 + elapsedRatio * 1.02;
      this.slashRibbonGroup.rotation.y += dt * this.slashSpinSpeed;
      (this.slashOuterRibbon.material as THREE.ShaderMaterial).uniforms.uProgress.value = progress;
      (this.slashCoreRibbon.material as THREE.ShaderMaterial).uniforms.uProgress.value = progress;
      if (this.slashFinisherCross.visible) {
        (this.slashFinisherCross.material as THREE.ShaderMaterial).uniforms.uProgress.value = progress;
      }
      if (this.slashRibbonTimer <= 0) this.slashRibbonGroup.visible = false;
    }
    this.dashRingMesh.visible = this.dashTimer > 0;

    if (this.stylePoints > 0) {
      this.stylePoints = Math.max(0, this.stylePoints - 3.8 * dt);
      this.recalcStyleRank();
    }

    // Smooth Q / E Keyboard Camera Orbit (scaled by cameraSensitivity)
    const camSign = this.invertCameraX ? -1 : 1;
    if (this.keys.has('KeyQ')) this.camYaw += 2.25 * this.cameraSensitivity * dt * camSign;
    if (this.keys.has('KeyE')) this.camYaw -= 2.25 * this.cameraSensitivity * dt * camSign;

    const prevX = this.playerPos.x;
    const prevZ = this.playerPos.z;
    const moveInput = this.computeCameraRelativeInput();
    const hasMoveInput = moveInput.lengthSq() > 0.002;

    if (this.dashTimer > 0) {
      this.movePlayerWithCollision(this.dashDir.clone().multiplyScalar(17.5 * dt));
    } else if (hasMoveInput && !this.combatTimeline.isMovementLocked() && this.atkMoveLockTimer <= 0) {
      // Movement-cancel cleanly out of late follow-through frames once impact + move-lock have passed!
      if (this.combatTimeline.isActive()) {
        this.combatTimeline.cancel('override');
      }
      if (this.atkAnimTimer > 0) this.atkAnimTimer = 0;
      const spd = HEROES[this.activeHero].speed;
      this.movePlayerWithCollision(moveInput.clone().multiplyScalar(spd * dt));
      const targetYaw = Math.atan2(moveInput.x, moveInput.z);
      this.playerYaw = lerpAngle(this.playerYaw, targetYaw, Math.min(1, dt * 14));
    }

    const horizSpeed = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ) / Math.max(0.001, dt);
    const isMoving = this.dashTimer > 0 || (hasMoveInput && horizSpeed > 0.15);

    const supportY = this.getGroundSupportY(this.playerPos.x, this.playerPos.z, this.playerPos.y, 0.55);
    if (this.playerPos.y < supportY && this.playerVelY === 0) {
      // Smooth automatic stepUp onto raised Zone 2 sidewalk curbs (<= 0.42m)!
      this.playerPos.y = Math.min(supportY, this.playerPos.y + 5.2 * dt);
    } else if (this.playerPos.y > supportY || this.playerVelY !== 0) {
      this.playerVelY -= 24 * dt;
      let nextY = this.playerPos.y + this.playerVelY * dt;
      // Overhead 3D Ceiling / Stall Awning Head-Bonk Check (prevents head clipping through striped canopies!)
      if (this.playerVelY > 0) {
        for (const b of this.boxColliders) {
          if (b.kind !== 'ceiling') continue;
          if (
            this.playerPos.x + 0.42 > b.minX &&
            this.playerPos.x - 0.42 < b.maxX &&
            this.playerPos.z + 0.42 > b.minZ &&
            this.playerPos.z - 0.42 < b.maxZ
          ) {
            const maxAllowedY = Math.max(0, b.minY - 1.62);
            if (this.playerPos.y + 1.62 <= b.minY + 0.25 && nextY + 1.62 > b.minY) {
              nextY = maxAllowedY;
              this.playerVelY = 0;
              break;
            }
          }
        }
      }
      const landY = this.getGroundSupportY(this.playerPos.x, this.playerPos.z, nextY, 0.55);
      if (nextY <= landY) {
        nextY = landY;
        this.playerVelY = 0;
      }
      this.playerPos.y = nextY;
    }

    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.rotation.y = this.playerYaw;

    // Zone progression triggers
    if (this.playerPos.z < -15.8 && this.zone === 1) {
      this.zone = 2;
      this.waypointBeacon.visible = false;
      this.spawnZone2Wave1();
      this.pushHud();
    } else if (this.playerPos.z < -55.2 && this.zone < 3) {
      this.zone = 3;
      this.waypointBeacon.visible = false;
      this.spawnZone3Boss();
    }

    const rig = this.heroRigs.get(this.activeHero);
    const inCombatAction = this.combatTimeline.isActive() || this.atkAnimTimer > 0;
    if (rig) {
      if (this.dashTimer > 0) {
        if (rig.currentAnim !== 'Dash') rig.playAnim('Dash', false, 1.25);
      } else if (inCombatAction) {
        // Attack / Cast / Ultimate animation has top priority!
      } else if (this.playerPos.y > supportY + 0.22) {
        if (rig.currentAnim !== 'Jump') rig.playAnim('Jump', false, 1.05);
      } else if (isMoving) {
        if (rig.currentAnim !== 'Run') rig.playAnim('Run', true, 1.15);
      } else {
        if (rig.currentAnim !== 'Idle') rig.playAnim('Idle', true, 1.0);
      }
      const atkProg =
        this.atkAnimTimer > 0 ? 1 - this.atkAnimTimer / Math.max(0.05, this.atkAnimDur) : 0;
      rig.update(dt, this.elapsed, isMoving, atkProg);
    }

    // Drive Animation-First Combat Timeline directly from live THREE.AnimationAction.time!
    if (this.combatTimeline.isActive()) {
      const animKey = this.combatTimeline.getActiveAnimName() as HeroAnimName | null;
      const liveAction = animKey ? rig?.actions[animKey] : undefined;
      const liveClipTime = liveAction && liveAction.isRunning() ? liveAction.time : null;
      const tlTick = this.combatTimeline.tick(liveClipTime, dt);
      if (tlTick.finishedThisTick) {
        this.atkAnimTimer = 0;
      }
      if (tlTick.readyBufferedInput) {
        this.dispatchBufferedCombatInput(tlTick.readyBufferedInput);
      }
    }

    this.updateEnemies(dt);

    // TAB Lock-On: Smooth Lerp Camera Tracking + 3D Spinning Reticle (Enemy OR Laser Gate Generator!)
    const activeLockPos = this.getLockedTargetPos();
    if (activeLockPos) {
      const dx = this.playerPos.x - activeLockPos.x;
      const dz = this.playerPos.z - activeLockPos.z;
      if (dx * dx + dz * dz > 0.04) {
        const desiredYaw = Math.atan2(dx, dz);
        this.camYaw = lerpAngle(this.camYaw, desiredYaw, Math.min(1, dt * 6.8));
      }
      const reticleHeight = this.lockedGenerator
        ? 1.75
        : this.lockedEnemy?.isBoss
          ? 1.85
          : 1.25;
      this.lockOnReticleGroup.visible = true;
      this.lockOnReticleGroup.position.set(
        activeLockPos.x,
        activeLockPos.y + reticleHeight,
        activeLockPos.z,
      );
      this.lockOnReticleGroup.lookAt(this.camera.position);
      this.lockOnReticleGroup.children[1].rotation.z = this.elapsed * 3.8;
    } else {
      this.lockOnReticleGroup.visible = false;
    }

    const pivotX = this.playerPos.x;
    const pivotY = this.playerPos.y + 1.45;
    const pivotZ = this.playerPos.z;
    const dirX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const dirY = Math.sin(this.camPitch);
    const dirZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);

    // Spring-Arm Wall-Clip Prevention (fast pull-in, smooth release!)
    const safeArmDist = this.computeSafeCameraArmDist(
      pivotX,
      pivotY,
      pivotZ,
      dirX,
      dirY,
      dirZ,
      this.camDist,
    );
    const armRate = safeArmDist < this.currentCamArmDist ? 24 : 7.5;
    this.currentCamArmDist = THREE.MathUtils.lerp(
      this.currentCamArmDist,
      safeArmDist,
      Math.min(1, dt * armRate),
    );

    this._tmpCamDesired.set(
      pivotX + dirX * this.currentCamArmDist,
      Math.max(0.85, pivotY + dirY * this.currentCamArmDist),
      pivotZ + dirZ * this.currentCamArmDist,
    );
    if (this.shakeTimer > 0) {
      this._tmpCamDesired.x += (Math.random() - 0.5) * 0.22;
      this._tmpCamDesired.y += (Math.random() - 0.5) * 0.16;
    }
    this.camera.position.lerp(this._tmpCamDesired, Math.min(1, dt * 13));

    // Smooth look-at blending toward locked target when TAB Lock-On is active
    if (activeLockPos) {
      this._tmpCamLookDesired.set(
        THREE.MathUtils.lerp(this.playerPos.x, activeLockPos.x, 0.36),
        THREE.MathUtils.lerp(this.playerPos.y + 1.25, activeLockPos.y + 1.35, 0.36),
        THREE.MathUtils.lerp(this.playerPos.z, activeLockPos.z, 0.36),
      );
    } else {
      this._tmpCamLookDesired.set(this.playerPos.x, this.playerPos.y + 1.25, this.playerPos.z);
    }
    this._camLookTarget.lerp(this._tmpCamLookDesired, Math.min(1, dt * 9.5));
    this.camera.lookAt(this._camLookTarget);
  }

  private updateGeminiMageVfx(dt: number): void {
    // 1. Homing Starlight Energy Bolts
    for (let i = this.starlightBolts.length - 1; i >= 0; i--) {
      const b = this.starlightBolts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.worldGroup.remove(b.mesh);
        this.starlightBolts.splice(i, 1);
        continue;
      }

      // Smooth homing curve toward locked target or nearest active enemy / Laser Gate Generator
      let targetPos: THREE.Vector3 | null = this.getLockedTargetPos();
      if (!targetPos) {
        let bestD = 18;
        for (const e of this.enemies) {
          if (e.zone !== this.zone) continue;
          const d = e.pos.distanceTo(b.pos);
          if (d < bestD) {
            bestD = d;
            targetPos = e.pos;
          }
        }
        if (!targetPos && this.isGateGeneratorTargetable() && this.gateGenerator) {
          if (this.gateGenerator.pos.distanceTo(b.pos) < 18) {
            targetPos = this.gateGenerator.pos;
          }
        }
      }
      if (targetPos) {
        const desired = new THREE.Vector3(
          targetPos.x - b.pos.x,
          targetPos.y + 1.15 - b.pos.y,
          targetPos.z - b.pos.z,
        ).normalize().multiplyScalar(19);
        b.vel.lerp(desired, Math.min(1, dt * 8.5));
      }

      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);
      b.mesh.rotation.y += dt * 10;
      b.mesh.rotation.x += dt * 7;

      // Shimmering stardust trail particle
      b.trailAccum += dt;
      if (b.trailAccum >= 0.045) {
        b.trailAccum = 0;
        const m = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.06, 0),
          new THREE.MeshBasicMaterial({
            color: 0xc084fc,
            transparent: true,
            opacity: 0.75,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        m.position.copy(b.pos);
        this.worldGroup.add(m);
        this.sparks.push({
          mesh: m,
          vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.4, (Math.random() - 0.5) * 0.8),
          rotVel: new THREE.Vector3(4, 4, 4),
          life: 0.24,
          maxLife: 0.24,
        });
      }

      // Hit check against enemies & destructible crates
      let detonated = false;
      for (const e of this.enemies) {
        if (e.zone !== this.zone) continue;
        if (Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z) <= e.radius + 0.65) {
          this.applyAreaStrike(b.pos, 1.5, b.dmg, false, 'gemini_starlight_bolt', 14);
          this.spawnHitSparks(b.pos, 0xf472b6, 9);
          detonated = true;
          break;
        }
      }
      if (!detonated && this.isGateGeneratorTargetable() && this.gateGenerator) {
        if (Math.hypot(this.gateGenerator.pos.x - b.pos.x, this.gateGenerator.pos.z - b.pos.z) <= 1.45) {
          this.applyAreaStrike(b.pos, 1.8, b.dmg, false, 'gemini_starlight_bolt', 14);
          this.spawnHitSparks(b.pos, 0xff2d55, 9);
          detonated = true;
        }
      }
      if (!detonated) {
        for (const c of this.crates) {
          if (Math.hypot(c.pos.x - b.pos.x, c.pos.z - b.pos.z) <= 0.95) {
            this.applyAreaStrike(b.pos, 1.2, b.dmg, false, 'gemini_starlight_bolt', 10);
            detonated = true;
            break;
          }
        }
      }
      if (detonated) {
        this.worldGroup.remove(b.mesh);
        this.starlightBolts.splice(i, 1);
      }
    }

    // 2. Astral Sky-Lightning Pillars
    for (let i = this.skyLightnings.length - 1; i >= 0; i--) {
      const sl = this.skyLightnings[i];
      sl.life -= dt;
      if (sl.life <= 0) {
        this.worldGroup.remove(sl.group);
        this.skyLightnings.splice(i, 1);
        continue;
      }
      const ratio = sl.life / sl.maxLife;
      sl.group.rotation.y += dt * 4.5;
      sl.group.scale.set(0.8 + (1 - ratio) * 0.35, 1, 0.8 + (1 - ratio) * 0.35);
      sl.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          const mat = o.material as THREE.MeshBasicMaterial;
          if (mat && typeof mat.opacity === 'number') {
            mat.opacity = Math.min(1, ratio * 1.15);
          }
        }
      });
    }
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (e.zone !== this.zone) continue;

      const toP = new THREE.Vector3(this.playerPos.x - e.pos.x, 0, this.playerPos.z - e.pos.z);
      const dist = toP.length();
      const minSep = e.radius + 0.9;

      let movedEnemy = false;
      if (dist > minSep + 0.35 && e.windupTimer <= 0) {
        movedEnemy = true;
        const moveDir = toP.clone().normalize();

        // Obstacle avoidance steering: smoothly detour around the central fountain & pillars!
        for (const c of this.circleColliders) {
          const toObsX = c.x - e.pos.x;
          const toObsZ = c.z - e.pos.z;
          const obsDist = Math.hypot(toObsX, toObsZ);
          const avoidR = c.r + e.radius + 1.35;
          if (obsDist < avoidR && obsDist > 0.01) {
            const dot = (toObsX * moveDir.x + toObsZ * moveDir.z) / obsDist;
            if (dot > 0.05) {
              // Tangential slide around obstacle (choosing side consistent with e.steerSign)
              const tanX = (-toObsZ / obsDist) * e.steerSign;
              const tanZ = (toObsX / obsDist) * e.steerSign;
              const weight = Math.min(1, (avoidR - obsDist) / 1.35 + 0.45);
              moveDir.x += tanX * weight * 1.65;
              moveDir.z += tanZ * weight * 1.65;
              moveDir.normalize();
            }
          }
        }

        e.pos.x += moveDir.x * e.speed * dt;
        e.pos.z += moveDir.z * e.speed * dt;
      } else if (dist < minSep) {
        const push =
          dist > 0.01
            ? toP.normalize().multiplyScalar(-(minSep - dist))
            : new THREE.Vector3(0, 0, -0.3);
        e.pos.add(push);
      }

      // Enforce EVERY physical collider (fountain, stalls, pillars, walls) on enemies too!
      this.resolveActorCollisions(e.pos, e.radius, false);

      if (dist > 0.05) {
        e.root.rotation.y = Math.atan2(this.playerPos.x - e.pos.x, this.playerPos.z - e.pos.z);
      }

      if (e.pos.y > 0 || e.velY > 0) {
        e.velY -= 22 * dt;
        e.pos.y = Math.max(0, e.pos.y + e.velY * dt);
        if (e.pos.y <= 0) e.velY = 0;
      }
      e.root.position.copy(e.pos);

      if (e.hitFlash > 0) {
        e.hitFlash -= dt;
        e.root.scale.set(1.08, 0.92, 1.08);
      } else {
        e.root.scale.set(1, 1, 1);
      }

      if (e.windupTimer > 0) {
        e.visual.play('Attack', false);
      } else if (e.hitFlash <= 0) {
        e.visual.play(movedEnemy ? 'Walk' : 'Idle', true);
      }
      e.visual.mixer?.update(dt);

      if (e.windupTimer > 0) {
        e.windupTimer -= dt;
        e.telegraphRing.visible = true;
        e.telegraphRing.scale.setScalar(1 + Math.sin(this.elapsed * 22) * 0.1);
        if (e.windupTimer <= 0) {
          e.telegraphRing.visible = false;
          if (dist <= minSep + 1.25 && this.dashTimer <= 0) {
            // Animation-First Authority: Player stagger aborts any unfired wind-up swing cleanly!
            this.combatTimeline.cancel('stagger');
            this.atkAnimTimer = 0;
            this.atkMoveLockTimer = 0;
            this.hp = Math.max(0, this.hp - e.atk);
            this.heroRigs.get(this.activeHero)?.playAnim('Hit', false, 1.15);
            this.stylePoints = Math.max(0, this.stylePoints - 24);
            this.recalcStyleRank();
            this.shakeTimer = 0.16;
            rebellionAudio.play('damage');
            if (this.hp <= 0) {
              this.phase = 'defeat';
              this.pushHud();
              this.callbacks.onStageFinished(false, STYLE_ORDER[this.peakRankIdx], this.orbsEarned);
              return;
            }
          }
        }
      } else {
        e.atkCd -= dt;
        if (e.atkCd <= 0 && dist <= minSep + 1.15) {
          e.windupTimer = (e.isBoss ? 0.56 : 0.44) * this.diffDef.enemyCdMul;
          e.atkCd = (e.isBoss ? 1.75 : 1.95) * this.diffDef.enemyCdMul;
        }
      }
    }
  }

  private updateSparks(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.worldGroup.remove(s.mesh);
        if (s.mesh instanceof THREE.Sprite) {
          s.mesh.material.dispose();
        }
        this.sparks.splice(i, 1);
        continue;
      }
      const ratio = Math.max(0.05, s.life / s.maxLife);
      if (s.isSprite) {
        s.vel.y -= 3.2 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        const bs = s.baseScale ?? 0.5;
        s.mesh.scale.setScalar(bs * (0.4 + ratio * 0.8));
        if (s.mesh instanceof THREE.Sprite) {
          s.mesh.material.opacity = ratio * 0.92;
        }
      } else {
        s.vel.y -= 9.8 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.rotVel.x * dt;
        s.mesh.rotation.y += s.rotVel.y * dt;
        s.mesh.rotation.z += s.rotVel.z * dt;
        s.mesh.scale.setScalar(ratio);
      }
    }
  }

  private getObjectiveHint(): LocalizedText {
    if (this.zone === 1 && this.gate1Open) {
      return {
        'zh-TW': '能量閘門已開啟！沿北方光柱前進至【區域 2 · 光纜延伸大道】',
        en: 'Energy Gate Open! Follow the North Beacon into [Zone 2 · Extended Fiber Boulevard]',
        ja: 'ゲート解放！北の光の柱から【エリア2・光ケーブル大通り】へ進め！',
      };
    }
    const pendingTrig = this.triggers.find((t) => t.zone === this.zone && t.active && !t.fired);
    if (pendingTrig) {
      return {
        'zh-TW': '前方偵測到青色觸發區域！往前移動踏入觸發點展開第 2 波迎擊',
        en: 'Cyan Trigger Zone ahead! Move North into the trigger area to engage Wave 2',
        ja: '前方にトリガー領域検知！北へ進んで第2波を迎撃せよ',
      };
    }
    if (this.zone === 2 && !this.gate2Open && this.gateGenerator && !this.gateGenerator.destroyed) {
      return {
        'zh-TW': '摧毀紅門右側【能源機關核心】（HP ' + Math.ceil(this.gateGenerator.hp) + '）以解除紅色能量門！',
        en: `Smash the Red Gate Energy Generator (HP ${Math.ceil(this.gateGenerator.hp)}) beside the barrier to unlock Zone 3!`,
        ja: `赤いゲート横のエネルギー発生装置（HP ${Math.ceil(this.gateGenerator.hp)}）を破壊して封鎖を解除せよ！`,
      };
    }
    if (this.zone === 2 && this.gate2Open) {
      return {
        'zh-TW': '國會大門已開啟！向前衝刺進入【區域 3 · Boss 決戰區】',
        en: 'Capitol Gate Open! Sprint North into [Zone 3 · Boss Forecourt]',
        ja: '議事堂ゲート解放！北へ進み【エリア3・ボス戦区】へ突入せよ！',
      };
    }
    if (this.zone === 3) {
      return {
        'zh-TW': `擊敗區域頭目【${this.stageDef.bossName}】制霸本章！`,
        en: `Defeat Stage Boss [${this.stageDef.bossName}] to clear the chapter!`,
        ja: `ボス【${this.stageDef.bossName}】を撃破し本章を制覇せよ！`,
      };
    }
    const wave = this.zone === 1 ? this.zone1Wave : Math.max(1, this.zone2Wave);
    return {
      'zh-TW': `殲滅第 ${wave}/2 波敵軍（可打爆木桶取得 DMC3 紅/綠水晶！）`,
      en: `Defeat Wave ${wave}/2 enemies (Smash wooden barrels for DMC3 Red/Green Crystals!)`,
      ja: `第${wave}/2波の敵を殲滅せよ（木樽破壊で結晶ドロップ！）`,
    };
  }

  public getSnapshot(): CombatHudSnapshot {
    const activeBoss = this.enemies.find((e) => e.isBoss);
    const zoneEnemies = this.enemies.filter((e) => e.zone === this.zone);
    const thresholds = [0, 18, 38, 60, 84, 108, 128, 140];
    const lo = thresholds[this.styleRankIdx];
    const hi = thresholds[Math.min(thresholds.length - 1, this.styleRankIdx + 1)];
    const styleProgress = hi > lo ? Math.min(1, Math.max(0, (this.stylePoints - lo) / (hi - lo))) : 1;

    return {
      stageId: this.stageDef.id,
      difficulty: this.diffDef.id,
      phase: this.phase,
      paused: this.paused,
      cutsceneBeat: this.cutsceneBeat,
      cutsceneProgress: Math.min(1, this.cutsceneTime / this.cutsceneDuration),
      cutsceneAlert: this.phase === 'cutscene' && this.cutsceneTime >= 5.4,
      zone: this.zone,
      waveIndex: this.zone === 1 ? this.zone1Wave : this.zone === 2 ? Math.max(1, this.zone2Wave) : 1,
      waveTotal: this.zone === 3 ? 1 : 2,
      zoneCleared: zoneEnemies.length === 0,
      gateOpen: this.zone === 1 ? this.gate1Open : this.zone === 2 ? this.gate2Open : false,
      activeHero: this.activeHero,
      partnerHero: this.partnerHero,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      energy: Math.round(this.energy),
      maxEnergy: this.maxEnergy,
      ultimateCharge: Math.round(this.ultimateCharge),
      maxUltimateCharge: this.maxUltimateCharge,
      enemiesLeft: zoneEnemies.length,
      lockedEnemyName: this.lockedEnemy
        ? this.lockedEnemy.name
        : this.lockedGenerator && this.isGateGeneratorTargetable() && this.gateGenerator
          ? `⚡ Laser Gate Generator (${Math.ceil(this.gateGenerator.hp)}/${this.gateGenerator.maxHp})`
          : null,
      bossName: activeBoss ? activeBoss.name : null,
      bossHp: activeBoss ? Math.max(0, Math.ceil(activeBoss.hp)) : 0,
      bossMaxHp: activeBoss ? activeBoss.maxHp : 0,
      styleRank: STYLE_ORDER[this.styleRankIdx],
      styleProgress,
      comboHits: this.comboHits,
      orbsEarned: this.orbsEarned,
      peakRank: STYLE_ORDER[this.peakRankIdx],
      objectiveHint: this.getObjectiveHint(),
      playerPos: {
        x: Math.round(this.playerPos.x * 100) / 100,
        y: Math.round(this.playerPos.y * 100) / 100,
        z: Math.round(this.playerPos.z * 100) / 100,
      },
      playerFacingDeg: Math.round((this.playerYaw * 180) / Math.PI),
      activeAnim: this.heroRigs.get(this.activeHero)?.currentAnim ?? 'Idle',
      isAirborne:
        this.playerPos.y >
        this.getGroundSupportY(this.playerPos.x, this.playerPos.z, this.playerPos.y, 0.55) + 0.12,
      fps: this.currentFps,
      frameMs: Math.round(this.currentFrameMs * 10) / 10,
      drawCalls: this.lastDrawCalls,
      triangles: this.lastTriangles,
      gpuRenderer: this.gpuRenderer,
      quality: this.quality,
      autoPerfActive: this.autoPerfActive,
      postEnabled: this.post.isEnabled(),
      bgmState: rebellionAudio.getCurrentBgmState(),
      colliderCount: this.circleColliders.length + this.boxColliders.length,
      triggerCount: this.triggers.filter((t) => t.active && !t.fired).length,
      generatorHp:
        this.zone === 2 && this.gateGenerator && !this.gateGenerator.destroyed
          ? Math.ceil(this.gateGenerator.hp)
          : null,
      generatorMaxHp:
        this.zone === 2 && this.gateGenerator && !this.gateGenerator.destroyed
          ? this.gateGenerator.maxHp
          : null,
      mapEntities: {
        enemies: zoneEnemies.map((e) => ({
          x: Math.round(e.pos.x * 10) / 10,
          z: Math.round(e.pos.z * 10) / 10,
          isBoss: e.isBoss,
        })),
        crates: this.crates
          .filter((c) => c.zone === this.zone)
          .map((c) => ({
            x: Math.round(c.pos.x * 10) / 10,
            z: Math.round(c.pos.z * 10) / 10,
            heals: c.heals,
          })),
        generator:
          this.zone === 2 && this.gateGenerator && !this.gateGenerator.destroyed
            ? { x: this.gateGenerator.pos.x, z: this.gateGenerator.pos.z }
            : null,
        objective: (() => {
          const activeTrig = this.triggers.find((t) => t.zone === this.zone && t.active && !t.fired);
          if (activeTrig) {
            return {
              x: (activeTrig.minX + activeTrig.maxX) * 0.5,
              z: (activeTrig.minZ + activeTrig.maxZ) * 0.5,
              label: 'WAVE TRIGGER',
            };
          }
          if (this.waypointBeacon.visible) {
            return {
              x: this.waypointBeacon.position.x,
              z: this.waypointBeacon.position.z,
              label: 'NEXT ZONE',
            };
          }
          if (activeBoss) {
            return { x: activeBoss.pos.x, z: activeBoss.pos.z, label: activeBoss.name };
          }
          return null;
        })(),
      },
    };
  }

  private pushHud(): void {
    this.callbacks.onHudUpdate(this.getSnapshot());
  }

  public getDebugApi(): StageEngineDebugApi {
    return {
      advanceCutscene: () => this.advanceCutscene(),
      skipCutscene: () => this.skipCutscene(),
      clearCurrentZoneEnemies: () => {
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          if (this.enemies[i].zone === this.zone) {
            this.orbsEarned += this.enemies[i].isBoss ? 260 : 48;
            this.releaseEnemyVisual(this.enemies[i].root);
            this.enemies.splice(i, 1);
          }
        }
        this.stylePoints = Math.min(140, this.stylePoints + 45);
        this.comboHits += 4;
        this.recalcStyleRank();
        this.checkZoneGatesAndVictory();
        this.pushHud();
      },
      teleportToZone: (targetZone) => {
        if (targetZone === 2) {
          this.gate1Open = true;
          this.gate1Mesh.visible = false;
          this.rebuildDebugCollidersWithBoundaries();
          this.playerPos.set(0, 0, -21);
          this.zone = 2;
          this.spawnZone2Wave1();
        } else if (targetZone === 3) {
          this.gate1Open = true;
          this.gate2Open = true;
          this.gate1Mesh.visible = false;
          this.gate2Mesh.visible = false;
          this.rebuildDebugCollidersWithBoundaries();
          if (this.isGoogleHqStage) {
            for (let i = this.enemies.length - 1; i >= 0; i--) {
              if (this.enemies[i].zone === 1) {
                this.releaseEnemyVisual(this.enemies[i].root);
                this.enemies.splice(i, 1);
              }
            }
            this.playerPos.set(
              ch2GoogleHqColliders.spawn_player.x,
              0,
              ch2GoogleHqColliders.spawn_player.z,
            );
          } else {
            this.playerPos.set(0, 0, this.ch1BossCenterZ + bossCh1Colliders.spawn_player.z);
          }
          this.zone = 3;
          this.spawnZone3Boss();
          this.bossIntroTimer = 0;
          this.phase = 'playing';
        }
        this.playerGroup.position.copy(this.playerPos);
        this.snapCameraBehindPlayer();
        this.pushHud();
      },
      setCameraYaw: (yaw: number) => {
        this.camYaw = yaw;
        this.snapCameraBehindPlayer();
      },
      performAction: (k) => this.performAction(k),
      setPaused: (p) => this.setPaused(p),
      restartCurrentZone: () => this.restartCurrentZone(),
      setDebugShowColliders: (show) => {
        this.debugViz.setShowColliders(show);
        if (show) {
          this.rebuildDebugCollidersWithBoundaries();
      this.ensureStageVisualUpgrades();
        }
      },
      setDebugMaterialMode: (mode) => {
        this.debugViz.applyMaterialDebugMode(this.scene, mode, this.reflectionProbe?.debugSphere);
      },
      setGraphicsQuality: (quality) => {
        this.applyGraphicsQuality(quality, false);
      },
      getAppliedGraphicsState: () => ({
        preset: this.activePreset,
        pixelRatio: Number(this.renderer.getPixelRatio().toFixed(2)),
        shadowEnabled: this.renderer.shadowMap.enabled,
        shadowMapSize: this.renderer.shadowMap.enabled ? this.activeShadowMapSize : 0,
        postEnabled: this.post.isEnabled(),
        antiAliasing: this.post.getAntiAliasing(),
        requestedMsaaSamples: this.post.getRequestedMsaaSamples(),
        multisampling: this.post.getMultisampling(),
        pipelineLabel: this.post.getPipelineLabel(),
        volumetricVisible: this.volumetricRig ? this.volumetricRig.group.visible : false,
        quarksVisible: this.quarksVfx ? this.quarksVfx.batchRenderer.visible : false,
        autoPerfGuard: this.autoPerfGuard,
        fogDensity: this.scene.fog instanceof THREE.FogExp2 ? Number(this.scene.fog.density.toFixed(4)) : 0,
      }),
      rebakeReflectionProbe: () => {
        this.reflectionProbe?.bake([this.playerGroup, this.debugViz.root]);
      },
      fillUltimate: () => {
        this.ultimateCharge = this.maxUltimateCharge;
        this.pushHud();
      },
      destroyZone2Generator: () => {
        this.destroyZone2GeneratorInternal();
      },
      getEnemyPositions: () =>
        this.enemies
          .filter((e) => e.zone === this.zone)
          .map((e) => ({
            name: e.name,
            x: +e.pos.x.toFixed(2),
            z: +e.pos.z.toFixed(2),
            hp: Math.ceil(e.hp),
            maxHp: Math.ceil(e.maxHp),
            distToFountain: +Math.hypot(e.pos.x, e.pos.z).toFixed(2),
          })),
      getCombatTimelineState: () => ({
        ...this.combatTimeline.getSnapshot(),
        slashRibbonVisible: this.slashRibbonGroup.visible,
        boltsCount: this.starlightBolts.length,
        lightningsCount: this.skyLightnings.length,
      }),
      warpPlayerToMeleeRange: () => {
        const target = this.enemies.find((e) => e.zone === this.zone && e.hp > 0);
        if (!target) return false;
        this.playerPos.set(target.pos.x, 0, target.pos.z + 1.85);
        this.playerYaw = Math.atan2(target.pos.x - this.playerPos.x, target.pos.z - this.playerPos.z);
        this.playerGroup.position.copy(this.playerPos);
        this.playerGroup.rotation.y = this.playerYaw;
        this.snapCameraBehindPlayer();
        return true;
      },
      getTagSwapMetrics: () => ({
        loadedHeroes: Array.from(this.heroRigs.keys()),
        activeHero: this.activeHero,
        partnerHero: this.partnerHero,
        lastSwapMs: this.lastTagSwapMs,
        historyMs: [...this.tagSwapHistoryMs],
        gpuWarmedUp: this.gpuWarmedUp,
        compileAsyncMs: this.compileAsyncMs,
        pointLightPoolSize: this.pointLightPool.length,
        toneMappingMode: 'AGX',
        programCount: this.renderer.info.programs?.length ?? 0,
        programNames: (this.renderer.info.programs ?? []).map((p) => `${p.name}|${p.id}`),
      }),
      getSnapshot: () => this.getSnapshot(),
    };
  }

  // ==================== INPUT LISTENERS ====================

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'F3') {
      e.preventDefault();
      this.callbacks.onToggleDebugPanel?.();
      return;
    }
    if (e.code === 'KeyM' && this.phase === 'playing' && !this.paused && !e.repeat) {
      e.preventDefault();
      this.callbacks.onToggleMap?.();
      return;
    }
    if (this.phase === 'cutscene') {
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        this.skipCutscene();
      }
      return;
    }
    if (e.code === 'Escape' && this.phase === 'playing') {
      e.preventDefault();
      if (this.callbacks.isMapOpen?.()) {
        this.callbacks.onCloseMap?.();
        return;
      }
      // Two-stage ESC: if locked onto a target -> ONLY unlock target; if unlocked -> open System Pause Menu!
      if (this.lockedEnemy || this.lockedGenerator) {
        this.clearLockOn();
        return;
      }
      this.togglePause();
      return;
    }
    if (this.paused) return;

    this.keys.add(e.code);
    if (this.phase !== 'playing' || e.repeat) return;
    rebellionAudio.ensureAmbientBgm();

    if (e.code === 'KeyJ') this.doLightOrAirAttack();
    else if (e.code === 'KeyK') this.doHeavyOrAirAttack();
    else if (e.code === 'KeyL') this.doUltimateSkill();
    else if (e.code === 'Space') {
      e.preventDefault();
      this.doJumpOnly();
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.doDashCancel();
    } else if (e.code === 'Tab') {
      e.preventDefault();
      this.toggleLockOn();
    } else if (e.code === 'KeyC') {
      e.preventDefault();
      this.doTagSwap();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.paused) return;
    rebellionAudio.ensureAmbientBgm();
    // LMB attack intentionally REMOVED so mouse clicks/camera drags never trigger unwanted attacks!
    if (e.button === 2) {
      this.rmbDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.rmbDragging || this.paused) return;
    const dx = e.clientX - this.lastMouseX;
    const dy = e.clientY - this.lastMouseY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    const signX = this.invertCameraX ? -1 : 1;
    const signY = this.invertCameraY ? -1 : 1;
    this.camYaw -= dx * 0.0065 * this.cameraSensitivity * signX;
    this.camPitch = THREE.MathUtils.clamp(
      this.camPitch + dy * 0.0045 * this.cameraSensitivity * signY,
      0.12,
      0.72,
    );
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) this.rmbDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.paused) return;
    this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.004, 3.8, 9.8);
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('contextmenu', this.onContextMenu);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        if (this.disposed) return;
        for (const entry of entries) {
          const nw = Math.max(2, Math.floor(entry.contentRect.width));
          const nh = Math.max(2, Math.floor(entry.contentRect.height));
          this.camera.aspect = nw / nh;
          this.camera.updateProjectionMatrix();
          this.post.setSize(nw, nh);
        }
      });
      this.resizeObserver.observe(this.container);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    const dom = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    dom.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);

    for (const rig of this.heroRigs.values()) rig.dispose();
    this.heroRigs.clear();
    this.fountainMist?.dispose();
    this.grassField?.dispose();
    this.reflectionProbe?.dispose();
    this.sdfShockwaves?.dispose(this.worldGroup);
    this.volumetricRig?.dispose();
    this.quarksVfx?.dispose(this.scene);
    this.debugViz.dispose(this.scene);
    this.envTex?.dispose();
    this.post.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
