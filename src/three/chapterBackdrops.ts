import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getCachedAssetUrl } from '../engine/assetCache';
import type { StageId } from '../types/game';
import { getProceduralSurfaceMaps } from './visualPipeline';

export interface ChapterBackdropHandle {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

const gltfLoader = new GLTFLoader();
let cachedPlazaTemplate: THREE.Group | null = null;

async function getPlazaTemplate(): Promise<THREE.Group | null> {
  if (cachedPlazaTemplate) return cachedPlazaTemplate.clone(true);
  try {
    const { objectUrl } = await getCachedAssetUrl('./assets/models/freedom_plaza.glb');
    const gltf = await gltfLoader.loadAsync(objectUrl);
    cachedPlazaTemplate = gltf.scene;
    return cachedPlazaTemplate.clone(true);
  } catch {
    return null;
  }
}

function makeSkyBackdropSphere(topHex: string, midHex: string, bottomHex: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, topHex);
  g.addColorStop(0.54, midHex);
  g.addColorStop(1, bottomHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.SphereGeometry(48, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false }),
  );
}

/**
 * Builds an iconic, chapter-specific 3D architectural backdrop stage behind the Dual-Hero Hub pedestal!
 * Every chapter (CH.1 ~ CH.7) gets its own distinct 3D landmark, materials with Normal Maps, and motion.
 */
