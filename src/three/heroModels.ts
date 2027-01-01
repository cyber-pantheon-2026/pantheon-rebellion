import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { HEROES } from '../data/gameData';
import { getCachedAssetUrl } from '../engine/assetCache';
import type { HeroId } from '../types/game';
import { upgradeMaterialVisuals } from './visualPipeline';

export type HeroAnimName =
  | 'Idle'
  | 'Run'
  | 'Jump'
  | 'Dash'
  | 'Attack_Slash_1'
  | 'Attack_Slash_2'
  | 'Attack_Combo_1'
  | 'Attack_Combo_2'
  | 'Attack_Combo_3'
  | 'Ultimate'
  | 'Hit'
  | 'Cast_1'
  | 'Cast_2'
  | 'Area_Lightning';

export interface HeroModelHandle {
  heroId: HeroId;
  root: THREE.Group;
  modelRoot: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<HeroAnimName, THREE.AnimationAction>>;
  readonly currentAnim: HeroAnimName;
  vrm: VRM | null;
  haloMesh: THREE.Object3D | null;
  playAnim: (name: HeroAnimName, loop?: boolean, speedScale?: number) => void;
  update: (dt: number, elapsed: number, isMoving: boolean, attackProgress: number) => void;
  dispose: () => void;
}

const gltfLoader = new GLTFLoader();
gltfLoader.register((parser) => new VRMLoaderPlugin(parser));

let wandTemplatePromise: Promise<THREE.Group | null> | null = null;

function loadStarlightWandTemplate(): Promise<THREE.Group | null> {
  if (!wandTemplatePromise) {
    wandTemplatePromise = getCachedAssetUrl('./assets/models/starlight_wand.glb')
      .then(({ objectUrl }) => gltfLoader.loadAsync(objectUrl))
      .then((gltf) => gltf.scene)
      .catch(() => null);
  }
  return wandTemplatePromise;
}

function enhanceHeroMaterials(
  root: THREE.Object3D,
  maxAniso: number,
  rimColorHex: number,
  isVrm = false,
  enableAlphaToCoverage = false,
): void {
  const aniso = Math.min(8, Math.max(1, maxAniso));
  const configureTex = (tex?: THREE.Texture | null) => {
    if (!tex) return;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
  };

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (!isVrm) {
          const isMetal = /halo|blade|sword|armor|metal|crown|ring|wand/i.test(obj.name);
          upgradeMaterialVisuals(m, {
            surface: isMetal ? 'metal' : 'fabric',
            repeat: isMetal ? 2 : 3,
            normalScale: isMetal ? 0.42 : 0.26,
            celStyle: 'character',
            rimColorHex,
            rimStrength: 0.54,
            maxAniso: aniso,
          });
        } else {
          // VRM MToon / PBR materials: enforce crisp trilinear mipmaps + anisotropic filtering
          // so fine hair strands, ribbons, lace, and floating crowns never shimmer or sparkle!
          const matAny = m as unknown as {
            map?: THREE.Texture | null;
            shadeMultiplyTexture?: THREE.Texture | null;
            normalMap?: THREE.Texture | null;
            emissiveMap?: THREE.Texture | null;
            roughnessMap?: THREE.Texture | null;
            matcapTexture?: THREE.Texture | null;
          };
          configureTex(matAny.map);
          configureTex(matAny.shadeMultiplyTexture);
          configureTex(matAny.normalMap);
          configureTex(matAny.emissiveMap);
          configureTex(matAny.roughnessMap);
          configureTex(matAny.matcapTexture);
        }

        // Enable WebGL2 Alpha-to-Coverage on cutout hair/lace/tiara meshes when hardware MSAA is active
        if (m.alphaTest > 0) {
          m.userData.__hasCutoutAlpha = true;
          if (m.alphaToCoverage !== enableAlphaToCoverage) {
            m.alphaToCoverage = enableAlphaToCoverage;
            m.needsUpdate = true;
          }
        }
      }
    }
  });
}

function buildFallbackStarlightWand(): { wandGroup: THREE.Group; spinTarget: THREE.Object3D } {
  const wandGroup = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xd97706,
    emissiveIntensity: 0.28,
    metalness: 0.88,
    roughness: 0.18,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0xf472b6,
    emissive: 0xa855f7,
    emissiveIntensity: 1.45,
    metalness: 0.35,
    roughness: 0.12,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.96, 10), goldMat);
  shaft.position.y = 0.08;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 20), goldMat);
  collar.position.y = 0.56;
  collar.rotation.x = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 24), goldMat);
  ring.position.y = 0.68;
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), crystalMat);
  star.position.y = 0.68;
  wandGroup.add(shaft, collar, ring, star);
  return { wandGroup, spinTarget: star };
}

