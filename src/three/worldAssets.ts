import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getCachedAssetUrl } from '../engine/assetCache';
import { getProceduralSurfaceMaps, upgradeMaterialVisuals } from './visualPipeline';

const gltfLoader = new GLTFLoader();

export interface LoadedGlbAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface WorldAssetBundle {
  droneBot: LoadedGlbAsset | null;
  heavyMech: LoadedGlbAsset | null;
  woodCrate: LoadedGlbAsset | null;
  woodBarrel: LoadedGlbAsset | null;
  gateGenerator: LoadedGlbAsset | null;
}

export interface EnemyVisualHandle {
  group: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<'Idle' | 'Walk' | 'Attack' | 'Hit', THREE.AnimationAction>>;
  play: (name: 'Idle' | 'Walk' | 'Attack' | 'Hit', loop?: boolean) => void;
}

let bundlePromise: Promise<WorldAssetBundle> | null = null;

function tryLoadGlb(url: string): Promise<LoadedGlbAsset | null> {
  return getCachedAssetUrl(url)
    .then(({ objectUrl }) => gltfLoader.loadAsync(objectUrl))
    .then((gltf) => ({ scene: gltf.scene, animations: gltf.animations ?? [] }))
    .catch(() => null);
}

/**
 * Pre-loads 3D Artist's robot enemy & destructible wood crate/barrel GLBs once.
 * Gracefully falls back to detailed articulated procedural models until each GLB is present.
 */
export function loadWorldAssetBundle(): Promise<WorldAssetBundle> {
  if (!bundlePromise) {
    bundlePromise = Promise.all([
      tryLoadGlb('./assets/models/enemy_drone_bot.glb'),
      tryLoadGlb('./assets/models/enemy_heavy_mech.glb'),
      tryLoadGlb('./assets/models/prop_wood_crate.glb'),
      tryLoadGlb('./assets/models/prop_wood_barrel.glb'),
      tryLoadGlb('./assets/models/prop_gate_generator.glb'),
    ]).then(([droneBot, heavyMech, woodCrate, woodBarrel, gateGenerator]) => ({
      droneBot,
      heavyMech,
      woodCrate,
      woodBarrel,
      gateGenerator,
    }));
  }
  return bundlePromise;
}

function normalizeModelHeight(obj: THREE.Object3D, targetHeight: number): void {
  const box = new THREE.Box3().setFromObject(obj);
  const h = Math.max(0.05, box.max.y - box.min.y);
  const s = targetHeight / h;
  obj.scale.setScalar(s);
  const box2 = new THREE.Box3().setFromObject(obj);
  const c = new THREE.Vector3();
  box2.getCenter(c);
  obj.position.set(-c.x, -box2.min.y, -c.z);
}

/**
 * Builds an articulated sci-fi red-eyed robot enemy (either cloning 3D Artist's GLB
 * or rendering a detailed multi-part mechanical combat chassis — ZERO capsule pills!).
 */