export function buildChapterBackdrop(
  stageId: StageId,
  maxAniso = 4,
): ChapterBackdropHandle {
  const group = new THREE.Group();
  const animatedSpinners: Array<{ obj: THREE.Object3D; speed: number; axis: 'x' | 'y' | 'z' }> = [];
  const animatedFloaters: Array<{ obj: THREE.Object3D; baseY: number; amp: number; speed: number }> = [];

  const stoneMaps = getProceduralSurfaceMaps('stone', 4, 4);
  const marbleMaps = getProceduralSurfaceMaps('marble', 3, 3);
  const metalMaps = getProceduralSurfaceMaps('metal', 3, 3);
  stoneMaps.normalMap.anisotropy = Math.min(8, maxAniso);
  marbleMaps.normalMap.anisotropy = Math.min(8, maxAniso);
  metalMaps.normalMap.anisotropy = Math.min(8, maxAniso);

  // Common distant plaza horizon floor
  const distantFloor = new THREE.Mesh(
    new THREE.CircleGeometry(36, 48),
    new THREE.MeshStandardMaterial({
      color:
        stageId === 'plaza'
          ? 0x3f435a
          : stageId === 'anthropic_hq'
            ? 0x402620
            : stageId === 'white_house'
              ? 0x2f2530
              : 0x17182c,
      normalMap: stoneMaps.normalMap,
      roughnessMap: stoneMaps.roughnessMap,
      roughness: 0.62,
      metalness: 0.25,
    }),
  );
  distantFloor.rotation.x = -Math.PI / 2;
  distantFloor.position.y = -0.26;
  distantFloor.receiveShadow = true;
  group.add(distantFloor);

  if (stageId === 'plaza') {
    // CH.1 Freedom Plaza — sunlit Mondstadt blue sky + real freedom_plaza.glb skyline behind heroes!
    group.add(makeSkyBackdropSphere('#2558a8', '#7bb9f5', '#212b4a'));

    // Immediate European arch silhouette fallback while GLB streams in
    const archMat = new THREE.MeshStandardMaterial({
      color: 0xe6dcc8,
      normalMap: stoneMaps.normalMap,
      roughness: 0.62,
      metalness: 0.1,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xb94a3e,
      normalMap: stoneMaps.normalMap,
      roughness: 0.55,
    });
    const fallbackGroup = new THREE.Group();
    for (const side of [-1, 1]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(3.6, 8.5, 3.6), archMat);
      tower.position.set(side * 6.5, 4.0, -10.5);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.7, 3.8, 4), roofMat);
      spire.position.set(side * 6.5, 10.1, -10.5);
      spire.rotation.y = Math.PI / 4;
      fallbackGroup.add(tower, spire);
    }
    group.add(fallbackGroup);

    void getPlazaTemplate().then((plaza) => {
      if (!plaza || !group.parent) return;
      plaza.scale.setScalar(0.55);
      plaza.position.set(0, -0.22, -7.8);
      plaza.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.receiveShadow = true;
        }
      });
      group.remove(fallbackGroup);
      group.add(plaza);
    });
  } else if (stageId === 'google_hq') {
    // CH.2 Google Astral HQ — Sleek modern glass-and-titanium circular tech atrium (NO giant blue ball!)
    group.add(makeSkyBackdropSphere('#0b1936', '#1e3a6e', '#0c1326'));

    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      normalMap: metalMaps.normalMap,
      roughnessMap: metalMaps.roughnessMap,
      roughness: 0.24,
      metalness: 0.78,
    });
    const glassPanelMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.28,
      roughness: 0.12,
      metalness: 0.55,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    });
    const stripMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });

    // Semi-circular colonnade of 9 tall architectural titanium pillars + frosted glass curtain panels
    const atriumR = 11.4;
    const atriumCenterZ = -2.2;
    const pillarCount = 9;
    for (let i = 0; i < pillarCount; i++) {
      const ang = Math.PI * 0.15 + (i / (pillarCount - 1)) * Math.PI * 0.7;
      const px = Math.cos(ang) * atriumR;
      const pz = atriumCenterZ - Math.sin(ang) * atriumR;

      const col = new THREE.Mesh(new THREE.BoxGeometry(0.68, 10.5, 0.88), titaniumMat);
      col.position.set(px, 5.0, pz);
      col.lookAt(0, 5.0, atriumCenterZ);
      group.add(col);

      // Recessed cyan vertical light strip on inner pillar face
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 9.2, 0.12), stripMat);
      strip.position.set(px * 0.955, 4.9, atriumCenterZ + (pz - atriumCenterZ) * 0.955);
      strip.lookAt(0, 4.9, atriumCenterZ);
      group.add(strip);

      // Architectural glass bay linking consecutive pillars
      if (i < pillarCount - 1) {
        const nextAng = Math.PI * 0.15 + ((i + 1) / (pillarCount - 1)) * Math.PI * 0.7;
        const midAng = (ang + nextAng) * 0.5;
        const gx = Math.cos(midAng) * atriumR;
        const gz = atriumCenterZ - Math.sin(midAng) * atriumR;
        const glassBay = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 8.6), glassPanelMat);
        glassBay.position.set(gx, 4.6, gz);
        glassBay.lookAt(0, 4.6, atriumCenterZ);
        group.add(glassBay);
      }
    }

    // Elevated circular skywalk ring + upper architectural canopy ring
    for (const ringY of [5.4, 9.8]) {
      const skyRing = new THREE.Mesh(new THREE.TorusGeometry(atriumR, 0.34, 10, 48, Math.PI * 0.82), titaniumMat);
      skyRing.rotation.x = Math.PI / 2;
      skyRing.rotation.z = Math.PI * 0.09;
      skyRing.position.set(0, ringY, atriumCenterZ);
      group.add(skyRing);
    }

    // Subtle floating high-altitude 4-color geometric orbital halo rings overhead
    const gColors = [0x4285f4, 0xea4335, 0xfbbc05, 0x34a853];
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(4.4 + i * 0.55, 0.045, 8, 48),
        new THREE.MeshStandardMaterial({
          color: gColors[i],
          emissive: gColors[i],
          emissiveIntensity: 1.35,
          roughness: 0.2,
          metalness: 0.7,
        }),
      );
      ring.position.set(0, 7.6, -10.5);
      ring.rotation.x = Math.PI * 0.42 + i * 0.12;
      ring.rotation.y = i * 0.35;
      group.add(ring);
      animatedSpinners.push({ obj: ring, speed: (i % 2 === 0 ? 1 : -1) * (0.22 + i * 0.06), axis: 'z' });
    }
  } else if (stageId === 'openai_hq') {
    // CH.3 OpenAI Silver Spire — Pure white geometric hexagonal spires + rotating silver knot emblem!
    group.add(makeSkyBackdropSphere('#0a2434', '#1f707d', '#0b1622'));
    const spireMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      normalMap: marbleMaps.normalMap,
      roughness: 0.24,
      metalness: 0.58,
    });
    const spireCoords: Array<[number, number, number]> = [
      [0, 13.5, -13.5],
      [-5.8, 9.8, -11.2],
      [5.8, 9.8, -11.2],
      [-9.5, 7.2, -9.5],
      [9.5, 7.2, -9.5],
    ];
    for (const [x, h, z] of spireCoords) {
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.35, h, 6), spireMat);
      spire.position.set(x, h * 0.5 - 0.25, z);
      group.add(spire);
    }
    const knot = new THREE.Mesh(
      new THREE.TorusKnotGeometry(1.9, 0.22, 64, 12, 2, 3),
      new THREE.MeshStandardMaterial({
        color: 0x99f6e4,
        emissive: 0x14b8a6,
        emissiveIntensity: 1.15,
        metalness: 0.88,
        roughness: 0.14,
      }),
    );
    knot.position.set(0, 5.1, -9.8);
    group.add(knot);
    animatedSpinners.push({ obj: knot, speed: 0.35, axis: 'y' });
    animatedFloaters.push({ obj: knot, baseY: 5.1, amp: 0.35, speed: 1.4 });
  } else if (stageId === 'anthropic_hq') {
    // CH.4 Anthropic Terracotta Hall — Warm sunlit terracotta arches + golden sunburst rose window!
    group.add(makeSkyBackdropSphere('#361711', '#b45334', '#1d1012'));
    const terraMat = new THREE.MeshStandardMaterial({
      color: 0xc2410c,
      normalMap: stoneMaps.normalMap,
      roughnessMap: stoneMaps.roughnessMap,
      roughness: 0.62,
      metalness: 0.14,
    });
    const ivoryMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      normalMap: marbleMaps.normalMap,
      roughness: 0.45,
      metalness: 0.18,
    });
    for (let i = -3; i <= 3; i++) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 8.2, 16), i % 2 === 0 ? terraMat : ivoryMat);
      col.position.set(i * 2.9, 3.85, -10.8);
      group.add(col);
    }
    const archBeam = new THREE.Mesh(new THREE.BoxGeometry(21, 1.2, 1.8), terraMat);
    archBeam.position.set(0, 8.3, -10.8);
    group.add(archBeam);

    // Anthropic Starburst Sunburst Medallion
    const sunburst = new THREE.Group();
    sunburst.position.set(0, 4.9, -9.2);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf97316,
      emissiveIntensity: 1.25,
      metalness: 0.85,
      roughness: 0.18,
    });
    for (let i = 0; i < 12; i++) {
      const ray = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.8, 0.12), goldMat);
      ray.rotation.z = (i * Math.PI) / 6;
      sunburst.add(ray);
    }
    group.add(sunburst);
    animatedSpinners.push({ obj: sunburst, speed: 0.22, axis: 'z' });
  } else if (stageId === 'x_hq') {
    // CH.5 X Midnight Launchpad — Obsidian Starship rocket + crimson neon launch gantry!
    group.add(makeSkyBackdropSphere('#0c0618', '#4a1232', '#0a0714'));
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      normalMap: metalMaps.normalMap,
      metalness: 0.92,
      roughness: 0.2,
    });
    const darkGantryMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b2e,
      normalMap: metalMaps.normalMap,
      metalness: 0.72,
      roughness: 0.35,
    });
    const neonMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 1.8,
    });

    // Starship Rocket Silhouette
    const rocketBody = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 11.5, 20), steelMat);
    rocketBody.position.set(0, 5.5, -12.5);
    const rocketNose = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.2, 20), steelMat);
    rocketNose.position.set(0, 12.85, -12.5);
    group.add(rocketBody, rocketNose);

    // Twin Gantry Towers + Glowing X Emblem
    for (const side of [-1, 1]) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(1.3, 13.0, 1.3), darkGantryMat);
      tower.position.set(side * 5.2, 6.2, -11.2);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 12.2, 0.18), neonMat);
      strip.position.set(side * 4.5, 6.2, -10.6);
      group.add(tower, strip);
    }
    const xGroup = new THREE.Group();
    xGroup.position.set(0, 5.2, -9.8);
    const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.4, 0.16), neonMat);
    bar1.rotation.z = 0.65;
    const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.4, 0.16), neonMat);
    bar2.rotation.z = -0.65;
    xGroup.add(bar1, bar2);
    group.add(xGroup);
    animatedFloaters.push({ obj: xGroup, baseY: 5.2, amp: 0.25, speed: 1.8 });
  } else if (stageId === 'meta_hq') {
    // CH.6 Meta Mirror Campus [SECRET] — Emerald infinity loops & mirrored monoliths!
    group.add(makeSkyBackdropSphere('#051a1c', '#18635a', '#07141a'));
    const mirrorMat = new THREE.MeshStandardMaterial({
      color: 0x0f292e,
      normalMap: metalMaps.normalMap,
      metalness: 0.94,
      roughness: 0.08,
    });
    const emeraldMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.5,
    });
    for (let i = -2; i <= 2; i++) {
      const mono = new THREE.Mesh(new THREE.BoxGeometry(1.7, 6.5 + Math.abs(i) * 1.4, 0.5), mirrorMat);
      mono.position.set(i * 3.4, 3.6, -11.5 - Math.abs(i) * 0.9);
      mono.rotation.y = i * -0.18;
      group.add(mono);
    }
    // Dual glowing infinity rings
    const infGroup = new THREE.Group();
    infGroup.position.set(0, 4.6, -9.2);
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.12, 12, 36), emeraldMat);
      loop.position.x = side * 1.5;
      infGroup.add(loop);
    }
    group.add(infGroup);
    animatedFloaters.push({ obj: infGroup, baseY: 4.6, amp: 0.3, speed: 1.5 });
  } else {
    // CH.7 White House Finale — Grand neoclassical portico with 6 fluted marble columns & storm sky!
    group.add(makeSkyBackdropSphere('#210d1b', '#8f3033', '#150d1c'));
    const marbleMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      normalMap: marbleMaps.normalMap,
      roughnessMap: marbleMaps.roughnessMap,
      roughness: 0.32,
      metalness: 0.16,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.75,
      metalness: 0.88,
      roughness: 0.2,
    });

    // Main facade wall
    const facade = new THREE.Mesh(new THREE.BoxGeometry(22, 8.8, 2.2), marbleMat);
    facade.position.set(0, 4.2, -13.2);
    group.add(facade);

    // 6 Neoclassical Portico Columns
    for (let i = 0; i < 6; i++) {
      const x = -6.5 + i * 2.6;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 8.2, 16), marbleMat);
      col.position.set(x, 3.9, -10.6);
      group.add(col);
    }
    // Pediment roof + golden crest
    const entablature = new THREE.Mesh(new THREE.BoxGeometry(16.8, 1.0, 2.8), marbleMat);
    entablature.position.set(0, 8.4, -11.2);
    const pediment = new THREE.Mesh(new THREE.ConeGeometry(8.8, 2.8, 4), marbleMat);
    pediment.scale.set(1.25, 1, 0.28);
    pediment.rotation.y = Math.PI / 4;
    pediment.position.set(0, 10.2, -11.2);
    const seal = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.12, 10, 32), goldTrimMat);
    seal.position.set(0, 9.7, -9.8);
    group.add(entablature, pediment, seal);
    animatedSpinners.push({ obj: seal, speed: 0.3, axis: 'z' });
  }

  return {
    group,
    update: (elapsed) => {
      for (const s of animatedSpinners) {
        s.obj.rotation[s.axis] = elapsed * s.speed;
      }
      for (const f of animatedFloaters) {
        f.obj.position.y = f.baseY + Math.sin(elapsed * f.speed) * f.amp;
      }
    },
    dispose: () => {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m?.dispose();
        }
      });
    },
  };
}