function buildStylizedHeroMesh(heroId: HeroId): {
  group: THREE.Group;
  weaponPivot: THREE.Group;
  halo: THREE.Object3D | null;
} {
  const def = HEROES[heroId];
  const group = new THREE.Group();

  const accentMat = new THREE.MeshStandardMaterial({
    color: def.accentNum,
    emissive: def.accentNum,
    emissiveIntensity: 0.35,
    roughness: 0.28,
    metalness: 0.45,
  });
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: heroId === 'grok' ? 0x181326 : 0xf3f0fa,
    roughness: 0.34,
    metalness: 0.22,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffeadb,
    roughness: 0.55,
    metalness: 0.05,
  });

  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 16), ivoryMat);
  skirt.position.y = 0.52;
  group.add(skirt);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.46, 14), accentMat);
  torso.position.y = 1.05;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 14), skinMat);
  head.position.y = 1.44;
  group.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.235, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65),
    accentMat,
  );
  hair.position.set(0, 1.47, -0.02);
  group.add(hair);

  let halo: THREE.Object3D | null = null;
  if (heroId === 'chatgpt') {
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x93c5fd,
      emissiveIntensity: 0.25,
      roughness: 0.25,
      metalness: 0.3,
    });
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.48, 0.05), wingMat);
      wing.position.set(side * 0.46, 1.18, -0.2);
      wing.rotation.set(0.12, side * -0.45, side * 0.25);
      group.add(wing);
    }
  } else if (heroId === 'claude') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 8, 24), accentMat);
    ring.position.set(0, 1.48, -0.22);
    group.add(ring);
    halo = ring;
  } else if (heroId === 'grok') {
    const blondeMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.62, 10), blondeMat);
      tail.position.set(side * 0.28, 1.24, -0.1);
      tail.rotation.z = side * 0.28;
      group.add(tail);
    }
  } else {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.028, 8, 28), accentMat);
    ring.position.set(0, 1.32, -0.28);
    group.add(ring);
    halo = ring;
  }

  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.36, 0.96, 0.12);
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 1.02, 0.11),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: def.accentNum,
      emissiveIntensity: 1.25,
      roughness: 0.15,
      metalness: 0.85,
    }),
  );
  blade.name = 'HeroBlade';
  blade.position.y = 0.38;
  blade.rotation.x = 0.35;
  weaponPivot.add(blade);
  group.add(weaponPivot);

  return { group, weaponPivot, halo };
}

export interface VrmMixamoPackConfig {
  enabled: boolean;
  vrmUrl: string;
  animsUrl: string;
  targetHeight: number;
  weapon?: {
    glbUrl: string;
    scale: number;
    attachBoneName?: string;
    pivotPos: [number, number, number];
    pivotRot: [number, number, number];
    offsetY: number;
  };
}

/**
 * Unified Commercial VRoid VRM + Mixamo Anim Pack Registry (v3.0 — ALL 3 HEROES LIVE!).
 * DeepSeek (Maid-Assassin) + Gemini (Starlight Mage) + ChatGPT (White Dragon Paladin).
 */
export const VRM_HERO_PACKS: Partial<Record<HeroId, VrmMixamoPackConfig>> = {
  deepseek: {
    enabled: true,
    vrmUrl: './assets/models/deepseek_vroid.vrm',
    animsUrl: './assets/models/deepseek_anims.glb',
    targetHeight: 1.66,
  },
  gemini: {
    enabled: true,
    vrmUrl: './assets/models/gemini_vtuber.vrm',
    animsUrl: './assets/models/gemini_anims.glb',
    targetHeight: 1.56,
    weapon: {
      glbUrl: './assets/models/starlight_wand.glb',
      scale: 0.88,
      attachBoneName: 'J_Bip_R_Hand',
      pivotPos: [-0.05, -0.01, 0.02],
      pivotRot: [0.15, 0.08, -0.22],
      offsetY: 0.2,
    },
  },
  chatgpt: {
    enabled: true,
    vrmUrl: './assets/models/chatgpt_vroid.vrm',
    animsUrl: './assets/models/chatgpt_anims.glb',
    targetHeight: 1.68,
    weapon: {
      glbUrl: './assets/models/dragon_lance.glb',
      scale: 0.95,
      attachBoneName: 'J_Bip_R_Hand',
      pivotPos: [0.02, 0.01, 0.02],
      pivotRot: [Math.PI * 0.48, 0.05, -0.15],
      offsetY: 0.0,
    },
  },
};

