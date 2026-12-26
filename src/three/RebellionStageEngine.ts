import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getDifficultyDef, getStageDef, HEROES, STYLE_ORDER } from '../data/gameData';
import { rebellionAudio } from '../systems/audioSynth';
import type {
  CombatHudSnapshot,
  DamagePopup,
  DifficultyDef,
  DifficultyId,
  GameSettings,
  HeroId,
  LocalizedText,
  StageDef,
  StageId,
  StagePhase,
  StyleRank,
} from '../types/game';
import { loadHeroModel, type HeroAnimName, type HeroModelHandle } from './heroModels';
import {
  configureCrispSunShadow,
  createSafePostPipeline,
  createSkyStudioEnvironment,
  getProceduralSurfaceMaps,
  upgradeMaterialVisuals,
  type SafePostPipeline,
} from './visualPipeline';
import {
  buildDestructiblePropVisual,
  buildEnemyVisual,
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
}

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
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
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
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

export interface StageEngineCallbacks {
  onHudUpdate: (snap: CombatHudSnapshot) => void;
  onDamagePopup: (popup: DamagePopup) => void;
  onStageFinished: (victory: boolean, peakRank: StyleRank, orbs: number) => void;
}

export interface StageEngineDebugApi {
  advanceCutscene: () => void;
  skipCutscene: () => void;
  clearCurrentZoneEnemies: () => void;
  teleportToZone: (zone: 1 | 2 | 3) => void;
  setCameraYaw: (yaw: number) => void;
  performAction: (kind: 'light' | 'heavy' | 'jump' | 'dash' | 'tag') => void;
  setPaused: (paused: boolean) => void;
  restartCurrentZone: () => void;
  getEnemyPositions: () => Array<{ name: string; x: number; z: number; distToFountain: number }>;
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
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    positions.push(c * r0, 0, s * r0, c * r1, 0, s * r1);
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

  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
}

export class RebellionStageEngine {
  private readonly container: HTMLElement;
  private readonly stageDef: StageDef;
  private readonly diffDef: DifficultyDef;
  private readonly callbacks: StageEngineCallbacks;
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

  private phase: StagePhase;
  private paused = false;
  private cutsceneBeat = 0;
  private bossIntroTimer = 0;
  private zone: 1 | 2 | 3 = 1;
  private zone1Wave = 1;
  private zone2Wave = 0;
  private zone3Spawned = false;

  // Settings
  private invertCameraX = false;
  private invertCameraY = false;

  // Player physics & Genshin-style camera-relative movement (South Welcome Street z = +18.5)
  private playerPos = new THREE.Vector3(0, 0, 18.5);
  private playerVelY = 0;
  private playerYaw = Math.PI;
  private camYaw = 0;
  private camPitch = 0.28;
  private camDist = 6.2;
  private shakeTimer = 0;
  private hitstopTimer = 0;

  // Combat state machine
  private hp: number;
  private maxHp: number;
  private energy = 100;
  private readonly maxEnergy = 100;
  private comboStep = 0;
  private comboWindow = 0;
  private atkCd = 0;
  private atkAnimTimer = 0;
  private atkAnimDur = 0.28;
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
  private sparks: SparkParticle[] = [];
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
  private fpsAccum = 0;
  private fpsFrames = 0;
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
    this.activeHero = primaryHero;
    this.partnerHero = partnerHero && partnerHero !== primaryHero ? partnerHero : null;
    this.callbacks = callbacks;
    this.phase = playOpeningCutscene ? 'cutscene' : 'playing';
    this.invertCameraX = settings.invertCameraX;
    this.invertCameraY = settings.invertCameraY;

    const heroDef = HEROES[primaryHero];
    this.maxHp = heroDef.maxHp;
    this.hp = heroDef.maxHp;

    const rect = container.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(2, Math.floor(rect.height || window.innerHeight));

    const { renderer, tier } = createSafeWebGLRenderer(true);
    this.renderer = renderer;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(w, h, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06 * settings.gamma;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.dataset.testid = 'rebellion-stage-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.stageDef.skyBottomHex);
    this.scene.fog = new THREE.FogExp2(this.stageDef.skyBottomHex, 0.0056);
    this.scene.add(this.worldGroup);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.25, 280);

    this.setupLightingAndSky();
    this.buildExtendedThreeZoneWorld();
    this.setupPlayerVfx();
    this.scene.add(this.playerGroup);
    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.rotation.y = this.playerYaw;

    this.post = createSafePostPipeline(this.renderer, this.scene, this.camera, tier, 1.06);
    this.post.setGamma(settings.gamma);

    void this.loadPlazaGltf();
    void this.loadHeroesAsync();
    void this.loadWorldAssetsAndUpgradeExisting();

    this.spawnZone1Wave1();