export function buildEnemyVisual(
  bundle: WorldAssetBundle | null,
  opts: { isBoss: boolean; isHeavy: boolean; isAngel: boolean; colorHex: number; maxAniso: number },
): EnemyVisualHandle {
  const holder = new THREE.Group();
  const isHeavyAsset = Boolean((opts.isBoss || opts.isHeavy) && bundle?.heavyMech);
  const asset = isHeavyAsset
    ? (bundle?.heavyMech ?? bundle?.droneBot ?? null)
    : (bundle?.droneBot ?? bundle?.heavyMech ?? null);

  if (asset) {
    // CRITICAL: SkeletonUtils.clone preserves SkinnedMesh bone bindings per instance!
    // Regular Object3D.clone(true) leaves cloned SkinnedMeshes bound to the origin skeleton.
    const clone = SkeletonUtils.clone(asset.scene) as THREE.Group;
    if (isHeavyAsset) {
      // enemy_heavy_mech.glb native height is 2.16m standing cleanly on y = 0
      clone.scale.setScalar(opts.isBoss ? 1.32 : 0.96);
    } else if (asset === bundle?.droneBot) {
      // enemy_drone_bot.glb native hover is y = 0.72..1.83m (1.11m body height)
      clone.scale.setScalar(opts.isBoss ? 1.55 : 1.18);
    } else {
      normalizeModelHeight(clone, opts.isBoss ? 2.75 : opts.isHeavy ? 1.95 : 1.58);
    }
    clone.updateMatrixWorld(true);
    clone.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          upgradeMaterialVisuals(m, {
            surface: 'metal',
            celStyle: 'mech',
            rimColorHex: opts.isBoss ? 0xfbbf24 : 0xf43f5e,
            rimStrength: 0.52,
            maxAniso: opts.maxAniso,
          });
        }
      }
    });
    holder.add(clone);
    if (opts.isBoss) {
      const bossCrown = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.055, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      );
      bossCrown.rotation.x = Math.PI / 2;
      bossCrown.position.y = 3.05;
      holder.add(bossCrown);
    }

    const mixer = asset.animations.length > 0 ? new THREE.AnimationMixer(clone) : null;
    const actions: EnemyVisualHandle['actions'] = {};
    if (mixer) {
      for (const clip of asset.animations) {
        const k = clip.name as 'Idle' | 'Walk' | 'Attack' | 'Hit';
        if (k === 'Idle' || k === 'Walk' || k === 'Attack' || k === 'Hit') {
          actions[k] = mixer.clipAction(clip);
        }
      }
    }
    let curAnim = '';
    const play: EnemyVisualHandle['play'] = (name, loop = true) => {
      if (!mixer) return;
      const act = actions[name] ?? actions.Idle;
      if (!act) return;
      if (loop && curAnim === name && act.isRunning()) return;
      for (const [k, other] of Object.entries(actions)) {
        if (other && k !== name) {
          other.setEffectiveWeight(0);
          other.stop();
        }
      }
      act.reset();
      act.enabled = true;
      act.setEffectiveWeight(1);
      act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      act.clampWhenFinished = !loop;
      act.play();
      curAnim = name;
    };
    play('Idle', true);
    return { group: holder, mixer, actions, play };
  }

  // High-detail articulated mechanical red-eye robot fallback (ZERO capsule pills!)
  const sc = opts.isBoss ? 1.55 : opts.isHeavy ? 1.15 : 0.94;
  const chassisMat = new THREE.MeshStandardMaterial({
    color: opts.isBoss ? 0x1e293b : opts.colorHex,
    roughness: 0.3,
    metalness: 0.78,
  });
  upgradeMaterialVisuals(chassisMat, {
    surface: 'metal',
    celStyle: 'mech',
    rimColorHex: opts.isBoss ? 0xfbbf24 : 0x38bdf8,
    rimStrength: 0.55,
    maxAniso: opts.maxAniso,
  });

  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.45,
    metalness: 0.85,
  });
  const eyeMat = new THREE.MeshBasicMaterial({
    color: opts.isBoss ? 0xff2d55 : 0xef4444,
  });

  // Legs / Hover thruster base
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, 0.26), jointMat);
    leg.position.set(side * 0.22, 0.34, 0);
    leg.castShadow = true;
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.36, 0.32), chassisMat);
    shin.position.set(side * 0.22, 0.22, 0.02);
    shin.castShadow = true;
    holder.add(leg, shin);
  }

  // Angular armored chest & waist
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.24, 8), jointMat);
  waist.position.y = 0.76;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.58, 0.48), chassisMat);
  chest.position.y = 1.14;
  chest.castShadow = true;
  const chestCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.13, 0),
    new THREE.MeshBasicMaterial({ color: opts.isBoss ? 0xfbbf24 : 0xf43f5e }),
  );
  chestCore.position.set(0, 1.16, 0.25);
  holder.add(waist, chest, chestCore);

  // Armored shoulder pauldrons & twin blaster arms
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.42), chassisMat);
    pauldron.position.set(side * 0.52, 1.32, 0);
    pauldron.rotation.z = side * -0.18;
    pauldron.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.22), jointMat);
    arm.position.set(side * 0.54, 0.96, 0.14);
    arm.rotation.x = -0.35;
    arm.castShadow = true;
    holder.add(pauldron, arm);
  }

  // Angular helmet head + glowing crimson visor eye!
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.44), chassisMat);
  head.position.y = 1.62;
  head.castShadow = true;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.1), eyeMat);
  visor.position.set(0, 1.63, 0.2);
  holder.add(head, visor);

  if (opts.isAngel || opts.isBoss) {
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(opts.isBoss ? 0.68 : 0.44, 0.045, 8, 24),
      new THREE.MeshBasicMaterial({ color: opts.isBoss ? 0xfde047 : 0x38bdf8 }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 2.02;
    holder.add(halo);
  }

  holder.scale.setScalar(sc);
  return { group: holder, mixer: null, actions: {}, play: () => {} };
}

/**
 * Builds a destructible wooden crate or banded healing barrel (cloning 3D Artist's GLB
 * when available, or realistic timber crate/barrel fallback — ZERO plain neon cubes!).
 */
