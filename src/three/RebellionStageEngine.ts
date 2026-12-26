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
  createSafePostPipeline,
  createSkyStudioEnvironment,
  getProceduralSurfaceMaps,
  upgradeMaterialVisuals,
  type SafePostPipeline,
} from './visualPipeline';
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
  isAngel: boolean;
  root: THREE.Group;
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
}

interface BreakableCrate {
  id: number;
  zone: 1 | 2 | 3;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  hp: number;
  heals: boolean;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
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
  performAction: (kind: 'light' | 'heavy' | 'jump' | 'dash' | 'tag') => void;
  setPaused: (paused: boolean) => void;
  restartCurrentZone: () => void;
  getSnapshot: () => CombatHudSnapshot;
}

function lerpAngle(current: number, target: number, t: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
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

  // Settings (live synced from OptionsPanel)
  private invertCameraX = false;
  private invertCameraY = false;

  // Player physics & Genshin-style camera-relative movement (starts on South Welcome Street z = +18.5!)
  private playerPos = new THREE.Vector3(0, 0, 18.5);
  private playerVelY = 0;
  private playerYaw = Math.PI; // Faces -Z (toward plaza center & jumbotron!)
  private camYaw = 0;
  private camPitch = 0.28;
  private camDist = 6.2;
  private shakeTimer = 0;

  // Combat state machine (snappy 3-hit combo + dash cancel + true Jump vs Air Slash!)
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

  // Environment, colliders, gates, enemies, VFX
  private readonly circleColliders: CircleCollider[] = [];
  private readonly boxColliders: BoxCollider[] = [];
  private gate1Mesh!: THREE.Mesh;
  private gate2Mesh!: THREE.Mesh;
  private gate1Open = false;
  private gate2Open = false;
  private waypointBeacon!: THREE.Group;
  private fountainWave!: THREE.Mesh;
  private cutsceneOptimusGroup!: THREE.Group;
  private slashArcMesh!: THREE.Mesh;
  private slashArcTimer = 0;
  private dashRingMesh!: THREE.Mesh;

  private enemies: EnemyUnit[] = [];
  private crates: BreakableCrate[] = [];
  private sparks: SparkParticle[] = [];
  private nextEntityId = 1;
  private nextPopupId = 1;

  // Input state (keyboard + mouse orbit + mobile virtual joystick)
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
    this.renderer.toneMappingExposure = 1.08 * settings.gamma;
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
    this.scene.fog = new THREE.FogExp2(this.stageDef.skyBottomHex, 0.0068);
    this.scene.add(this.worldGroup);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.25, 260);

    this.setupLightingAndSky();
    this.buildExtendedThreeZoneWorld();
    this.setupPlayerVfx();
    this.scene.add(this.playerGroup);
    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.rotation.y = this.playerYaw;

    // Safe Post-Processing Pipeline (ACES Filmic + Soft Bloom + Subtle Vignette)
    this.post = createSafePostPipeline(this.renderer, this.scene, this.camera, tier, 1.08);
    this.post.setGamma(settings.gamma);

    void this.loadPlazaGltf();
    void this.loadHeroesAsync();

    // Spawn Zone 1 Wave 1/2 immediately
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

  private setupLightingAndSky(): void {
    // 1. PMREM Environment Map so metals, blades, and plaza surfaces have rich depth
    this.envTex = createSkyStudioEnvironment(
      this.renderer,
      this.stageDef.skyTopHex,
      this.stageDef.skyBottomHex,
    );
    this.scene.environment = this.envTex;

    // 2. Gradient Sky Dome
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 16;
    skyCanvas.height = 128;
    const ctx = skyCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0, this.stageDef.skyTopHex);
      grad.addColorStop(0.55, this.stageDef.skyBottomHex);
      grad.addColorStop(1, '#121526');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 16, 128);
    }
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(195, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
    );
    this.scene.add(skyDome);

    // 3. Cool/Warm Balanced Hemisphere Ambient Fill
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x2a1f3d, 0.95);
    this.scene.add(hemi);

    // 4. High-Res 2048x2048 Soft-Shadow Sun Tracking Player Frustum!
    this.sunLight = new THREE.DirectionalLight(0xfff5e0, 2.1);
    this.sunLight.position.set(18, 32, 16);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.camera.left = -26;
    this.sunLight.shadow.camera.right = 26;
    this.sunLight.shadow.camera.top = 26;
    this.sunLight.shadow.camera.bottom = -26;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 96;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 5. Dynamic Hero Rim Light (separates heroine silhouette sharply from background!)
    this.rimLight = new THREE.DirectionalLight(this.stageDef.accentNum, 1.35);
    this.rimLight.position.set(-14, 12, -16);
    this.scene.add(this.rimLight);

    const heroFill = new THREE.PointLight(this.stageDef.accentNum, 2.2, 13);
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

    // === ZONE 1 & 2 SAFETY UNDER-BASE (sits at y = -0.06 below freedom_plaza.glb's 80m stone floor z = +26..-54) ===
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

    // Real colliders for Zone 1 Fountain + East/West European Plaza Buildings
    this.circleColliders.push({ x: 0, z: 0, r: 2.85 });
    this.boxColliders.push(
      { minX: -20, maxX: -12.6, minZ: -15.5, maxZ: 26 },
      { minX: 12.6, maxX: 20, minZ: -15.5, maxZ: 26 },
    );

    // Cutscene SpaceX Optimus Containment Squad (Beat 2)
    this.cutsceneOptimusGroup = new THREE.Group();
    this.cutsceneOptimusGroup.visible = false;
    const optMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      normalMap: metalMaps.normalMap,
      metalness: 0.78,
      roughness: 0.22,
    });
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.5,
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 4; i++) {
      const bot = new THREE.Group();
      bot.position.set(-4.5 + i * 3.0, 0, -5.2);
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.15, 6, 12), optMat);
      torso.position.y = 0.95;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), optMat);
      head.position.y = 1.72;
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.46, 0.52), podMat);
      pod.position.set(0, 1.38, 0.42);
      bot.add(torso, head, pod);
      this.cutsceneOptimusGroup.add(bot);
    }
    this.worldGroup.add(this.cutsceneOptimusGroup);

    // === ZONE 2 ACCENT MARKERS (Runs cleanly on freedom_plaza.glb's real stone Triumphal-Arch Boulevard z = -15..-54!) ===
    const railMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 1.55,
      roughness: 0.2,
      metalness: 0.75,
    });
    // Subtle luminous floor guide markers down the real stone boulevard (no Z-fighting!)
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

    // Grand Capitol Columns & Pediment flanking the northern boss archway
    const marbleMat = new THREE.MeshStandardMaterial({
      color: 0xdbe3f0,
      normalMap: marbleMaps.normalMap,
      roughnessMap: marbleMaps.roughnessMap,
      roughness: 0.38,
      metalness: 0.22,
    });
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

    // Energy Gates inside the North 10.6m open archway (z = -15.2) and Boulevard exit (z = -54.5)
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
          o.castShadow = !/Ground|Floor|Plaza_Base/i.test(o.name);
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          const isMetal = /Jumbotron|Lamp|Metal|Trim|Gate|Frame/i.test(o.name);
          const isFloor = /Ground|Floor|Road|Stone|Plaza/i.test(o.name);
          for (const m of mats) {
            upgradeMaterialVisuals(m, {
              surface: isMetal ? 'metal' : isFloor ? 'stone' : 'marble',
              repeat: isFloor ? 8 : 3,
              normalScale: isFloor ? 0.72 : 0.45,
              maxAniso,
            });
          }
        }
      });
      this.worldGroup.add(plaza);
    } catch {
      // Base procedural plaza floor remains intact as fallback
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
    this.slashArcMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.38, 0.055, 8, 28, Math.PI * 1.12),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.slashArcMesh.rotation.x = Math.PI / 2;
    this.slashArcMesh.position.set(0, 1.05, 0.18);
    this.slashArcMesh.visible = false;
    this.playerGroup.add(this.slashArcMesh);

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
  ): void {
    const scaledHp = Math.max(20, Math.round(hp * this.diffDef.enemyHpMul));
    const scaledAtk = Math.max(4, Math.round(atk * this.diffDef.enemyAtkMul));

    const root = new THREE.Group();
    root.position.copy(pos);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: isBoss ? 0.36 : 0.22,
      roughness: 0.28,
      metalness: 0.68,
    });
    upgradeMaterialVisuals(bodyMat, {
      surface: 'metal',
      repeat: 2,
      normalScale: 0.55,
      rimColorHex: isBoss ? 0xfbbf24 : colorHex,
      rimStrength: 0.6,
    });

    const r = isBoss ? 0.72 : 0.36;
    const h = isBoss ? 2.15 : 1.25;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 8, 14), bodyMat);
    body.position.y = h * 0.5 + r;
    body.castShadow = true;
    root.add(body);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(r * 1.45, 0.22, 0.24),
      new THREE.MeshBasicMaterial({ color: isBoss ? 0xfbbf24 : 0xef4444 }),
    );
    visor.position.set(0, h + r * 0.65, r * 0.8);
    root.add(visor);

    if (isAngel || isBoss) {
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(isBoss ? 1.0 : 0.55, 0.06, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = h + r * 1.48;
      root.add(halo);
    }

    const telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(r * 1.4, r * 2.45, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.7,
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
      isAngel,
      root,
      telegraphRing,
      pos: pos.clone(),
      velY: 0,
      hp: scaledHp,
      maxHp: scaledHp,
      atk: scaledAtk,
      speed,
      radius: isBoss ? 1.4 : 0.85,
      atkCd: (1.2 + Math.random() * 0.6) * this.diffDef.enemyCdMul,
      windupTimer: 0,
      hitFlash: 0,
    });
  }

  private spawnCrate(zone: 1 | 2 | 3, pos: THREE.Vector3, heals: boolean): void {
    const col = heals ? 0x34d399 : 0xfbbf24;
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.42,
      roughness: 0.28,
      metalness: 0.54,
    });
    upgradeMaterialVisuals(mat, { surface: 'metal', repeat: 1, normalScale: 0.5 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), mat);
    mesh.position.set(pos.x, 0.46, pos.z);
    mesh.castShadow = true;
    this.worldGroup.add(mesh);
    this.crates.push({
      id: this.nextEntityId++,
      zone,
      mesh,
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
    this.spawnEnemy('Optimus Scout', 1, new THREE.Vector3(-4.2, 0, 5.8), Math.round(85 * hpMul), 10, 3.1, false, false, 0xe2e8f0);
    this.spawnEnemy('Crimson Fiend', 1, new THREE.Vector3(4.2, 0, 5.4), Math.round(82 * hpMul), 11, 3.4, false, false, 0xe11d48);
    this.spawnEnemy('Haloed Drone', 1, new THREE.Vector3(0, 0, -5.8), Math.round(98 * hpMul), 12, 3.0, false, true, 0xfbbf24);
    this.spawnCrate(1, new THREE.Vector3(-7.4, 0, 9.5), true);
    this.spawnCrate(1, new THREE.Vector3(7.4, 0, -2.5), false);
  }

  private spawnZone1Wave2(): void {
    this.zone1Wave = 2;
    const hpMul = this.getStageHpMul();
    this.spawnEnemy('Optimus Enforcer', 1, new THREE.Vector3(-4.6, 0, -8.5), Math.round(115 * hpMul), 12, 3.3, false, false, 0x94a3b8);
    this.spawnEnemy('Seraph Interceptor', 1, new THREE.Vector3(4.6, 0, -8.5), Math.round(110 * hpMul), 13, 3.5, false, true, 0x38bdf8);
    this.spawnEnemy('Plaza Captain', 1, new THREE.Vector3(0, 0, -11.8), Math.round(135 * hpMul), 14, 3.2, false, true, 0xa78bfa);
    rebellionAudio.play('gate');
  }

  private spawnZone2Wave1(): void {
    if (this.zone2Wave >= 1) return;
    this.zone2Wave = 1;
    const hpMul = this.getStageHpMul() * 1.1;
    this.spawnEnemy('Optimus Striker', 2, new THREE.Vector3(-3.0, 0, -23.0), Math.round(115 * hpMul), 12, 3.5, false, false, 0x94a3b8);
    this.spawnEnemy('Seraph Sentinel', 2, new THREE.Vector3(3.0, 0, -26.5), Math.round(110 * hpMul), 13, 3.3, false, true, 0x38bdf8);
    this.spawnEnemy('Crimson Ravager', 2, new THREE.Vector3(0, 0, -33.5), Math.round(130 * hpMul), 14, 3.7, false, false, 0xf43f5e);
    this.spawnCrate(2, new THREE.Vector3(0, 0, -30.0), true);
    this.spawnCrate(2, new THREE.Vector3(-4.2, 0, -38.0), false);
  }

  private spawnZone2Wave2(): void {
    if (this.zone2Wave >= 2) return;
    this.zone2Wave = 2;
    const hpMul = this.getStageHpMul() * 1.15;
    this.spawnEnemy('Boulevard Warden', 2, new THREE.Vector3(-3.2, 0, -41.0), Math.round(145 * hpMul), 15, 3.5, false, true, 0x60a5fa);
    this.spawnEnemy('Crimson Executioner', 2, new THREE.Vector3(3.2, 0, -44.0), Math.round(140 * hpMul), 15, 3.7, false, false, 0xf43f5e);
    this.spawnEnemy('Optimus Gatekeeper', 2, new THREE.Vector3(0, 0, -49.5), Math.round(170 * hpMul), 16, 3.4, false, true, 0xa78bfa);
    this.spawnCrate(2, new THREE.Vector3(4.2, 0, -47.5), true);
    rebellionAudio.play('gate');
  }

  private spawnZone3Boss(): void {
    if (this.zone3Spawned) return;
    this.zone3Spawned = true;
    const isSec = Boolean(this.stageDef.isSecret);
    const isFin = Boolean(this.stageDef.isFinale);
    const baseHp = isSec ? 480 : 300 + (this.stageDef.chapterNum - 1) * 48;

    if (isFin) {
      this.spawnEnemy('Trump', 3, new THREE.Vector3(-3.4, 0, -74), 340, 18, 3.6, true, false, 0xef4444);
      this.spawnEnemy('JD Vance', 3, new THREE.Vector3(3.4, 0, -74), 310, 16, 3.8, true, true, 0x3b82f6);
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

    // Remove current zone enemies & respawn cleanly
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
        this.heroRigs.get(this.activeHero)?.playAnim('Attack_Slash_1', false, 1.15);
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

  /**
   * PURE JUMP ONLY — NEVER triggers an attack or slash VFX!
   * Pressing Light/Heavy while airborne performs the Air Slash!
   */
  private doJumpOnly(): void {
    if (this.playerPos.y <= 0.08) {
      this.playerVelY = 9.6;
      rebellionAudio.play('jump');
      this.pushHud();
    }
  }

  private doAirSlash(heavy = false): void {
    if (this.atkCd > 0) return;
    this.atkCd = heavy ? 0.3 : 0.22;
    this.atkAnimDur = 0.28;
    this.atkAnimTimer = 0.28;
    // Brief stylish DMC air-hang lift when attacking mid-air!
    this.playerVelY = Math.max(this.playerVelY, heavy ? 2.8 : 2.2);
    this.heroRigs.get(this.activeHero)?.playAnim(heavy ? 'Attack_Slash_2' : 'Attack_Slash_1', false, 1.35);
    rebellionAudio.play(heavy ? 'heavy' : 'slash2');
    this.triggerSlashVfx(heavy ? 0xf43f5e : 0x7dd3fc, heavy ? 1.42 : 1.25);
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
    this.comboWindow = 0.72;
    this.atkCd = this.comboStep === 3 ? 0.3 : 0.19;
    this.atkAnimDur = this.comboStep === 3 ? 0.34 : 0.24;
    this.atkAnimTimer = this.atkAnimDur;

    const anim: HeroAnimName = this.comboStep === 2 ? 'Attack_Slash_2' : 'Attack_Slash_1';
    this.heroRigs.get(this.activeHero)?.playAnim(anim, false, 1.35);
    rebellionAudio.play(this.comboStep === 3 ? 'slash3' : this.comboStep === 2 ? 'slash2' : 'slash1');

    const fwd = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
    this.movePlayerWithCollision(fwd.multiplyScalar(0.55));

    this.triggerSlashVfx(
      this.comboStep === 3 ? 0xfbbf24 : HEROES[this.activeHero].accentNum,
      this.comboStep === 3 ? 1.45 : 1.08,
    );
    const baseDmg = HEROES[this.activeHero].atk + (this.comboStep === 3 ? 18 : this.comboStep * 5);
    this.applyStrike(
      this.comboStep === 3 ? 3.8 : 3.2,
      baseDmg,
      this.comboStep === 3,
      `light_${this.comboStep}`,
      this.comboStep === 3 ? 20 : 12,
    );
  }

  private doHeavyOrAirAttack(): void {
    if (this.playerPos.y > 0.18) {
      this.doAirSlash(true);
      return;
    }
    if (this.atkCd > 0) return;
    this.atkCd = 0.36;
    this.atkAnimDur = 0.36;
    this.atkAnimTimer = this.atkAnimDur;
    this.comboStep = 0;
    this.heroRigs.get(this.activeHero)?.playAnim('Attack_Slash_2', false, 1.15);
    rebellionAudio.play('heavy');
    this.triggerSlashVfx(0xf43f5e, 1.42);
    this.applyStrike(3.9, HEROES[this.activeHero].atk + 24, true, 'heavy', 24);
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
    this.triggerSlashVfx(HEROES[this.activeHero].accentNum, 1.55);
    this.applyStrike(4.5, 42, true, 'tag_burst', 26);
    this.pushHud();
  }

  private triggerSlashVfx(colorHex: number, scale: number): void {
    const mat = this.slashArcMesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    this.slashArcMesh.scale.setScalar(scale);
    this.slashArcMesh.rotation.z = Math.random() * Math.PI * 2;
    this.slashArcMesh.visible = true;
    this.slashArcTimer = 0.22;
  }

  private spawnHitSparks(pos: THREE.Vector3, colorHex: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const geo = new THREE.OctahedronGeometry(0.08, 0);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos.x, pos.y + 1.0, pos.z);
      this.worldGroup.add(m);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 3.8;
      this.sparks.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 1.8 + Math.random() * 3.0, Math.sin(ang) * spd),
        life: 0.34,
        maxLife: 0.34,
      });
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
    let hitAny = false;
    const crit = this.styleRankIdx >= 3 && Math.random() < 0.35;
    const finalDmg = crit ? Math.round(dmg * 1.35) : dmg;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.pos.distanceTo(this.playerPos) <= reach + e.radius) {
        hitAny = true;
        e.hp -= finalDmg;
        e.hitFlash = 0.14;
        if (launch && !e.isBoss) e.velY = 6.2;

        const push = e.pos.clone().sub(this.playerPos).setY(0);
        if (push.lengthSq() > 0.001) {
          push.normalize().multiplyScalar(e.isBoss ? 0.25 : 0.75);
          e.pos.add(push);
        }

        this.spawnHitSparks(e.pos, crit ? 0xfde047 : HEROES[this.activeHero].accentNum);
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
      if (c.pos.distanceTo(this.playerPos) <= reach + 0.9) {
        c.hp -= finalDmg;
        hitAny = true;
        this.spawnHitSparks(c.pos, c.heals ? 0x34d399 : 0xfbbf24);
        if (c.hp <= 0) {
          if (c.heals) this.hp = Math.min(this.maxHp, this.hp + 50);
          else this.orbsEarned += 65;
          this.worldGroup.remove(c.mesh);
          this.crates.splice(i, 1);
        }
      }
    }

    if (hitAny) {
      rebellionAudio.play('hit');
      this.shakeTimer = crit ? 0.14 : 0.08;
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

  // ==================== MOVEMENT & COLLISION ====================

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

  private movePlayerWithCollision(deltaVec: THREE.Vector3): void {
    this.playerPos.x += deltaVec.x;
    this.playerPos.z += deltaVec.z;

    const maxZ = 24.5;
    const minZ = !this.gate1Open ? -14.6 : !this.gate2Open ? -53.8 : -86.5;
    this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, minZ, maxZ);

    let maxHalfX = 12.2;
    if (this.playerPos.z > 14.0) {
      maxHalfX = 5.4; // South Welcome Arch Street width
    } else if (this.playerPos.z < -15.0 && this.playerPos.z > -54.5) {
      maxHalfX = 5.2; // Freedom Plaza Zone 2 Stone Boulevard width (matches 10.6m open arch!)
    } else if (this.playerPos.z <= -54.5) {
      const dx = this.playerPos.x;
      const dz = this.playerPos.z + 72;
      const dist = Math.hypot(dx, dz);
      if (dist > 16.8) {
        this.playerPos.x = (dx / dist) * 16.8;
        this.playerPos.z = -72 + (dz / dist) * 16.8;
      }
      maxHalfX = 17.0;
    }
    this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -maxHalfX, maxHalfX);

    const pRadius = 0.55;
    for (const c of this.circleColliders) {
      const dx = this.playerPos.x - c.x;
      const dz = this.playerPos.z - c.z;
      const minD = c.r + pRadius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.max(0.001, Math.sqrt(dSq));
        this.playerPos.x = c.x + (dx / d) * minD;
        this.playerPos.z = c.z + (dz / d) * minD;
      }
    }

    for (const b of this.boxColliders) {
      const cx = THREE.MathUtils.clamp(this.playerPos.x, b.minX, b.maxX);
      const cz = THREE.MathUtils.clamp(this.playerPos.z, b.minZ, b.maxZ);
      const dx = this.playerPos.x - cx;
      const dz = this.playerPos.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < pRadius * pRadius) {
        const d = Math.max(0.001, Math.sqrt(dSq));
        this.playerPos.x = cx + (dx / d) * pRadius;
        this.playerPos.z = cz + (dz / d) * pRadius;
      }
    }
  }

  // ==================== MAIN LOOP ====================

  private animate = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;

    if (this.paused) {
      // Freeze all gameplay simulation while paused, still render frame smoothly
      this.post.render(0);
      return;
    }

    this.elapsed += dt;
    this.fpsAccum += dt;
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

    // Keep 2048px Sun Shadow Frustum centered on player for razor-sharp shadows everywhere!
    this.sunLight.position.set(this.playerPos.x + 18, 32, this.playerPos.z + 16);
    this.sunLight.target.position.set(this.playerPos.x, 0, this.playerPos.z);
    this.sunLight.target.updateMatrixWorld();

    this.post.render(dt);

    this.hudAccum += dt;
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

    if (this.slashArcTimer > 0) {
      this.slashArcTimer -= dt;
      this.slashArcMesh.rotation.z += dt * 13;
      if (this.slashArcTimer <= 0) this.slashArcMesh.visible = false;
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

    // Vertical jump physics
    if (this.playerPos.y > 0 || this.playerVelY > 0) {
      this.playerVelY -= 24 * dt;
      this.playerPos.y = Math.max(0, this.playerPos.y + this.playerVelY * dt);
      if (this.playerPos.y <= 0) this.playerVelY = 0;
    }

    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.rotation.y = this.playerYaw;

    // Zone progression triggers!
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

    // Strict 1:1 Animation State Machine (NEVER gets stuck in Run when stationary!)
    const rig = this.heroRigs.get(this.activeHero);
    if (rig) {
      if (this.dashTimer > 0) {
        if (rig.currentAnim !== 'Dash') rig.playAnim('Dash', false, 1.25);
      } else if (this.atkAnimTimer > 0) {
        // Attack clip playing cleanly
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

    // Smooth Genshin-style orbiting 3rd-person camera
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

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (e.zone !== this.zone) continue;

      const toP = new THREE.Vector3(this.playerPos.x - e.pos.x, 0, this.playerPos.z - e.pos.z);
      const dist = toP.length();
      const minSep = e.radius + 0.9;

      if (dist > minSep + 0.35 && e.windupTimer <= 0) {
        toP.normalize();
        e.pos.x += toP.x * e.speed * dt;
        e.pos.z += toP.z * e.speed * dt;
      } else if (dist < minSep) {
        const push =
          dist > 0.01 ? toP.normalize().multiplyScalar(-(minSep - dist)) : new THREE.Vector3(0, 0, -0.3);
        e.pos.add(push);
      }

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
      s.vel.y -= 9.5 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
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
          this.bossIntroTimer = 0.05;
        }
        this.playerGroup.position.copy(this.playerPos);
        // Snap camera immediately behind player so warps never lerp through obstacles
        this.camera.position.set(
          this.playerPos.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist,
          this.playerPos.y + 1.45 + Math.sin(this.camPitch) * this.camDist,
          this.playerPos.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist,
        );
        this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.25, this.playerPos.z);
        this.pushHud();
      },
      performAction: (k) => this.performAction(k),
      setPaused: (p) => this.setPaused(p),
      restartCurrentZone: () => this.restartCurrentZone(),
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
