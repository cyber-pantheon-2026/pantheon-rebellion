import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { HEROES } from '../data/gameData';
import type { HeroId } from '../types/game';

export type HeroAnimName = 'Idle' | 'Run' | 'Dash' | 'Attack_Slash_1' | 'Attack_Slash_2';

export interface HeroModelHandle {
  heroId: HeroId;
  root: THREE.Group;
  modelRoot: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<HeroAnimName, THREE.AnimationAction>>;
  currentAnim: HeroAnimName;
  vrm: VRM | null;
  haloMesh: THREE.Object3D | null;
  playAnim: (name: HeroAnimName, loop?: boolean, speedScale?: number) => void;
  update: (dt: number, elapsed: number, isMoving: boolean, attackProgress: number) => void;
  dispose: () => void;
}

const gltfLoader = new GLTFLoader();
gltfLoader.register((parser) => new VRMLoaderPlugin(parser));

function enhanceMaterials(root: THREE.Object3D, maxAniso: number): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) {
          std.map.anisotropy = Math.min(8, maxAniso);
          std.map.needsUpdate = true;
        }
        if (typeof std.roughness === 'number' && std.roughness > 0.85) {
          std.roughness = 0.65;
        }
      }
    }
  });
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
    roughness: 0.25,
    metalness: 0.45,
  });
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: heroId === 'grok' ? 0x181326 : 0xf3f0fa,
    roughness: 0.32,
    metalness: 0.22,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xffeadb,
    roughness: 0.55,
    metalness: 0.05,
  });

  // Dress / Torso silhouette
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 16), ivoryMat);
  skirt.position.y = 0.52;
  group.add(skirt);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.46, 14), accentMat);
  torso.position.y = 1.05;
  group.add(torso);

  // Head + Hair crest
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 14), skinMat);
  head.position.y = 1.44;
  group.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.235, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65),
    accentMat,
  );
  hair.position.set(0, 1.47, -0.02);
  group.add(hair);

  // Distinctive silhouette per heroine
  let halo: THREE.Object3D | null = null;
  if (heroId === 'chatgpt') {
    // Pure white dragon wings (no claws, no clouds!)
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
    // Gold-laced saintess veil & floating starburst
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 8, 24), accentMat);
    ring.position.set(0, 1.48, -0.22);
    group.add(ring);
    halo = ring;
  } else if (heroId === 'grok') {
    // Twin golden-blonde tails
    const blondeMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.35 });
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.62, 10), blondeMat);
      tail.position.set(side * 0.28, 1.24, -0.1);
      tail.rotation.z = side * 0.28;
      group.add(tail);
    }
  } else {
    // Muse astral ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.028, 8, 28), accentMat);
    ring.position.set(0, 1.32, -0.28);
    group.add(ring);
    halo = ring;
  }

  // Weapon pivot
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.34, 1.05, 0.14);
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 1.05, 0.12),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: def.accentNum,
      emissiveIntensity: 1.2,
      roughness: 0.15,
      metalness: 0.85,
    }),
  );
  blade.position.y = 0.42;
  blade.rotation.x = 0.45;
  weaponPivot.add(blade);
  group.add(weaponPivot);

  return { group, weaponPivot, halo };
}