export function buildDestructiblePropVisual(
  bundle: WorldAssetBundle | null,
  heals: boolean,
  maxAniso: number,
): THREE.Group {
  const holder = new THREE.Group();
  const template = heals ? bundle?.woodBarrel?.scene : bundle?.woodCrate?.scene;

  if (template) {
    const clone = template.clone(true);
    normalizeModelHeight(clone, heals ? 1.02 : 0.96);
    clone.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          upgradeMaterialVisuals(m, {
            surface: 'stone',
            pbrLitOnly: true,
            maxAniso,
          });
        }
      }
    });
    // Subtle pulsing ground indicator ring so player spots heal barrels vs orb crates cleanly
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.54, 0.66, 20),
      new THREE.MeshBasicMaterial({
        color: heals ? 0x34d399 : 0xfbbf24,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    holder.add(clone, ring);
    return holder;
  }

  // Articulated wooden crate / iron-banded barrel fallback
  const woodMaps = getProceduralSurfaceMaps('fabric', 2, 2);
  const woodMat = new THREE.MeshStandardMaterial({
    color: heals ? 0x7c4a26 : 0x8d5b32,
    normalMap: woodMaps.normalMap,
    roughnessMap: woodMaps.roughnessMap,
    roughness: 0.78,
    metalness: 0.08,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.4,
    metalness: 0.78,
  });
  const accentGlow = new THREE.MeshBasicMaterial({
    color: heals ? 0x34d399 : 0xfbbf24,
  });

  if (heals) {
    // Banded Oak Healing Barrel
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 1.0, 14), woodMat);
    barrel.position.y = 0.5;
    barrel.castShadow = true;
    barrel.receiveShadow = true;
    holder.add(barrel);
    for (const y of [0.22, 0.5, 0.78]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.415, 0.028, 6, 18), ironMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = y;
      holder.add(band);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), accentGlow);
    cross.position.set(0, 1.02, 0);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.24), accentGlow);
    cross2.position.set(0, 1.02, 0);
    holder.add(cross, cross2);
  } else {
    // Timber Supply Crate with iron corner brackets
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), woodMat);
    box.position.y = 0.46;
    box.castShadow = true;
    box.receiveShadow = true;
    holder.add(box);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.1, 0.96), ironMat);
    trim.position.y = 0.1;
    const trimTop = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.1, 0.96), ironMat);
    trimTop.position.y = 0.84;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), accentGlow);
    gem.position.y = 1.02;
    holder.add(trim, trimTop, gem);
  }

  return holder;
}

/**
 * Zone 2 Destructible Red-Gate Energy Generator (uses 3D Artist's prop_gate_generator.glb
 * when present, or a high-detail articulated crimson crystal power pylon fallback!).
 */
export function buildGateGeneratorVisual(
  bundle: WorldAssetBundle | null,
  maxAniso: number,
): THREE.Group {
  const holder = new THREE.Group();
  const template = bundle?.gateGenerator?.scene;
  if (template) {
    const clone = template.clone(true);
    normalizeModelHeight(clone, 2.35);
    clone.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          upgradeMaterialVisuals(m, { surface: 'metal', pbrLitOnly: true, maxAniso });
        }
      }
    });
    holder.add(clone);
  } else {
    const metalMaps = getProceduralSurfaceMaps('metal', 2, 2);
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x273244,
      normalMap: metalMaps.normalMap,
      roughnessMap: metalMaps.roughnessMap,
      roughness: 0.32,
      metalness: 0.85,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xff2d55,
      emissive: 0xf43f5e,
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.25,
    });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 0.42, 8), frameMat);
    pedestal.position.y = 0.21;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    holder.add(pedestal);

    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.85, 0.18), frameMat);
      strut.position.set(Math.cos(ang) * 0.52, 1.12, Math.sin(ang) * 0.52);
      strut.rotation.y = -ang;
      strut.castShadow = true;
      holder.add(strut);
    }

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), coreMat);
    core.position.y = 1.28;
    core.name = 'Generator_Energy_Core';
    holder.add(core);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.055, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xfb7185 }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 1.28;
    holder.add(halo);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 0.24, 8), frameMat);
    cap.position.y = 2.12;
    cap.castShadow = true;
    holder.add(cap);
  }

  // NOTE: Do NOT attach a dynamic PointLight inside toggleable props (prewarmedGenerator)!
  // Toggling any PointLight's parent visibility mutates Three.js NUM_POINT_LIGHTS and forces
  // a full-scene synchronous WebGL shader recompile on warmup end, generator destroy & hero tag-swap!
  return holder;
}

/**
 * Subtle high-altitude floating Astral Sky-Ring above the southern skyline.
 * Ground hills, 140m verdant lawn, and North Citadel Gatehouse are sculpted directly inside
 * freedom_plaza.glb v3 so we intentionally avoid overlapping procedural terrain cones/aprons!
 */
export function buildHorizonPanorama(accentHex: number, _maxAniso: number): THREE.Group {
  const group = new THREE.Group();

  // Distant luminous floating Astral Sky-Ring high above the southern horizon
  const skyRing = new THREE.Mesh(
    new THREE.TorusGeometry(9.5, 0.35, 10, 48),
    new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.45 }),
  );
  skyRing.rotation.x = Math.PI * 0.38;
  skyRing.position.set(0, 38, 86);
  group.add(skyRing);

  return group;
}
