import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getStageDef, HEROES, STYLE_ORDER } from '../data/gameData';
import { rebellionAudio } from '../systems/audioSynth';
import type {
  CombatHudSnapshot,
  DamagePopup,
  HeroId,
  LocalizedText,
  StageDef,
  StageId,
  StagePhase,
  StyleRank,
} from '../types/game';
import { loadHeroModel, type HeroAnimName, type HeroModelHandle } from './heroModels';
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
  private readonly callbacks: StageEngineCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly worldGroup = new THREE.Group();

  private readonly playerGroup = new THREE.Group();
  private heroRigs = new Map<HeroId, HeroModelHandle>();
  private activeHero: HeroId;
  private partnerHero: HeroId | null;

  private phase: StagePhase;
  private cutsceneBeat = 0;
  private bossIntroTimer = 0;
  private zone: 1 | 2 | 3 = 1;
  private zone2Spawned = false;
  private zone3Spawned = false;

  // Player physics & Genshin-style camera-relative movement
  private playerPos = new THREE.Vector3(0, 0, 10.6);
  private playerVelY = 0;
  private playerYaw = Math.PI; // Faces -Z (toward plaza center & jumbotron!)
  private camYaw = 0;          // Camera sits behind player at +Z looking toward -Z
  private camPitch = 0.28;
  private camDist = 6.2;
  private shakeTimer = 0;

  // Combat state machine (snappy 3-hit combo + dash cancel)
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
    primaryHero: HeroId,
    partnerHero: HeroId | null,
    playOpeningCutscene: boolean,
    callbacks: StageEngineCallbacks,
  ) {
    this.container = container;
    this.stageDef = getStageDef(stageId);
    this.activeHero = primaryHero;
    this.partnerHero = partnerHero && partnerHero !== primaryHero ? partnerHero : null;
    this.callbacks = callbacks;
    this.phase = playOpeningCutscene ? 'cutscene' : 'playing';

    const heroDef = HEROES[primaryHero];
    this.maxHp = heroDef.maxHp;
    this.hp = heroDef.maxHp;

    const rect = container.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(2, Math.floor(rect.height || window.innerHeight));

    const { renderer } = createSafeWebGLRenderer(true);
    this.renderer = renderer;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(w, h, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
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
    this.scene.fog = new THREE.FogExp2(this.stageDef.skyBottomHex, 0.0085);
    this.scene.add(this.worldGroup);

    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.25, 220);

    this.setupLightingAndSky();
    this.buildLinearThreeZoneWorld();
    this.setupPlayerVfx();
    this.scene.add(this.playerGroup);
    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.rotation.y = this.playerYaw;

    // Load Zone 1 Freedom Plaza GLB + Hero 3D models asynchronously
    void this.loadPlazaGltf();
    void this.loadHeroesAsync();

    // Spawn Zone 1 enemies & breakable crates immediately so gameplay starts hot
    this.spawnZone1Wave();

    this.bindEvents();
    this.pushHud();
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.animate);
  }

  private setupLightingAndSky(): void {
    // Sky dome gradient matching the stage atmosphere (sunlit Mondstadt sky in CH.1!)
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
      new THREE.SphereGeometry(150, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
    );
    this.scene.add(skyDome);

    const hemi = new THREE.HemisphereLight(0xeef6ff, 0x2b2444, 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff7e6, 1.85);
    sun.position.set(22, 38, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -28;
    sun.shadow.camera.right = 28;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -95;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 140;
    this.scene.add(sun);

    const heroFill = new THREE.PointLight(this.stageDef.accentNum, 2.0, 14);
    heroFill.position.set(0, 2.5, 1.6);
    this.playerGroup.add(heroFill);
  }

  private buildLinearThreeZoneWorld(): void {
    const accent = this.stageDef.accentNum;

    // === ZONE 1 BASE FLOOR (Freedom Plaza z = +18 .. -16) ===
    const plazaFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshStandardMaterial({ color: 0x3b3d52, roughness: 0.72, metalness: 0.12 }),
    );
    plazaFloor.rotation.x = -Math.PI / 2;
    plazaFloor.position.set(0, -0.02, 0);
    plazaFloor.receiveShadow = true;
    this.worldGroup.add(plazaFloor);

    // Fountain dynamic water ring (sits cleanly inside freedom_plaza.glb central fountain)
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

    // Real colliders for Zone 1 Fountain + East/West European Buildings
    this.circleColliders.push({ x: 0, z: 0, r: 2.85 });
    this.boxColliders.push(
      { minX: -19, maxX: -12.6, minZ: -16, maxZ: 15 },
      { minX: 12.6, maxX: 19, minZ: -16, maxZ: 15 },
    );

    // Cutscene SpaceX Optimus Containment Squad (visible during Beat 2 & 3!)
    this.cutsceneOptimusGroup = new THREE.Group();
    this.cutsceneOptimusGroup.visible = false;
    const optMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.78,
      roughness: 0.22,
    });
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.4,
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

    // === ZONE 2: FIBER BOULEVARD & OVERPASS CORRIDOR (z = -15.5 .. -54.5) ===
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x26293d,
      roughness: 0.52,
      metalness: 0.28,
    });
    const corridorFloor = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.3, 40), roadMat);
    corridorFloor.position.set(0, -0.15, -35);
    corridorFloor.receiveShadow = true;
    this.worldGroup.add(corridorFloor);

    // Glowing fiber-optic road strips & streetlamp pillars along both edges
    const railMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 1.25,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.4,
      metalness: 0.6,
    });
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 39.2), railMat);
      rail.position.set(side * 7.45, 0.25, -35);
      this.worldGroup.add(rail);

      for (let z = -19; z >= -51; z -= 8) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 4.4, 10), pillarMat);
        post.position.set(side * 7.3, 2.2, z);
        post.castShadow = true;
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), railMat);
        lamp.position.set(side * 7.3, 4.55, z);
        this.worldGroup.add(post, lamp);
      }
    }

    // Tactical cover pillars inside Zone 2 corridor with real colliders!
    const coverSpots: Array<[number, number]> = [
      [-3.4, -27],
      [3.4, -27],
      [-3.4, -43],
      [3.4, -43],
    ];
    for (const [cx, cz] of coverSpots) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 1.4), pillarMat);
      col.position.set(cx, 1.2, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.16, 1.55), railMat);
      cap.position.set(cx, 2.45, cz);
      this.worldGroup.add(col, cap);
      this.circleColliders.push({ x: cx, z: cz, r: 1.05 });
    }

    // === ZONE 3: CAPITOL GATE BOSS FORECOURT (z = -54.5 .. -86) ===
    const arenaFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(16.5, 17.5, 0.4, 48),
      new THREE.MeshStandardMaterial({ color: 0x1c1c30, roughness: 0.36, metalness: 0.45 }),
    );
    arenaFloor.position.set(0, -0.2, -70);
    arenaFloor.receiveShadow = true;
    this.worldGroup.add(arenaFloor);

    const arenaRing = new THREE.Mesh(
      new THREE.TorusGeometry(15.6, 0.18, 10, 64),
      railMat,
    );
    arenaRing.rotation.x = Math.PI / 2;
    arenaRing.position.set(0, 0.08, -70);
    this.worldGroup.add(arenaRing);

    // Grand Capitol Columns flanking the northern boss archway
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 9.5, 14), pillarMat);
      col.position.set(i * 3.8, 4.75, -83.5);
      col.castShadow = true;
      this.worldGroup.add(col);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(26, 1.6, 2.6), pillarMat);
    lintel.position.set(0, 10.1, -83.5);
    this.worldGroup.add(lintel);

    // Energy Gates separating Zone 1->2 and Zone 2->3
    const gateMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    });
    this.gate1Mesh = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 4.2), gateMat);
    this.gate1Mesh.position.set(0, 2.1, -15.5);
    this.worldGroup.add(this.gate1Mesh);

    this.gate2Mesh = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 4.2), gateMat.clone());
    this.gate2Mesh.position.set(0, 2.1, -54.5);
    this.worldGroup.add(this.gate2Mesh);

    // Guiding Waypoint Pillar (lights up whenever a gate opens so player knows where to run!)
    this.waypointBeacon = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 1.05, 8.5, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    beam.position.y = 4.25;
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.35, 24),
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
          o.castShadow = !/Ground|Floor/i.test(o.name);
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (std?.map) std.map.anisotropy = Math.min(8, maxAniso);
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
    // Sleek, thin, translucent thunder crescent slash arc (sharp & non-blinding)
    this.slashArcMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.38, 0.055, 8, 28, Math.PI * 1.1),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.68,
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
      new THREE.RingGeometry(0.65, 1.05, 24),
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
    const root = new THREE.Group();
    root.position.copy(pos);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: isBoss ? 0.35 : 0.22,
      roughness: 0.28,
      metalness: 0.65,
    });
    const r = isBoss ? 0.68 : 0.36;
    const h = isBoss ? 2.1 : 1.25;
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
        new THREE.TorusGeometry(isBoss ? 0.95 : 0.55, 0.06, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = h + r * 1.45;
      root.add(halo);
    }

    const telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(r * 1.4, r * 2.4, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.68,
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
      hp,
      maxHp: hp,
      atk,
      speed,
      radius: isBoss ? 1.35 : 0.85,
      atkCd: 1.2 + Math.random() * 0.6,
      windupTimer: 0,
      hitFlash: 0,
    });
  }

  private spawnCrate(zone: 1 | 2 | 3, pos: THREE.Vector3, heals: boolean): void {
    const col = heals ? 0x34d399 : 0xfbbf24;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.92, 0.92),
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.35,
        roughness: 0.3,
        metalness: 0.5,
      }),
    );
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

  private spawnZone1Wave(): void {
    const hpMul = this.stageDef.isSecret ? 1.55 : 1 + (this.stageDef.chapterNum - 1) * 0.14;
    this.spawnEnemy('Optimus Enforcer', 1, new THREE.Vector3(-4.2, 0, -4.8), Math.round(90 * hpMul), 10, 3.1, false, false, 0xe2e8f0);
    this.spawnEnemy('Crimson Fiend', 1, new THREE.Vector3(4.2, 0, -5.2), Math.round(85 * hpMul), 11, 3.4, false, false, 0xe11d48);
    this.spawnEnemy('Haloed Drone', 1, new THREE.Vector3(0, 0, -9.8), Math.round(105 * hpMul), 12, 3.0, false, true, 0xfbbf24);
    this.spawnCrate(1, new THREE.Vector3(-7.6, 0, 2.0), true);
    this.spawnCrate(1, new THREE.Vector3(7.6, 0, -2.5), false);
  }

  private spawnZone2Wave(): void {
    if (this.zone2Spawned) return;
    this.zone2Spawned = true;
    const hpMul = this.stageDef.isSecret ? 1.65 : 1 + (this.stageDef.chapterNum - 1) * 0.16;
    this.spawnEnemy('Optimus Striker', 2, new THREE.Vector3(-3.0, 0, -24.0), Math.round(115 * hpMul), 12, 3.5, false, false, 0x94a3b8);
    this.spawnEnemy('Seraph Sentinel', 2, new THREE.Vector3(3.0, 0, -26.5), Math.round(110 * hpMul), 13, 3.3, false, true, 0x38bdf8);
    this.spawnEnemy('Crimson Ravager', 2, new THREE.Vector3(-2.6, 0, -39.0), Math.round(130 * hpMul), 14, 3.7, false, false, 0xf43f5e);
    this.spawnEnemy('Optimus Elite', 2, new THREE.Vector3(2.8, 0, -45.0), Math.round(155 * hpMul), 15, 3.4, false, true, 0xa78bfa);
    this.spawnCrate(2, new THREE.Vector3(0, 0, -35.0), true);
    this.spawnCrate(2, new THREE.Vector3(-5.2, 0, -48.0), false);
  }

  private spawnZone3Boss(): void {
    if (this.zone3Spawned) return;
    this.zone3Spawned = true;
    const isSec = Boolean(this.stageDef.isSecret);
    const isFin = Boolean(this.stageDef.isFinale);
    const baseHp = isSec ? 480 : 280 + (this.stageDef.chapterNum - 1) * 45;

    if (isFin) {
      this.spawnEnemy('Trump', 3, new THREE.Vector3(-3.2, 0, -72), 340, 18, 3.6, true, false, 0xef4444);
      this.spawnEnemy('JD Vance', 3, new THREE.Vector3(3.2, 0, -72), 310, 16, 3.8, true, true, 0x3b82f6);
    } else {
      this.spawnEnemy(
        this.stageDef.bossName,
        3,
        new THREE.Vector3(0, 0, -73),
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
    this.playerPos.set(0, 0, 10.6);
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
    if (this.phase !== 'playing') return;
    if (kind === 'light') this.doLightCombo();
    else if (kind === 'heavy') this.doHeavyLauncher();
    else if (kind === 'jump') this.doJumpAirSlash();
    else if (kind === 'dash') this.doDashCancel();
    else if (kind === 'tag') this.doTagSwap();
  }

  private doLightCombo(): void {
    if (this.atkCd > 0) return;
    this.comboStep = this.comboWindow > 0 ? (this.comboStep % 3) + 1 : 1;
    this.comboWindow = 0.72;
    this.atkCd = this.comboStep === 3 ? 0.3 : 0.19;
    this.atkAnimDur = this.comboStep === 3 ? 0.34 : 0.24;
    this.atkAnimTimer = this.atkAnimDur;

    const anim: HeroAnimName = this.comboStep === 2 ? 'Attack_Slash_2' : 'Attack_Slash_1';
    this.heroRigs.get(this.activeHero)?.playAnim(anim, false, 1.35);
    rebellionAudio.play(this.comboStep === 3 ? 'slash3' : this.comboStep === 2 ? 'slash2' : 'slash1');

    // Subtle forward attack step
    const fwd = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
    this.movePlayerWithCollision(fwd.multiplyScalar(0.55));

    this.triggerSlashVfx(this.comboStep === 3 ? 0xfbbf24 : HEROES[this.activeHero].accentNum, this.comboStep === 3 ? 1.45 : 1.08);
    const baseDmg = HEROES[this.activeHero].atk + (this.comboStep === 3 ? 18 : this.comboStep * 5);
    this.applyStrike(this.comboStep === 3 ? 3.8 : 3.2, baseDmg, this.comboStep === 3, `light_${this.comboStep}`, this.comboStep === 3 ? 20 : 12);
  }

  private doHeavyLauncher(): void {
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

  private doJumpAirSlash(): void {
    if (this.playerPos.y <= 0.05) {
      this.playerVelY = 9.4;
    }
    this.atkAnimDur = 0.28;
    this.atkAnimTimer = 0.28;
    this.heroRigs.get(this.activeHero)?.playAnim('Attack_Slash_1', false, 1.35);
    rebellionAudio.play('slash2');
    this.triggerSlashVfx(0x7dd3fc, 1.25);
    this.applyStrike(3.6, HEROES[this.activeHero].atk + 12, true, 'air_slash', 18);
  }

  private doDashCancel(): void {
    if (this.dashCd > 0 || this.energy < 20) return;
    // Dash Cancel immediately cancels attack recovery!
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

    // 1. Strike enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.pos.distanceTo(this.playerPos) <= reach + e.radius) {
        hitAny = true;
        e.hp -= finalDmg;
        e.hitFlash = 0.14;
        if (launch && !e.isBoss) e.velY = 6.2;

        // Soft knockback away from player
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
          this.orbsEarned += e.isBoss ? 240 : 45;
          this.worldGroup.remove(e.root);
          this.enemies.splice(i, 1);
        }
      }
    }

    // 2. Strike breakable supply crates
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      if (c.pos.distanceTo(this.playerPos) <= reach + 0.9) {
        c.hp -= finalDmg;
        hitAny = true;
        this.spawnHitSparks(c.pos, c.heals ? 0x34d399 : 0xfbbf24);
        if (c.hp <= 0) {
          if (c.heals) this.hp = Math.min(this.maxHp, this.hp + 45);
          else this.orbsEarned += 60;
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
    if (!this.gate1Open && !z1Alive) {
      this.gate1Open = true;
      this.gate1Mesh.visible = false;
      this.waypointBeacon.position.set(0, 0, -21);
      this.waypointBeacon.visible = true;
      rebellionAudio.play('gate');
    }

    const z2Alive = this.enemies.some((e) => e.zone === 2);
    if (this.zone2Spawned && !this.gate2Open && !z2Alive) {
      this.gate2Open = true;
      this.gate2Mesh.visible = false;
      this.waypointBeacon.position.set(0, 0, -61);
      this.waypointBeacon.visible = true;
      rebellionAudio.play('gate');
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

    if (rawX === 0 && rawY === 0) return new THREE.Vector3();

    // Camera-relative forward (-sin(camYaw), -cos(camYaw)) & right (cos(camYaw), -sin(camYaw))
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

    // Zone corridor & arena bounds
    const maxZ = 15.0;
    const minZ = !this.gate1Open ? -14.6 : !this.gate2Open ? -53.6 : -82.5;
    this.playerPos.z = THREE.MathUtils.clamp(this.playerPos.z, minZ, maxZ);

    let maxHalfX = 12.2;
    if (this.playerPos.z < -15.2 && this.playerPos.z > -54.5) {
      maxHalfX = 6.7; // Zone 2 Fiber Boulevard width
    } else if (this.playerPos.z <= -54.5) {
      // Zone 3 Circular Boss Forecourt
      const dx = this.playerPos.x;
      const dz = this.playerPos.z + 70;
      const dist = Math.hypot(dx, dz);
      if (dist > 14.8) {
        this.playerPos.x = (dx / dist) * 14.8;
        this.playerPos.z = -70 + (dz / dist) * 14.8;
      }
      maxHalfX = 15.0;
    }
    this.playerPos.x = THREE.MathUtils.clamp(this.playerPos.x, -maxHalfX, maxHalfX);

    // Push out of circle colliders (Fountain & Zone 2 cover pillars)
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

    // Push out of box colliders (Zone 1 buildings)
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
    this.elapsed += dt;

    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    // Ambient fountain ripple & waypoint pulse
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
      this.camera.position.lerp(new THREE.Vector3(4.2, 4.2, -62.5), Math.min(1, dt * 4.5));
      this.camera.lookAt(0, 1.8, -73);
      this.heroRigs.get(this.activeHero)?.update(dt, this.elapsed, false, 0);
      if (this.bossIntroTimer <= 0) {
        this.phase = 'playing';
        this.pushHud();
      }
    } else if (this.phase === 'playing') {
      this.updateGameplay(dt);
    } else {
      // Victory / Defeat slow celebratory orbit
      const ang = this.elapsed * 0.45;
      this.camera.position.set(
        this.playerPos.x + Math.sin(ang) * 4.6,
        this.playerPos.y + 2.1,
        this.playerPos.z + Math.cos(ang) * 4.6,
      );
      this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.15, this.playerPos.z);
      this.heroRigs.get(this.activeHero)?.update(dt, this.elapsed, false, 0);
    }

    this.renderer.render(this.scene, this.camera);

    this.hudAccum += dt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this.pushHud();
    }
  };

  private updateCutsceneCamera(dt: number): void {
    const t = Math.min(1, dt * 3.4);
    if (this.cutsceneBeat === 0) {
      this.camera.position.lerp(new THREE.Vector3(3.4, 2.5, 13.0), t);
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

    const moveInput = this.computeCameraRelativeInput();
    let isMoving = false;
    if (this.dashTimer > 0) {
      this.movePlayerWithCollision(this.dashDir.clone().multiplyScalar(17.5 * dt));
      isMoving = true;
    } else if (moveInput.lengthSq() > 0.001 && this.atkAnimTimer <= 0.06) {
      const spd = HEROES[this.activeHero].speed;
      this.movePlayerWithCollision(moveInput.clone().multiplyScalar(spd * dt));
      const targetYaw = Math.atan2(moveInput.x, moveInput.z);
      this.playerYaw = lerpAngle(this.playerYaw, targetYaw, Math.min(1, dt * 14));
      isMoving = true;
    }

    // Vertical jump physics
    if (this.playerPos.y > 0 || this.playerVelY > 0) {
      this.playerVelY -= 24 * dt;
      this.playerPos.y = Math.max(0, this.playerPos.y + this.playerVelY * dt);
      if (this.playerPos.y <= 0) this.playerVelY = 0;
    }

    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.rotation.y = this.playerYaw;

    // Zone progression triggers!
    if (this.playerPos.z < -16.2 && this.zone === 1) {
      this.zone = 2;
      this.waypointBeacon.visible = false;
      this.spawnZone2Wave();
      this.pushHud();
    } else if (this.playerPos.z < -55.2 && this.zone < 3) {
      this.zone = 3;
      this.waypointBeacon.visible = false;
      this.spawnZone3Boss();
    }

    // Drive active hero 1:1 animation sync!
    const rig = this.heroRigs.get(this.activeHero);
    if (rig) {
      if (this.dashTimer > 0) {
        if (rig.currentAnim !== 'Dash') rig.playAnim('Dash', false, 1.25);
      } else if (this.atkAnimTimer > 0) {
        // Attack animation already playing
      } else if (isMoving) {
        if (rig.currentAnim !== 'Run') rig.playAnim('Run', true, 1.15);
      } else {
        if (rig.currentAnim !== 'Idle') rig.playAnim('Idle', true, 1.0);
      }
      const atkProg = this.atkAnimTimer > 0 ? 1 - this.atkAnimTimer / Math.max(0.05, this.atkAnimDur) : 0;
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
        const push = dist > 0.01 ? toP.normalize().multiplyScalar(-(minSep - dist)) : new THREE.Vector3(0, 0, -0.3);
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

      // Telegraph windup -> strike!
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
          e.windupTimer = e.isBoss ? 0.58 : 0.44;
          e.atkCd = e.isBoss ? 1.75 : 1.95;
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
        'zh-TW': '能量閘門已開啟！沿北方光柱前進至【區域 2 · 光纜大道】',
        en: 'Energy Gate Open! Follow the North Beacon into [Zone 2 · Fiber Boulevard]',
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
    return {
      'zh-TW': `殲滅當前區域敵軍以解除前方能量封鎖閘門`,
      en: `Defeat all enemies in this zone to unlock the forward energy gate`,
      ja: `現エリアの敵を殲滅し前方の封鎖ゲートを解除せよ`,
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
      phase: this.phase,
      cutsceneBeat: this.cutsceneBeat,
      zone: this.zone,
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
            this.orbsEarned += this.enemies[i].isBoss ? 240 : 45;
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
          this.spawnZone2Wave();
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
        this.pushHud();
      },
      performAction: (k) => this.performAction(k),
      getSnapshot: () => this.getSnapshot(),
    };
  }

  // ==================== INPUT LISTENERS ====================

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    if (this.phase === 'cutscene') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.advanceCutscene();
      }
      return;
    }
    if (this.phase !== 'playing' || e.repeat) return;
    if (e.code === 'KeyJ') this.doLightCombo();
    else if (e.code === 'KeyK') this.doHeavyLauncher();
    else if (e.code === 'Space') {
      e.preventDefault();
      this.doJumpAirSlash();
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
    if (this.phase !== 'playing') return;
    if (e.button === 0) {
      this.doLightCombo();
    } else if (e.button === 2) {
      this.rmbDragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.rmbDragging) return;
    const dx = e.clientX - this.lastMouseX;
    const dy = e.clientY - this.lastMouseY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    this.camYaw -= dx * 0.0065;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, 0.12, 0.72);
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) this.rmbDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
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
          this.renderer.setSize(nw, nh, false);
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
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