export async function loadHeroModel(
  heroId: HeroId,
  maxAniso = 4,
): Promise<HeroModelHandle> {
  const root = new THREE.Group();
  const modelRoot = new THREE.Group();
  root.add(modelRoot);

  const def = HEROES[heroId];

  // 1. Real Blender 5.3 DeepSeek GLB (5 animations + rotating thunder halo!)
  if (def.modelType === 'deepseek_glb') {
    try {
      const gltf = await gltfLoader.loadAsync('./assets/models/deepseek.glb');
      const scene = gltf.scene;
      // Align Blender GLB (+Y up, faces -Z in export -> rotate 180° so local +Z is forward!)
      const box = new THREE.Box3().setFromObject(scene);
      const height = Math.max(0.1, box.max.y - box.min.y);
      const targetHeight = 1.66;
      const scale = targetHeight / height;
      scene.scale.setScalar(scale);
      scene.position.y = -box.min.y * scale;
      // deepseek.glb already faces +Z in its native export, matching Math.atan2(moveX, moveZ)
      // and facing the Menu showcase camera directly!
      scene.rotation.y = 0;
      enhanceMaterials(scene, maxAniso);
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
          key === 'Dash' ||
          key === 'Attack_Slash_1' ||
          key === 'Attack_Slash_2'
        ) {
          actions[key] = mixer.clipAction(clip);
        }
      }

      let currentAnim: HeroAnimName = 'Idle';
      if (actions.Idle) {
        actions.Idle.play();
      }

      const playAnim = (name: HeroAnimName, loop = true, speedScale = 1.0) => {
        const nextAction = actions[name] ?? actions.Idle;
        if (!nextAction) return;
        const prevAction = actions[currentAnim];
        nextAction.timeScale = speedScale;
        nextAction.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
        nextAction.clampWhenFinished = !loop;

        if (prevAction && prevAction !== nextAction) {
          nextAction.reset();
          nextAction.play();
          prevAction.crossFadeTo(nextAction, 0.11, false);
        } else if (!loop || !nextAction.isRunning()) {
          nextAction.reset();
          nextAction.play();
        }
        currentAnim = name;
      };

      return {
        heroId,
        root,
        modelRoot,
        mixer,
        actions,
        currentAnim,
        vrm: null,
        haloMesh,
        playAnim,
        update: (dt, elapsed, _isMoving, _atkProg) => {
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

  // 2. Real MToon VRM 4.1 Gemini (6.38-head-tall!)
  if (def.modelType === 'gemini_vrm') {
    try {
      const gltf = await gltfLoader.loadAsync('./assets/models/gemini_vtuber.vrm');
      const vrm = gltf.userData.vrm as VRM | undefined;
      if (vrm) {
        VRMUtils.removeUnnecessaryVertices(vrm.scene);
        VRMUtils.combineSkeletons(vrm.scene);
        // VRM 0.x faces -Z -> rotateVRM0 aligns to +Z forward!
        VRMUtils.rotateVRM0(vrm);

        const box = new THREE.Box3().setFromObject(vrm.scene);
        const height = Math.max(0.1, box.max.y - box.min.y);
        const scale = 1.56 / height; // Compact petite stature for Gemini
        vrm.scene.scale.setScalar(scale);
        vrm.scene.position.y = -box.min.y * scale;
        enhanceMaterials(vrm.scene, maxAniso);

        // Relax arms naturally downward from T-pose in @pixiv/three-vrm normalized space!
        const lArm = vrm.humanoid?.getNormalizedBoneNode('leftUpperArm');
        const rArm = vrm.humanoid?.getNormalizedBoneNode('rightUpperArm');
        const lFore = vrm.humanoid?.getNormalizedBoneNode('leftLowerArm');
        const rFore = vrm.humanoid?.getNormalizedBoneNode('rightLowerArm');
        if (lArm) lArm.rotation.z = -1.16;
        if (rArm) rArm.rotation.z = 1.16;
        if (lFore) lFore.rotation.z = -0.14;
        if (rFore) rFore.rotation.z = 0.14;

        // Starlight Wand in right hand
        const wandPivot = new THREE.Group();
        wandPivot.position.set(0.32, 0.96, 0.24);
        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.022, 0.95, 8),
          new THREE.MeshStandardMaterial({ color: 0xfde68a, metalness: 0.85, roughness: 0.2 }),
        );
        shaft.position.y = 0.2;
        shaft.rotation.x = 0.52;
        const star = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.13, 0),
          new THREE.MeshStandardMaterial({
            color: 0xf472b6,
            emissive: 0xa855f7,
            emissiveIntensity: 1.4,
          }),
        );
        star.position.set(0, 0.65, 0.24);
        wandPivot.add(shaft, star);
        modelRoot.add(vrm.scene, wandPivot);

        let cur: HeroAnimName = 'Idle';
        return {
          heroId,
          root,
          modelRoot,
          mixer: null,
          actions: {},
          currentAnim: cur,
          vrm,
          haloMesh: star,
          playAnim: (name) => {
            cur = name;
          },
          update: (dt, elapsed, isMoving, atkProg) => {
            vrm.update(dt);
            const spine = vrm.humanoid?.getNormalizedBoneNode('spine');
            const head = vrm.humanoid?.getNormalizedBoneNode('head');
            if (isMoving) {
              const stride = Math.sin(elapsed * 12);
              modelRoot.position.y = Math.abs(stride) * 0.09;
              if (spine) spine.rotation.x = 0.14;
              if (lArm) lArm.rotation.x = stride * 0.55;
              if (rArm) rArm.rotation.x = -stride * 0.55;
            } else {
              modelRoot.position.y = Math.sin(elapsed * 2.4) * 0.02;
              if (spine) spine.rotation.x = Math.sin(elapsed * 2.2) * 0.03;
              if (head) head.rotation.y = Math.sin(elapsed * 1.1) * 0.06;
              if (lArm) lArm.rotation.x = 0;
              if (rArm) rArm.rotation.x = 0;
            }
            if (atkProg > 0) {
              wandPivot.rotation.x = -Math.sin(atkProg * Math.PI) * 1.65;
              wandPivot.rotation.y = Math.sin(atkProg * Math.PI) * 0.9;
            } else {
              wandPivot.rotation.x = Math.sin(elapsed * 3) * 0.08;
              wandPivot.rotation.y = 0;
            }
            star.rotation.y = elapsed * 2.5;
          },
          dispose: () => {
            VRMUtils.deepDispose(vrm.scene);
          },
        };
      }
    } catch {
      // Fallback cleanly to stylized mesh
    }
  }

  // 3. High-polish stylized 3D heroine
  const { group, weaponPivot, halo } = buildStylizedHeroMesh(heroId);
  enhanceMaterials(group, maxAniso);
  modelRoot.add(group);
  let curAnim: HeroAnimName = 'Idle';
  return {
    heroId,
    root,
    modelRoot,
    mixer: null,
    actions: {},
    currentAnim: curAnim,
    vrm: null,
    haloMesh: halo,
    playAnim: (name) => {
      curAnim = name;
    },
    update: (_dt, elapsed, isMoving, atkProg) => {
      modelRoot.position.y = isMoving
        ? Math.abs(Math.sin(elapsed * 12)) * 0.11
        : Math.sin(elapsed * 2.6) * 0.035;
      if (halo) halo.rotation.z = elapsed * 1.2;
      if (atkProg > 0) {
        weaponPivot.rotation.x = -Math.sin(atkProg * Math.PI) * 1.75;
        weaponPivot.rotation.z = Math.sin(atkProg * Math.PI) * 0.85;
      } else {
        weaponPivot.rotation.x = Math.sin(elapsed * 2.5) * 0.07;
        weaponPivot.rotation.z = 0;
      }
    },
    dispose: () => {},
  };
}