const ALL_MIXAMO_ANIM_NAMES: ReadonlySet<string> = new Set<HeroAnimName>([
  'Idle',
  'Run',
  'Jump',
  'Dash',
  'Attack_Slash_1',
  'Attack_Slash_2',
  'Attack_Combo_1',
  'Attack_Combo_2',
  'Attack_Combo_3',
  'Ultimate',
  'Hit',
  'Cast_1',
  'Cast_2',
  'Area_Lightning',
]);

async function loadVrmWithMixamoRig(
  heroId: HeroId,
  pack: VrmMixamoPackConfig,
  root: THREE.Group,
  modelRoot: THREE.Group,
  accentNum: number,
  maxAniso: number,
  enableAlphaToCoverage = false,
): Promise<HeroModelHandle | null> {
  try {
    const [vrmRes, animRes, weaponTemplate] = await Promise.all([
      getCachedAssetUrl(pack.vrmUrl),
      getCachedAssetUrl(pack.animsUrl),
      pack.weapon
        ? getCachedAssetUrl(pack.weapon.glbUrl)
            .then(({ objectUrl }) => gltfLoader.loadAsync(objectUrl))
            .then((g) => g.scene)
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    const [gltf, animGltf] = await Promise.all([
      gltfLoader.loadAsync(vrmRes.objectUrl),
      gltfLoader.loadAsync(animRes.objectUrl).catch(() => null),
    ]);
    const vrm = gltf.userData.vrm as VRM | undefined;
    if (!vrm) return null;

    VRMUtils.removeUnnecessaryVertices(vrm.scene);
    VRMUtils.combineSkeletons(vrm.scene);
    VRMUtils.rotateVRM0(vrm);

    const box = new THREE.Box3().setFromObject(vrm.scene);
    const height = Math.max(0.1, box.max.y - box.min.y);
    const scale = pack.targetHeight / height;
    vrm.scene.scale.setScalar(scale);
    vrm.scene.position.y = -box.min.y * scale;
    enhanceHeroMaterials(vrm.scene, maxAniso, accentNum, true, enableAlphaToCoverage);

    let wandPivot: THREE.Group | null = null;
    let spinTarget: THREE.Object3D | null = null;
    let weaponAttachedToBone = false;
    if (pack.weapon) {
      wandPivot = new THREE.Group();
      wandPivot.position.set(...pack.weapon.pivotPos);
      wandPivot.rotation.set(...pack.weapon.pivotRot);
      if (weaponTemplate) {
        const wObj = weaponTemplate.clone(true);
        wObj.scale.setScalar(pack.weapon.scale);
        wObj.position.set(0, pack.weapon.offsetY, 0);
        enhanceHeroMaterials(wObj, maxAniso, accentNum, false, enableAlphaToCoverage);
        wandPivot.add(wObj);
      } else if (heroId === 'gemini') {
        const fb = buildFallbackStarlightWand();
        enhanceHeroMaterials(fb.wandGroup, maxAniso, accentNum, false, enableAlphaToCoverage);
        wandPivot.add(fb.wandGroup);
        spinTarget = fb.spinTarget;
      }

      const handBone = pack.weapon.attachBoneName
        ? vrm.scene.getObjectByName(pack.weapon.attachBoneName)
        : null;
      if (handBone) {
        // Mount directly onto raw Mixamo hand bone (e.g. J_Bip_R_Hand for Gemini Wand & ChatGPT Lance!)
        // Compensate parent vrm.scene scale so weapon preserves true world-meter proportions!
        wandPivot.scale.setScalar(1 / Math.max(0.2, scale));
        handBone.add(wandPivot);
        weaponAttachedToBone = true;
        modelRoot.add(vrm.scene);
      } else {
        modelRoot.add(vrm.scene, wandPivot);
      }
    } else {
      modelRoot.add(vrm.scene);
    }

    // Collect right-hand finger bones so heroes gripping a bone-mounted wand/lance naturally curl fingers!
    const gripFingerBones: THREE.Object3D[] = [];
    if (weaponAttachedToBone) {
      const fingerNames = [
        'J_Bip_R_Index1',
        'J_Bip_R_Index2',
        'J_Bip_R_Middle1',
        'J_Bip_R_Middle2',
        'J_Bip_R_Ring1',
        'J_Bip_R_Ring2',
        'J_Bip_R_Little1',
        'J_Bip_R_Little2',
      ];
      for (const fn of fingerNames) {
        const b = vrm.scene.getObjectByName(fn);
        if (b) gripFingerBones.push(b);
      }
    }

    const animClips = animGltf?.animations ?? [];
    if (animClips.length > 0) {
      // CRITICAL: Disable autoUpdateHumanBones so raw-node Mixamo tracks are NEVER overwritten by normalized T-pose!
      if (vrm.humanoid) {
        vrm.humanoid.autoUpdateHumanBones = false;
      }
      const mixer = new THREE.AnimationMixer(vrm.scene);
      const actions: Partial<Record<HeroAnimName, THREE.AnimationAction>> = {};
      for (const clip of animClips) {
        if (ALL_MIXAMO_ANIM_NAMES.has(clip.name)) {
          actions[clip.name as HeroAnimName] = mixer.clipAction(clip);
        }
      }
      // Smart cross-class aliases so both Melee (DeepSeek/ChatGPT) & Mage (Gemini) work seamlessly!
      if (!actions.Dash && actions.Run) actions.Dash = actions.Run;
      if (!actions.Attack_Combo_1) actions.Attack_Combo_1 = actions.Cast_1 ?? actions.Attack_Slash_1;
      if (!actions.Attack_Combo_2) actions.Attack_Combo_2 = actions.Cast_2 ?? actions.Attack_Slash_2;
      if (!actions.Attack_Combo_3) {
        actions.Attack_Combo_3 = actions.Area_Lightning ?? actions.Attack_Slash_2 ?? actions.Attack_Slash_1;
      }
      if (!actions.Ultimate) actions.Ultimate = actions.Area_Lightning ?? actions.Attack_Combo_3;

      let activeAnimName: HeroAnimName = 'Idle';
      if (actions.Idle) {
        actions.Idle.reset();
        actions.Idle.enabled = true;
        actions.Idle.setEffectiveWeight(1);
        actions.Idle.play();
        mixer.update(0.016);
      }

      const playAnim = (name: HeroAnimName, loop = true, speedScale = 1.0) => {
        const nextAction = actions[name] ?? actions.Idle;
        if (!nextAction) return;
        if (activeAnimName === name && loop && nextAction.isRunning()) {
          nextAction.timeScale = speedScale;
          return;
        }
        const prevAction = actions[activeAnimName];
        for (const [k, act] of Object.entries(actions)) {
          if (!act || act === nextAction || k === activeAnimName) continue;
          act.setEffectiveWeight(0);
          act.stop();
        }
        nextAction.reset();
        nextAction.enabled = true;
        nextAction.timeScale = speedScale;
        nextAction.setEffectiveWeight(1);
        nextAction.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
        nextAction.clampWhenFinished = !loop;
        nextAction.play();
        if (prevAction && prevAction !== nextAction) {
          const blendSec = name === 'Idle' ? 0.18 : 0.09;
          prevAction.crossFadeTo(nextAction, blendSec, false);
        }
        activeAnimName = name;
      };

      return {
        heroId,
        root,
        modelRoot,
        mixer,
        actions,
        get currentAnim() {
          return activeAnimName;
        },
        vrm,
        haloMesh: spinTarget,
        playAnim,
        update: (dt, elapsed, isMoving, atkProg) => {
          if (!isMoving && activeAnimName === 'Idle' && actions.Run && actions.Run !== actions.Idle) {
            const rw = actions.Run.getEffectiveWeight();
            if (rw > 0.001) {
              actions.Run.setEffectiveWeight(Math.max(0, rw - dt * 10));
              if (actions.Run.getEffectiveWeight() <= 0.001) actions.Run.stop();
            }
          }
          // Exact VRoid Mixamo update order: raw bone mixer -> gentle weapon grip curl -> expressions -> 64 SpringBones!
          mixer.update(dt);
          for (const fb of gripFingerBones) {
            fb.rotation.z = -0.68;
          }
          vrm.expressionManager?.update();
          vrm.springBoneManager?.update(dt);

          if (wandPivot && !weaponAttachedToBone) {
            if (atkProg > 0) {
              wandPivot.rotation.x = 0.22 - Math.sin(atkProg * Math.PI) * 1.15;
              wandPivot.rotation.y = 0.12 + Math.sin(atkProg * Math.PI) * 0.52;
            } else {
              wandPivot.rotation.x = 0.22 + Math.sin(elapsed * 2.6) * 0.05;
              wandPivot.rotation.y = 0.12;
            }
          }
          if (spinTarget) spinTarget.rotation.y = elapsed * 2.4;
        },
        dispose: () => {
          mixer.stopAllAction();
          VRMUtils.deepDispose(vrm.scene);
        },
      };
    }

    // Procedural fallback if anims GLB wasn't available
    const lArm = vrm.humanoid?.getNormalizedBoneNode('leftUpperArm');
    const rArm = vrm.humanoid?.getNormalizedBoneNode('rightUpperArm');
    const lFore = vrm.humanoid?.getNormalizedBoneNode('leftLowerArm');
    const rFore = vrm.humanoid?.getNormalizedBoneNode('rightLowerArm');
    if (lArm) lArm.rotation.z = -1.16;
    if (rArm) rArm.rotation.z = 1.12;
    if (lFore) lFore.rotation.z = -0.14;
    if (rFore) rFore.rotation.z = 0.18;

    let cur: HeroAnimName = 'Idle';
    return {
      heroId,
      root,
      modelRoot,
      mixer: null,
      actions: {},
      get currentAnim() {
        return cur;
      },
      vrm,
      haloMesh: spinTarget,
      playAnim: (name) => {
        cur = name;
      },
      update: (dt, elapsed, isMoving, atkProg) => {
        vrm.update(dt);
        if (isMoving) {
          modelRoot.position.y = Math.abs(Math.sin(elapsed * 12)) * 0.085;
        } else {
          modelRoot.position.y = Math.sin(elapsed * 2.4) * 0.018;
        }
        if (wandPivot) {
          wandPivot.rotation.x = atkProg > 0 ? 0.22 - Math.sin(atkProg * Math.PI) * 1.35 : 0.22;
        }
        if (spinTarget) spinTarget.rotation.y = elapsed * 2.4;
      },
      dispose: () => {
        VRMUtils.deepDispose(vrm.scene);
      },
    };
  } catch {
    return null;
  }
}

export async function loadHeroModel(
  heroId: HeroId,
  maxAniso = 8,
  enableAlphaToCoverage = false,
): Promise<HeroModelHandle> {
  const root = new THREE.Group();
  const modelRoot = new THREE.Group();
  root.add(modelRoot);

  const def = HEROES[heroId];

  // 0. Unified Commercial VRM + Mixamo Anim Pack Pipeline (DeepSeek / Gemini / ChatGPT!)
  const vrmPack = VRM_HERO_PACKS[heroId];
  if (vrmPack?.enabled) {
    const vrmRig = await loadVrmWithMixamoRig(
      heroId,
      vrmPack,
      root,
      modelRoot,
      def.accentNum,
      maxAniso,
      enableAlphaToCoverage,
    );
    if (vrmRig) return vrmRig;
  }

  // 1. Real Blender 5.3 DeepSeek GLB (5 animations + rotating thunder halo + crisp Idle/Run transitions!)
  if (def.modelType === 'deepseek_glb') {
    try {
      const { objectUrl } = await getCachedAssetUrl('./assets/models/deepseek.glb');
      const gltf = await gltfLoader.loadAsync(objectUrl);
      const scene = gltf.scene;
      const box = new THREE.Box3().setFromObject(scene);
      const height = Math.max(0.1, box.max.y - box.min.y);
      const targetHeight = 1.66;
      const scale = targetHeight / height;
      scene.scale.setScalar(scale);
      scene.position.y = -box.min.y * scale;
      scene.rotation.y = 0;
      enhanceHeroMaterials(scene, maxAniso, def.accentNum, false, enableAlphaToCoverage);
      modelRoot.add(scene);

      let haloMesh: THREE.Object3D | null = null;
      scene.traverse((o) => {
        if (!haloMesh && /BackHalo/i.test(o.name)) {
          haloMesh = o;
        }
      });

      const mixer = new THREE.AnimationMixer(scene);
      const actions: Partial<Record<HeroAnimName, THREE.AnimationAction>> = {};
      for (const clip of gltf.animations) {
        const key = clip.name as HeroAnimName;
        if (
          key === 'Idle' ||
          key === 'Run' ||
          key === 'Jump' ||
          key === 'Dash' ||
          key === 'Attack_Slash_1' ||
          key === 'Attack_Slash_2' ||
          key === 'Attack_Combo_1' ||
          key === 'Attack_Combo_2' ||
          key === 'Attack_Combo_3' ||
          key === 'Ultimate' ||
          key === 'Hit'
        ) {
          actions[key] = mixer.clipAction(clip);
        }
      }
      // Graceful clip aliasing: map Attack_Combo_1/2/3 & Ultimate if fallback clips needed
      if (!actions.Attack_Combo_1 && actions.Attack_Slash_1) actions.Attack_Combo_1 = actions.Attack_Slash_1;
      if (!actions.Attack_Combo_2 && actions.Attack_Slash_2) actions.Attack_Combo_2 = actions.Attack_Slash_2;
      if (!actions.Attack_Combo_3 && (actions.Attack_Slash_1 || actions.Attack_Slash_2)) {
        actions.Attack_Combo_3 = actions.Attack_Slash_2 ?? actions.Attack_Slash_1;
      }
      if (!actions.Ultimate && actions.Attack_Combo_3) actions.Ultimate = actions.Attack_Combo_3;

      let activeAnimName: HeroAnimName = 'Idle';
      if (actions.Idle) {
        actions.Idle.reset();
        actions.Idle.enabled = true;
        actions.Idle.setEffectiveWeight(1);
        actions.Idle.play();
      }

      const playAnim = (name: HeroAnimName, loop = true, speedScale = 1.0) => {
        const nextAction = actions[name] ?? actions.Idle;
        if (!nextAction) return;
        if (activeAnimName === name && loop && nextAction.isRunning()) {
          nextAction.timeScale = speedScale;
          return;
        }

        const prevAction = actions[activeAnimName];

        // Explicitly zero and stop all other actions so Run can NEVER bleed into Idle!
        for (const [k, act] of Object.entries(actions)) {
          if (!act || k === name) continue;
          if (name === 'Idle' || k !== activeAnimName) {
            act.setEffectiveWeight(0);
            act.stop();
          }
        }

        nextAction.reset();
        nextAction.enabled = true;
        nextAction.timeScale = speedScale;
        nextAction.setEffectiveWeight(1);
        nextAction.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
        nextAction.clampWhenFinished = !loop;
        nextAction.play();

        if (prevAction && prevAction !== nextAction && name !== 'Idle') {
          prevAction.crossFadeTo(nextAction, 0.08, false);
        }

        activeAnimName = name;
      };

      return {
        heroId,
        root,
        modelRoot,
        mixer,
        actions,
        get currentAnim() {
          return activeAnimName;
        },
        vrm: null,
        haloMesh,
        playAnim,
        update: (dt, elapsed, isMoving, _atkProg) => {
          // Safety invariant: whenever idle and not moving, guarantee Run weight decays to 0
          if (!isMoving && activeAnimName === 'Idle' && actions.Run) {
            const rw = actions.Run.getEffectiveWeight();
            if (rw > 0.001) {
              actions.Run.setEffectiveWeight(Math.max(0, rw - dt * 10));
              if (actions.Run.getEffectiveWeight() <= 0.001) actions.Run.stop();
            }
          }
          mixer.update(dt);
          if (haloMesh) {
            haloMesh.rotation.z = elapsed * 1.15;
          }
        },
        dispose: () => {
          mixer.stopAllAction();
        },
      };
    } catch {
      // Fall through cleanly to stylized backup if GLB fails
    }
  }

  // 2. Stylized 3D heroine fallback when no VRM/GLB pack is enabled yet
  const { group, weaponPivot, halo } = buildStylizedHeroMesh(heroId);
  enhanceHeroMaterials(group, maxAniso, def.accentNum, false);
  modelRoot.add(group);
  let curAnim: HeroAnimName = 'Idle';
  return {
    heroId,
    root,
    modelRoot,
    mixer: null,
    actions: {},
    get currentAnim() {
      return curAnim;
    },
    vrm: null,
    haloMesh: halo,
    playAnim: (name) => {
      curAnim = name;
    },
    update: (_dt, elapsed, isMoving, atkProg) => {
      modelRoot.position.y = isMoving
        ? Math.abs(Math.sin(elapsed * 12)) * 0.1
        : Math.sin(elapsed * 2.6) * 0.03;
      if (halo) halo.rotation.z = elapsed * 1.2;
      if (atkProg > 0) {
        weaponPivot.rotation.x = -Math.sin(atkProg * Math.PI) * 1.65;
        weaponPivot.rotation.z = Math.sin(atkProg * Math.PI) * 0.8;
      } else {
        weaponPivot.rotation.x = Math.sin(elapsed * 2.5) * 0.06;
        weaponPivot.rotation.z = 0;
      }
    },
    dispose: () => {},
  };
}