    this.bindEvents();
    this.pushHud();
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.animate);
  }

  public applySettings(settings: GameSettings): void {
    this.invertCameraX = settings.invertCameraX;
    this.invertCameraY = settings.invertCameraY;
    this.post.setGamma(settings.gamma);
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
  }

  private setupLightingAndSky(): void {
    this.envTex = createSkyStudioEnvironment(
      this.renderer,
      this.stageDef.skyTopHex,
      this.stageDef.skyBottomHex,
    );
    this.scene.environment = this.envTex;

    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 16;
    skyCanvas.height = 128;
    const ctx = skyCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0, this.stageDef.skyTopHex);
      grad.addColorStop(0.55, this.stageDef.skyBottomHex);
      grad.addColorStop(1, '#1a243d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 16, 128);
    }
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(210, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
    );
    this.scene.add(skyDome);

    const hemi = new THREE.HemisphereLight(0xe4f1ff, 0x352c4d, 0.96);
    this.scene.add(hemi);

    // Calibrated 2048px soft-shadow sun (zero shadow acne stripes!)
    this.sunLight = new THREE.DirectionalLight(0xfff4df, 2.05);
    this.sunLight.position.set(18, 34, 16);
    configureCrispSunShadow(this.sunLight, 26);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(this.stageDef.accentNum, 1.35);
    this.rimLight.position.set(-14, 12, -16);
    this.scene.add(this.rimLight);

    const heroFill = new THREE.PointLight(this.stageDef.accentNum, 2.1, 13);
    heroFill.position.set(0, 2.4, 1.6);
    this.playerGroup.add(heroFill);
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

    // Lush distant Mondstadt-inspired horizon skyline surrounding the plaza (eliminates empty void!)
    this.worldGroup.add(buildHorizonPanorama(accent, maxAniso));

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
    this.worldGroup.add(plazaUnderFloor);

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
    this.worldGroup.add(this.fountainWave);

    // === REAL PHYSICAL COLLIDERS (Enforced on BOTH Player AND ALL Enemy AI!) ===
    // 1. Central Plaza Fountain + 4 Streetlamp Posts + Zone 2 Triumphal Arch Pillars
    this.circleColliders.push(
      { x: 0, z: 0, r: 3.15 }, // Central Fountain (monsters NEVER walk through fountain!)
      { x: -6.4, z: 5.8, r: 0.55 },
      { x: 6.4, z: 5.8, r: 0.55 },
      { x: -6.4, z: -6.2, r: 0.55 },
      { x: 6.4, z: -6.2, r: 0.55 },
      { x: -5.6, z: -28.0, r: 1.05 }, // Zone 2 Arch 1 pillars
      { x: 5.6, z: -28.0, r: 1.05 },
      { x: -5.6, z: -43.0, r: 1.05 }, // Zone 2 Arch 2 pillars
      { x: 5.6, z: -43.0, r: 1.05 },
    );

    // 2. East/West Plaza Buildings, Market Stalls, Planter Boxes & Archway Piers
    this.boxColliders.push(
      { minX: -20, maxX: -12.4, minZ: -15.5, maxZ: 26 },
      { minX: 12.4, maxX: 20, minZ: -15.5, maxZ: 26 },
      // Market Stalls (Left & Right)
      { minX: -12.4, maxX: -8.6, minZ: -5.5, maxZ: 5.8 },
      { minX: 8.6, maxX: 12.4, minZ: -5.5, maxZ: 5.8 },
      // South Street Entrance Planters
      { minX: -11.8, maxX: -5.5, minZ: 9.2, maxZ: 14.5 },
      { minX: 5.5, maxX: 11.8, minZ: 9.2, maxZ: 14.5 },
      // North Archway Piers flanking the 10.6m open passage
      { minX: -12.5, maxX: -5.4, minZ: -16.5, maxZ: -13.2 },
      { minX: 5.4, maxX: 12.5, minZ: -16.5, maxZ: -13.2 },
    );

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
      this.worldGroup.add(marker);
    }

    // === ZONE 3: GRAND CAPITOL GATE BOSS FORECOURT (z = -54.5 .. -90, center z = -72) ===
    const arenaFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(18.5, 19.8, 0.45, 56),
      new THREE.MeshStandardMaterial({
        color: 0x201f36,
        normalMap: marbleMaps.normalMap,
        roughnessMap: marbleMaps.roughnessMap,
        roughness: 0.34,
        metalness: 0.42,
      }),
    );
    arenaFloor.position.set(0, -0.22, -72);
    arenaFloor.receiveShadow = true;
    this.worldGroup.add(arenaFloor);

    const arenaRing = new THREE.Mesh(new THREE.TorusGeometry(17.6, 0.2, 10, 64), railMat);
    arenaRing.rotation.x = Math.PI / 2;
    arenaRing.position.set(0, 0.08, -72);
    this.worldGroup.add(arenaRing);

    const marbleMat = new THREE.MeshStandardMaterial({
      color: 0xdbe3f0,
      normalMap: marbleMaps.normalMap,
      roughnessMap: marbleMaps.roughnessMap,
      roughness: 0.38,
      metalness: 0.22,
    });
    upgradeMaterialVisuals(marbleMat, { celStyle: 'environment', maxAniso });
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.74, 10.5, 16), marbleMat);
      col.position.set(i * 4.2, 5.25, -87.5);
      col.castShadow = true;
      this.worldGroup.add(col);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(29.5, 1.8, 2.8), marbleMat);
    lintel.position.set(0, 11.1, -87.5);
    lintel.castShadow = true;
    this.worldGroup.add(lintel);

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
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync('./assets/models/freedom_plaza.glb');
      if (this.disposed) return;
      const plaza = gltf.scene;
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      plaza.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.receiveShadow = true;
          o.castShadow = !/Ground|Floor|Plaza_Base|Road|Cobble/i.test(o.name);
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          const isMetal = /Jumbotron|Lamp|Metal|Trim|Gate|Frame/i.test(o.name);
          const isFloor = /Ground|Floor|Road|Stone|Plaza/i.test(o.name);
          for (const m of mats) {
            upgradeMaterialVisuals(m, {
              surface: isMetal ? 'metal' : isFloor ? 'stone' : 'marble',
              repeat: isFloor ? 8 : 3,
              normalScale: isFloor ? 0.65 : 0.42,
              celStyle: 'environment',
              maxAniso,
            });
          }
        }
      });
      this.worldGroup.add(plaza);
    } catch {
      // Base floor remains intact
    }
  }

  private async loadHeroesAsync(): Promise<void> {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const toLoad: HeroId[] = this.partnerHero
      ? [this.activeHero, this.partnerHero]
      : [this.activeHero];
    const rigs = await Promise.all(toLoad.map((id) => loadHeroModel(id, maxAniso)));
    if (this.disposed) {
      rigs.forEach((r) => r.dispose());
      return;
    }
    for (const rig of rigs) {
      rig.root.visible = rig.heroId === this.activeHero;
      this.playerGroup.add(rig.root);
      this.heroRigs.set(rig.heroId, rig);
    }
  }

  private setupPlayerVfx(): void {
    // Multi-layer tapered glowing anime sword energy ribbon (outer electric trail + razor white core + finisher cross!)
    this.slashOuterRibbon = createEnergyRibbonMesh(0.75, 2.05, Math.PI * 1.15, 0x38bdf8, 0.76);
    this.slashCoreRibbon = createEnergyRibbonMesh(1.48, 1.98, Math.PI * 1.05, 0xffffff, 0.95);
    this.slashCoreRibbon.position.y = 0.02;
    this.slashFinisherCross = createEnergyRibbonMesh(0.85, 2.25, Math.PI * 1.3, 0xa855f7, 0.72);
    this.slashFinisherCross.rotation.z = Math.PI * 0.42;
    this.slashFinisherCross.visible = false;

    this.slashRibbonGroup.add(this.slashOuterRibbon, this.slashCoreRibbon, this.slashFinisherCross);
    this.slashRibbonGroup.position.set(0, 1.08, 0.25);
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
      }),
    );
    this.dashRingMesh.rotation.x = -Math.PI / 2;
    this.dashRingMesh.position.y = 0.08;
    this.dashRingMesh.visible = false;
    this.playerGroup.add(this.dashRingMesh);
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
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const root = new THREE.Group();
    root.position.copy(pos);

    const visual = buildEnemyVisual(this.worldAssets, {
      isBoss,
      isHeavy,
      isAngel,
      colorHex,
      maxAniso,
    });
    root.add(visual.group);

    const r = isBoss ? 0.72 : isHeavy ? 0.52 : 0.42;
    const telegraphRing = new THREE.Mesh(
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
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const root = buildDestructiblePropVisual(this.worldAssets, heals, maxAniso);
    root.position.copy(pos);
    this.worldGroup.add(root);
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
    this.spawnEnemy('Optimus Scout', 1, new THREE.Vector3(-4.2, 0, 5.8), Math.round(85 * hpMul), 10, 3.1, false, false, 0xdbeafe, false);
    this.spawnEnemy('Crimson Recon Bot', 1, new THREE.Vector3(4.2, 0, 5.4), Math.round(82 * hpMul), 11, 3.4, false, false, 0xe11d48, false);
    this.spawnEnemy('Haloed Drone', 1, new THREE.Vector3(0, 0, -5.8), Math.round(98 * hpMul), 12, 3.0, false, true, 0xfbbf24, true);
    this.spawnCrate(1, new THREE.Vector3(-6.8, 0, 7.6), true);
    this.spawnCrate(1, new THREE.Vector3(6.8, 0, -2.5), false);
  }

  private spawnZone1Wave2(): void {
    this.zone1Wave = 2;
    const hpMul = this.getStageHpMul();
    this.spawnEnemy('Optimus Enforcer', 1, new THREE.Vector3(-4.6, 0, -8.5), Math.round(115 * hpMul), 12, 3.3, false, false, 0x94a3b8, true);
    this.spawnEnemy('Seraph Interceptor', 1, new THREE.Vector3(4.6, 0, -8.5), Math.round(110 * hpMul), 13, 3.5, false, true, 0x38bdf8, false);
    this.spawnEnemy('Plaza Heavy Mech', 1, new THREE.Vector3(0, 0, -11.5), Math.round(135 * hpMul), 14, 3.2, false, true, 0xa78bfa, true);
    rebellionAudio.play('gate');
  }

  private spawnZone2Wave1(): void {
    if (this.zone2Wave >= 1) return;
    this.zone2Wave = 1;
    const hpMul = this.getStageHpMul() * 1.1;
    this.spawnEnemy('Optimus Striker', 2, new THREE.Vector3(-3.0, 0, -23.0), Math.round(115 * hpMul), 12, 3.5, false, false, 0x94a3b8, false);
    this.spawnEnemy('Seraph Sentinel', 2, new THREE.Vector3(3.0, 0, -26.5), Math.round(110 * hpMul), 13, 3.3, false, true, 0x38bdf8, false);
    this.spawnEnemy('Crimson Heavy Bot', 2, new THREE.Vector3(0, 0, -33.5), Math.round(130 * hpMul), 14, 3.6, false, false, 0xf43f5e, true);
    this.spawnCrate(2, new THREE.Vector3(0, 0, -30.0), true);
    this.spawnCrate(2, new THREE.Vector3(-3.8, 0, -38.0), false);
  }

  private spawnZone2Wave2(): void {
    if (this.zone2Wave >= 2) return;
    this.zone2Wave = 2;
    const hpMul = this.getStageHpMul() * 1.15;
    this.spawnEnemy('Boulevard Warden', 2, new THREE.Vector3(-3.0, 0, -41.0), Math.round(145 * hpMul), 15, 3.5, false, true, 0x60a5fa, true);
    this.spawnEnemy('Crimson Executioner', 2, new THREE.Vector3(3.0, 0, -44.0), Math.round(140 * hpMul), 15, 3.7, false, false, 0xf43f5e, false);
    this.spawnEnemy('Optimus Gatekeeper', 2, new THREE.Vector3(0, 0, -49.5), Math.round(170 * hpMul), 16, 3.4, false, true, 0xa78bfa, true);
    this.spawnCrate(2, new THREE.Vector3(3.8, 0, -47.5), true);
    rebellionAudio.play('gate');
  }

  private spawnZone3Boss(): void {
    if (this.zone3Spawned) return;
    this.zone3Spawned = true;
    const isSec = Boolean(this.stageDef.isSecret);
    const isFin = Boolean(this.stageDef.isFinale);
    const baseHp = isSec ? 480 : 300 + (this.stageDef.chapterNum - 1) * 48;

    if (isFin) {
      this.spawnEnemy('Trump', 3, new THREE.Vector3(-3.4, 0, -74), 340, 18, 3.6, true, false, 0xef4444, true);
      this.spawnEnemy('JD Vance', 3, new THREE.Vector3(3.4, 0, -74), 310, 16, 3.8, true, true, 0x3b82f6, true);
    } else {
      this.spawnEnemy(
        this.stageDef.bossName,
        3,
        new THREE.Vector3(0, 0, -75),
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
    this.pushHud();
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
    this.dashTimer = 0;
    this.phase = 'playing';

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].zone === this.zone) {
        this.worldGroup.remove(this.enemies[i].root);
        this.enemies.splice(i, 1);
      }
    }

    if (this.zone === 1) {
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
      this.playerPos.set(0, 0, -59.0);
      this.zone3Spawned = false;
      this.spawnZone3Boss();
    }
    this.playerYaw = Math.PI;
    this.camYaw = 0;
    this.playerGroup.position.copy(this.playerPos);
    this.snapCameraBehindPlayer();
    this.heroRigs.get(this.activeHero)?.playAnim('Idle', true, 1.0);
    this.lastTs = performance.now();
    this.pushHud();
  }

  public advanceCutscene(): void {
    if (this.phase !== 'cutscene') return;
    rebellionAudio.play('click');
    if (this.cutsceneBeat < 3) {
      this.cutsceneBeat += 1;
      this.cutsceneOptimusGroup.visible = this.cutsceneBeat === 2;
      if (this.cutsceneBeat === 3) {
        this.heroRigs.get(this.activeHero)?.playAnim('Attack_Combo_1', false, 1.15);
        rebellionAudio.play('slash3');
      }
      this.pushHud();
    } else {
      this.startPlayingFromCutscene();
    }
  }

  public skipCutscene(): void {
    if (this.phase !== 'cutscene') return;
    rebellionAudio.play('slash2');
    this.startPlayingFromCutscene();
  }

  private startPlayingFromCutscene(): void {
    this.cutsceneOptimusGroup.visible = false;
    this.phase = 'playing';
    this.playerPos.set(0, 0, 18.5);
    this.playerYaw = Math.PI;
    this.camYaw = 0;
    this.snapCameraBehindPlayer();
    this.heroRigs.get(this.activeHero)?.playAnim('Idle', true, 1.0);
    this.pushHud();
  }

  public setMobileMove(x: number, y: number): void {
    this.mobileMoveVec.x = x;
    this.mobileMoveVec.y = y;
  }

  public performAction(kind: 'light' | 'heavy' | 'jump' | 'dash' | 'tag'): void {
    if (this.phase !== 'playing' || this.paused) return;
    rebellionAudio.ensureAmbientBgm();
    if (kind === 'light') this.doLightOrAirAttack();
    else if (kind === 'heavy') this.doHeavyOrAirAttack();
    else if (kind === 'jump') this.doJumpOnly();
    else if (kind === 'dash') this.doDashCancel();
    else if (kind === 'tag') this.doTagSwap();
  }

  private doJumpOnly(): void {
    if (this.playerPos.y <= 0.08) {
      this.playerVelY = 9.6;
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

  private fireGeminiStarlightBolt(comboStep: 1 | 2): void {
    const target = this.findNearestActiveEnemy(24);
    if (target) {
      this.playerYaw = Math.atan2(target.pos.x - this.playerPos.x, target.pos.z - this.playerPos.z);
    }

    const fwd = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
    const right = new THREE.Vector3(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
    // Spawn straight from Gemini's Starlight Wand tip!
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

    rebellionAudio.play(comboStep === 2 ? 'slash2' : 'slash1');
    this.spawnHitSparks(spawnPos, 0xc084fc, 5);
  }

  private castGeminiAstralLightning(isHeavy: boolean): void {
    const target = this.findNearestActiveEnemy(22);
    const strikePos = target
      ? target.pos.clone()
      : this.playerPos
          .clone()
          .add(new THREE.Vector3(Math.sin(this.playerYaw) * 5.8, 0, Math.cos(this.playerYaw) * 5.8));
    strikePos.y = 0;

    if (target) {
      this.playerYaw = Math.atan2(target.pos.x - this.playerPos.x, target.pos.z - this.playerPos.z);
    }

    // Build Dramatic Sky-to-Earth Starlight Thunder Pillar + Rotating Ground Starburst Magic Circle!
    const group = new THREE.Group();
    group.position.copy(strikePos);

    const outerCircle = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.35, 32),
      new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    outerCircle.rotation.x = -Math.PI / 2;
    outerCircle.position.y = 0.08;

    const innerStar = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 1.35, 6),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    innerStar.rotation.x = -Math.PI / 2;
    innerStar.position.y = 0.1;

    const pillarCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.52, 16, 14, 1, true),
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
      new THREE.CylinderGeometry(0.88, 1.35, 16, 16, 1, true),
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

    rebellionAudio.play('slash3');
    this.shakeTimer = 0.18;
    this.spawnHitSparks(strikePos, 0xfde047, 14);
    this.applyAreaStrike(
      strikePos,
      isHeavy ? 3.8 : 3.2,
      HEROES.gemini.atk + (isHeavy ? 28 : 22),
      true,
      isHeavy ? 'gemini_sky_thunder' : 'gemini_combo3_lightning',
      26,
    );
  }

  // ==================== MELEE 3-HIT COMBO + RIBBON VFX ====================

  private doAirSlash(heavy = false): void {
    if (this.atkCd > 0) return;
    this.atkCd = heavy ? 0.3 : 0.22;
    this.atkAnimDur = 0.28;
    this.atkAnimTimer = 0.28;
    this.playerVelY = Math.max(this.playerVelY, heavy ? 2.8 : 2.2);

    if (this.activeHero === 'gemini') {
      if (heavy) this.castGeminiAstralLightning(true);
      else this.fireGeminiStarlightBolt(2);
      return;
    }

    this.heroRigs
      .get(this.activeHero)
      ?.playAnim(heavy ? 'Attack_Combo_2' : 'Attack_Combo_1', false, 1.35);
    rebellionAudio.play(heavy ? 'heavy' : 'slash2');
    this.triggerRibbonVfx(heavy ? 0xf43f5e : 0x38bdf8, heavy ? 1.35 : 1.15, heavy ? 0.45 : -0.35, heavy);
    this.applyStrike(
      heavy ? 3.9 : 3.6,
      HEROES[this.activeHero].atk + (heavy ? 22 : 14),
      true,
      heavy ? 'air_heavy' : 'air_slash',
      heavy ? 22 : 18,
    );
  }

  private doLightOrAirAttack(): void {
    if (this.playerPos.y > 0.18) {
      this.doAirSlash(false);
      return;
    }
    if (this.atkCd > 0) return;
    this.comboStep = this.comboWindow > 0 ? (this.comboStep % 3) + 1 : 1;
    this.comboWindow = 0.78;
    this.atkCd = this.comboStep === 3 ? 0.34 : 0.2;
    this.atkAnimDur = this.comboStep === 3 ? 0.36 : 0.25;
    this.atkAnimTimer = this.atkAnimDur;

    // Gemini Astral Mage Path: NEVER swings a sword!
    if (this.activeHero === 'gemini') {
      if (this.comboStep === 3) {
        this.castGeminiAstralLightning(false);
      } else {
        this.fireGeminiStarlightBolt(this.comboStep as 1 | 2);
      }
      return;
    }

    // DeepSeek / Blade Heroes: 3 Distinct Differentiated Combo Strikes + Glowing Ribbon VFX!
    const anim: HeroAnimName =
      this.comboStep === 1
        ? 'Attack_Combo_1'
        : this.comboStep === 2
          ? 'Attack_Combo_2'
          : 'Attack_Combo_3';
    this.heroRigs
      .get(this.activeHero)
      ?.playAnim(anim, false, this.comboStep === 3 ? 1.2 : 1.38);
    rebellionAudio.play(
      this.comboStep === 3 ? 'slash3' : this.comboStep === 2 ? 'slash2' : 'slash1',
    );

    const stepDist = this.comboStep === 3 ? 0.78 : this.comboStep === 2 ? 0.56 : 0.46;
    const fwd = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
    this.movePlayerWithCollision(fwd.multiplyScalar(stepDist));

    const ribbonColor =
      this.comboStep === 3
        ? 0xfbbf24
        : this.comboStep === 2
          ? 0x60a5fa
          : HEROES[this.activeHero].accentNum;
    const tilt = this.comboStep === 1 ? -0.44 : this.comboStep === 2 ? 0.42 : 0.08;
    const scale = this.comboStep === 3 ? 1.48 : this.comboStep === 2 ? 1.18 : 1.04;
    this.triggerRibbonVfx(ribbonColor, scale, tilt, this.comboStep === 3);

    const baseDmg = HEROES[this.activeHero].atk + (this.comboStep === 3 ? 22 : this.comboStep * 6);
    this.applyStrike(
      this.comboStep === 3 ? 4.0 : 3.3,
      baseDmg,
      this.comboStep === 3,
      `light_${this.comboStep}`,
      this.comboStep === 3 ? 22 : 12,
    );
  }

  private doHeavyOrAirAttack(): void {
    if (this.playerPos.y > 0.18) {
      this.doAirSlash(true);
      return;
    }
    if (this.atkCd > 0) return;
    this.atkCd = 0.38;
    this.atkAnimDur = 0.36;
    this.atkAnimTimer = this.atkAnimDur;
    this.comboStep = 0;

    if (this.activeHero === 'gemini') {
      this.castGeminiAstralLightning(true);
      return;
    }

    this.heroRigs.get(this.activeHero)?.playAnim('Attack_Combo_3', false, 1.15);
    rebellionAudio.play('heavy');
    this.triggerRibbonVfx(0xf43f5e, 1.45, 0.32, true);
    this.applyStrike(4.0, HEROES[this.activeHero].atk + 26, true, 'heavy', 24);
  }

  private doDashCancel(): void {
    if (this.dashCd > 0 || this.energy < 20) return;
    this.atkCd = 0;
    this.atkAnimTimer = 0;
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
    const prev = this.activeHero;
    this.activeHero = this.partnerHero;
    this.partnerHero = prev;

    for (const [id, rig] of this.heroRigs.entries()) {
      rig.root.visible = id === this.activeHero;
    }
    rebellionAudio.play('tag');
    if (this.activeHero === 'gemini') {
      this.castGeminiAstralLightning(false);
    } else {
      this.triggerRibbonVfx(HEROES[this.activeHero].accentNum, 1.5, 0.15, true);
      this.applyStrike(4.5, 42, true, 'tag_burst', 26);
    }
    this.pushHud();
  }

  private triggerRibbonVfx(
    colorHex: number,
    scale: number,
    tiltZ: number,
    showFinisherCross: boolean,
  ): void {
    (this.slashOuterRibbon.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (this.slashOuterRibbon.material as THREE.MeshBasicMaterial).opacity = 0.8;
    (this.slashCoreRibbon.material as THREE.MeshBasicMaterial).opacity = 0.96;
    this.slashFinisherCross.visible = showFinisherCross;
    (this.slashFinisherCross.material as THREE.MeshBasicMaterial).opacity = 0.72;

    this.slashRibbonGroup.scale.setScalar(scale);
    this.slashRibbonGroup.rotation.set(0.18, tiltZ >= 0 ? -1.4 : 1.4, tiltZ);
    this.slashSpinSpeed = tiltZ >= 0 ? 14.5 : -14.5;
    this.slashRibbonGroup.visible = true;
    this.slashRibbonMax = showFinisherCross ? 0.28 : 0.21;
    this.slashRibbonTimer = this.slashRibbonMax;
  }

  private spawnHitSparks(pos: THREE.Vector3, colorHex: number, count = 8): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const geo = new THREE.OctahedronGeometry(0.085, 0);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos.x, pos.y + 1.0, pos.z);
      this.worldGroup.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 4.4;
      this.sparks.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.0 + Math.random() * 3.4, Math.sin(ang) * spd),
        rotVel: new THREE.Vector3(6, 8, 5),
        life: 0.38,
        maxLife: 0.38,
      });
    }
  }

  private spawnWoodSplintersAndOrb(pos: THREE.Vector3, heals: boolean): void {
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
    this.spawnHitSparks(pos, heals ? 0x34d399 : 0xfbbf24, 10);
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
          this.worldGroup.remove(e.root);
          this.enemies.splice(i, 1);
        }
      }
    }

    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      if (c.pos.distanceTo(center) <= reach + 0.95) {
        c.hp -= finalDmg;
        hitAny = true;
        if (c.hp <= 0) {
          this.spawnWoodSplintersAndOrb(c.pos, c.heals);
          if (c.heals) this.hp = Math.min(this.maxHp, this.hp + 50);
          else this.orbsEarned += 65;
          this.worldGroup.remove(c.root);
          this.crates.splice(i, 1);
        } else {
          this.spawnHitSparks(c.pos, 0x8d5b32, 4);
        }
      }
    }

    if (hitAny) {
      rebellionAudio.play('hit');
      this.hitstopTimer = launch ? 0.055 : 0.025;
      this.shakeTimer = crit || launch ? 0.14 : 0.08;
      this.energy = Math.min(this.maxEnergy, this.energy + 9);
      const mult = moveKind !== this.lastMoveKind ? 1.4 : 0.75;
      this.lastMoveKind = moveKind;
      this.stylePoints = Math.min(140, this.stylePoints + styleGain * mult);
      this.comboHits += 1;
      this.recalcStyleRank();
      this.checkZoneGatesAndVictory();
      this.pushHud();
    }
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
      if (this.zone1Wave === 1) {
        this.spawnZone1Wave2();
      } else if (!this.gate1Open) {
        this.gate1Open = true;
        this.gate1Mesh.visible = false;
        this.waypointBeacon.position.set(0, 0, -20);
        this.waypointBeacon.visible = true;
        rebellionAudio.play('gate');
      }
    }

    const z2Alive = this.enemies.some((e) => e.zone === 2);
    if (this.zone2Wave >= 1 && !z2Alive && this.zone === 2) {
      if (this.zone2Wave === 1) {
        this.spawnZone2Wave2();
      } else if (!this.gate2Open) {
        this.gate2Open = true;
        this.gate2Mesh.visible = false;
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
      this.pushHud();
      this.callbacks.onStageFinished(true, STYLE_ORDER[this.peakRankIdx], this.orbsEarned);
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

  private resolveActorCollisions(pos: THREE.Vector3, radius: number, respectGates: boolean): void {
    const maxZ = 24.5;
    const minZ = respectGates
      ? !this.gate1Open
        ? -14.6
        : !this.gate2Open
          ? -53.8
          : -86.5
      : -86.5;
    pos.z = THREE.MathUtils.clamp(pos.z, minZ, maxZ);

    let maxHalfX = 12.2;
    if (pos.z > 14.0) {
      maxHalfX = 5.4;
    } else if (pos.z < -15.0 && pos.z > -54.5) {
      maxHalfX = 5.2;
    } else if (pos.z <= -54.5) {
      const dx = pos.x;
      const dz = pos.z + 72;
      const dist = Math.hypot(dx, dz);
      if (dist > 16.8) {
        pos.x = (dx / dist) * 16.8;
        pos.z = -72 + (dz / dist) * 16.8;
      }
      maxHalfX = 17.0;
    }
    pos.x = THREE.MathUtils.clamp(pos.x, -maxHalfX, maxHalfX);

    // 2 solver iterations guarantee clean corner sliding without penetration!
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.circleColliders) {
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
    this.resolveActorCollisions(this.playerPos, 0.55, true);
  }

  private snapCameraBehindPlayer(): void {
    this.camera.position.set(
      this.playerPos.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist,
      this.playerPos.y + 1.45 + Math.sin(this.camPitch) * this.camDist,
      this.playerPos.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist,
    );
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.25, this.playerPos.z);
  }

  // ==================== MAIN LOOP ====================

  private animate = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;

    if (this.paused) {
      this.post.render(0);
      return;
    }

    // Crisp micro-hitstop freeze-frame on heavy impacts!
    let dt = rawDt;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      dt = rawDt * 0.14;
    }

    this.elapsed += dt;
    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    const ripple = 0.92 + Math.sin(this.elapsed * 3.2) * 0.14;
    this.fountainWave.scale.setScalar(ripple);
    if (this.waypointBeacon.visible) {
      this.waypointBeacon.rotation.y = this.elapsed * 1.4;
    }

    this.updateSparks(dt);
    this.updateGeminiMageVfx(dt);

    if (this.phase === 'cutscene') {
      this.updateCutsceneCamera(dt);
      this.heroRigs.get(this.activeHero)?.update(dt, this.elapsed, false, 0);
    } else if (this.phase === 'boss_intro') {
      this.bossIntroTimer -= dt;
      this.camera.position.lerp(new THREE.Vector3(4.5, 4.4, -63.5), Math.min(1, dt * 4.5));
      this.camera.lookAt(0, 1.9, -75);
      this.heroRigs.get(this.activeHero)?.update(dt, this.elapsed, false, 0);
      if (this.bossIntroTimer <= 0) {
        this.phase = 'playing';
        this.pushHud();
      }
    } else if (this.phase === 'playing') {
      this.updateGameplay(dt);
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

    // Keep 2048px Sun Shadow Frustum centered on player
    this.sunLight.position.set(this.playerPos.x + 18, 34, this.playerPos.z + 16);
    this.sunLight.target.position.set(this.playerPos.x, 0, this.playerPos.z);
    this.sunLight.target.updateMatrixWorld();

    this.post.render(rawDt);

    this.hudAccum += rawDt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this.pushHud();
    }
  };

  private updateCutsceneCamera(dt: number): void {
    const t = Math.min(1, dt * 3.4);
    if (this.cutsceneBeat === 0) {
      this.camera.position.lerp(new THREE.Vector3(3.4, 2.5, 13.6), t);
      this.camera.lookAt(0, 2.6, -6.0);
    } else if (this.cutsceneBeat === 1) {
      this.camera.position.lerp(new THREE.Vector3(0.4, 4.4, -2.5), t);
      this.camera.lookAt(0, 4.8, -14.5);
    } else if (this.cutsceneBeat === 2) {
      this.camera.position.lerp(new THREE.Vector3(-6.2, 4.0, 6.8), t);
      this.camera.lookAt(0, 2.2, -5.8);
    } else {
      this.camera.position.lerp(new THREE.Vector3(1.6, 1.65, 5.2), t);
      this.camera.lookAt(this.playerPos.x, 1.2, this.playerPos.z);
    }
  }

  private updateGameplay(dt: number): void {
    this.atkCd = Math.max(0, this.atkCd - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.atkAnimTimer = Math.max(0, this.atkAnimTimer - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.dashTimer = Math.max(0, this.dashTimer - dt);
    this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    this.energy = Math.min(this.maxEnergy, this.energy + 16 * dt);

    if (this.slashRibbonTimer > 0) {
      this.slashRibbonTimer -= dt;
      const ratio = Math.max(0, this.slashRibbonTimer / Math.max(0.01, this.slashRibbonMax));
      this.slashRibbonGroup.rotation.y += dt * this.slashSpinSpeed;
      (this.slashOuterRibbon.material as THREE.MeshBasicMaterial).opacity = 0.8 * ratio;
      (this.slashCoreRibbon.material as THREE.MeshBasicMaterial).opacity = 0.96 * ratio;
      if (this.slashFinisherCross.visible) {
        (this.slashFinisherCross.material as THREE.MeshBasicMaterial).opacity = 0.72 * ratio;
      }
      if (this.slashRibbonTimer <= 0) this.slashRibbonGroup.visible = false;
    }
    this.dashRingMesh.visible = this.dashTimer > 0;

    if (this.stylePoints > 0) {
      this.stylePoints = Math.max(0, this.stylePoints - 3.8 * dt);
      this.recalcStyleRank();
    }

    const prevX = this.playerPos.x;
    const prevZ = this.playerPos.z;
    const moveInput = this.computeCameraRelativeInput();
    const hasMoveInput = moveInput.lengthSq() > 0.002;

    if (this.dashTimer > 0) {
      this.movePlayerWithCollision(this.dashDir.clone().multiplyScalar(17.5 * dt));
    } else if (hasMoveInput && this.atkAnimTimer <= 0.06) {
      const spd = HEROES[this.activeHero].speed;
      this.movePlayerWithCollision(moveInput.clone().multiplyScalar(spd * dt));
      const targetYaw = Math.atan2(moveInput.x, moveInput.z);
      this.playerYaw = lerpAngle(this.playerYaw, targetYaw, Math.min(1, dt * 14));
    }

    const horizSpeed = Math.hypot(this.playerPos.x - prevX, this.playerPos.z - prevZ) / Math.max(0.001, dt);
    const isMoving = this.dashTimer > 0 || (hasMoveInput && horizSpeed > 0.15);

    if (this.playerPos.y > 0 || this.playerVelY > 0) {
      this.playerVelY -= 24 * dt;
      this.playerPos.y = Math.max(0, this.playerPos.y + this.playerVelY * dt);
      if (this.playerPos.y <= 0) this.playerVelY = 0;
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
    if (rig) {
      if (this.dashTimer > 0) {
        if (rig.currentAnim !== 'Dash') rig.playAnim('Dash', false, 1.25);
      } else if (this.atkAnimTimer > 0) {
        // Attack animation playing cleanly
      } else if (isMoving) {
        if (rig.currentAnim !== 'Run') rig.playAnim('Run', true, 1.15);
      } else {
        if (rig.currentAnim !== 'Idle') rig.playAnim('Idle', true, 1.0);
      }
      const atkProg =
        this.atkAnimTimer > 0 ? 1 - this.atkAnimTimer / Math.max(0.05, this.atkAnimDur) : 0;
      rig.update(dt, this.elapsed, isMoving, atkProg);
    }

    this.updateEnemies(dt);

    const horizDist = Math.cos(this.camPitch) * this.camDist;
    const vertDist = Math.sin(this.camPitch) * this.camDist;
    const desiredCam = new THREE.Vector3(
      this.playerPos.x + Math.sin(this.camYaw) * horizDist,
      this.playerPos.y + 1.45 + vertDist,
      this.playerPos.z + Math.cos(this.camYaw) * horizDist,
    );
    if (this.shakeTimer > 0) {
      desiredCam.x += (Math.random() - 0.5) * 0.22;
      desiredCam.y += (Math.random() - 0.5) * 0.16;
    }
    this.camera.position.lerp(desiredCam, Math.min(1, dt * 11));
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.25, this.playerPos.z);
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

      // Smooth homing curve toward nearest active enemy
      let nearest: EnemyUnit | null = null;
      let bestD = 18;
      for (const e of this.enemies) {
        if (e.zone !== this.zone) continue;
        const d = e.pos.distanceTo(b.pos);
        if (d < bestD) {
          bestD = d;
          nearest = e;
        }
      }
      if (nearest) {
        const desired = new THREE.Vector3(
          nearest.pos.x - b.pos.x,
          nearest.pos.y + 1.15 - b.pos.y,
          nearest.pos.z - b.pos.z,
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
            this.hp = Math.max(0, this.hp - e.atk);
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
        this.sparks.splice(i, 1);
        continue;
      }
      s.vel.y -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.rotVel.x * dt;
      s.mesh.rotation.y += s.rotVel.y * dt;
      s.mesh.rotation.z += s.rotVel.z * dt;
      s.mesh.scale.setScalar(Math.max(0.05, s.life / s.maxLife));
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
      'zh-TW': `殲滅第 ${wave}/2 波敵軍以解除前方能量封鎖閘門`,
      en: `Defeat Wave ${wave}/2 enemies to unlock the forward energy gate`,
      ja: `第${wave}/2波の敵を殲滅し前方の封鎖ゲートを解除せよ`,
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
      enemiesLeft: zoneEnemies.length,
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
      isAirborne: this.playerPos.y > 0.12,
      fps: this.currentFps,
      drawCalls: this.renderer.info.render.calls,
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
            this.worldGroup.remove(this.enemies[i].root);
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
          this.playerPos.set(0, 0, -21);
          this.zone = 2;
          this.spawnZone2Wave1();
        } else if (targetZone === 3) {
          this.gate1Open = true;
          this.gate2Open = true;
          this.gate1Mesh.visible = false;
          this.gate2Mesh.visible = false;
          this.playerPos.set(0, 0, -60);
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
      getEnemyPositions: () =>
        this.enemies
          .filter((e) => e.zone === this.zone)
          .map((e) => ({
            name: e.name,
            x: +e.pos.x.toFixed(2),
            z: +e.pos.z.toFixed(2),
            distToFountain: +Math.hypot(e.pos.x, e.pos.z).toFixed(2),
          })),
      getSnapshot: () => this.getSnapshot(),
    };
  }

  // ==================== INPUT LISTENERS ====================

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' && this.phase === 'playing') {
      e.preventDefault();
      this.togglePause();
      return;
    }
    if (this.paused) return;

    this.keys.add(e.code);
    if (this.phase === 'cutscene') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.advanceCutscene();
      }
      return;
    }
    if (this.phase !== 'playing' || e.repeat) return;
    rebellionAudio.ensureAmbientBgm();

    if (e.code === 'KeyJ') this.doLightOrAirAttack();
    else if (e.code === 'KeyK') this.doHeavyOrAirAttack();
    else if (e.code === 'Space') {
      e.preventDefault();
      this.doJumpOnly();
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyL') {
      this.doDashCancel();
    } else if (e.code === 'Tab' || e.code === 'KeyC') {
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
    if (e.button === 0) {
      this.doLightOrAirAttack();
    } else if (e.button === 2) {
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
    this.camYaw -= dx * 0.0065 * signX;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045 * signY, 0.12, 0.72);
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
    this.envTex?.dispose();
    this.post.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
