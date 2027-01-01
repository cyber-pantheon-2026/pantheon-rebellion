import * as THREE from 'three';
import type { MaterialDebugMode } from '../types/game';
import { RENDER_LAYERS } from './renderLayers';

export interface DebugCircleCollider {
  x: number;
  z: number;
  r: number;
  h?: number;
  kind?: 'wall' | 'platform' | 'perimeter';
}

export interface DebugBoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  h?: number;
  rotY?: number;
  kind?: 'wall' | 'platform' | 'ceiling' | 'boundary';
}

export interface DebugTriggerVolume {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  active: boolean;
}

export interface DebugDynamicTarget {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
}

/**
 * Unity-style Scene Debug Visualizer:
 *  - Translucent Alpha + Wireframe Colliders (Red = Walls/Obstacles, Cyan = Triggers, Yellow = Enemies/Props/Generators)
 *  - Material Debug Override Modes (Lit PBR / Albedo / Normal / Wireframe / Reflection Probe)
 */
export class UnityDebugVisualizer {
  public readonly root = new THREE.Group();
  private readonly staticGroup = new THREE.Group();
  private readonly triggerGroup = new THREE.Group();
  private readonly dynamicGroup = new THREE.Group();

  private showColliders = false;
  private materialMode: MaterialDebugMode = 'lit';
  private savedMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private tempDebugMaterials: THREE.Material[] = [];

  private readonly wallFillMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly wallWireMat = new THREE.MeshBasicMaterial({
    color: 0xff6b6b,
    wireframe: true,
    transparent: true,
    opacity: 0.85,
  });
  private readonly platformFillMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly platformWireMat = new THREE.MeshBasicMaterial({
    color: 0xfdba74,
    wireframe: true,
    transparent: true,
    opacity: 0.92,
  });
  private readonly ceilingFillMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly ceilingWireMat = new THREE.MeshBasicMaterial({
    color: 0xd8b4fe,
    wireframe: true,
    transparent: true,
    opacity: 0.92,
  });
  private readonly boundaryFillMat = new THREE.MeshBasicMaterial({
    color: 0xec4899,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly boundaryWireMat = new THREE.MeshBasicMaterial({
    color: 0xf472b6,
    wireframe: true,
    transparent: true,
    opacity: 0.92,
  });
  private uvCheckerTex: THREE.CanvasTexture | null = null;
  private readonly triggerFillMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly triggerWireMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    wireframe: true,
    transparent: true,
    opacity: 0.9,
  });
  private readonly dynamicFillMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private readonly dynamicWireMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    wireframe: true,
    transparent: true,
    opacity: 0.9,
  });

  constructor() {
    this.root.name = 'Unity_Debug_Overlay';
    this.root.visible = false;
    this.root.add(this.staticGroup, this.triggerGroup, this.dynamicGroup);
  }

  public setShowColliders(show: boolean): void {
    this.showColliders = show;
    this.root.visible = show;
  }

  public isShowingColliders(): boolean {
    return this.showColliders;
  }

  public getMaterialMode(): MaterialDebugMode {
    return this.materialMode;
  }

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const ch = g.children[0];
      g.remove(ch);
      if (ch instanceof THREE.Mesh) ch.geometry.dispose();
    }
  }

  public rebuildStaticColliders(
    circles: DebugCircleCollider[],
    boxes: DebugBoxCollider[],
  ): void {
    this.clearGroup(this.staticGroup);

    for (const c of circles) {
      const h = c.h ?? (c.kind === 'platform' ? 0.56 : c.kind === 'perimeter' ? 4.0 : 3.2);
      const isPerim = c.kind === 'perimeter';
      const geo = new THREE.CylinderGeometry(c.r, c.r, h, isPerim ? 48 : 20, 1, isPerim);
      const fillMat =
        c.kind === 'platform'
          ? this.platformFillMat
          : isPerim
            ? this.boundaryFillMat
            : this.wallFillMat;
      const wireMat =
        c.kind === 'platform'
          ? this.platformWireMat
          : isPerim
            ? this.boundaryWireMat
            : this.wallWireMat;
      const fill = new THREE.Mesh(geo, fillMat);
      fill.position.set(c.x, h * 0.5, c.z);
      const wire = new THREE.Mesh(geo.clone(), wireMat);
      wire.position.copy(fill.position);
      this.staticGroup.add(fill, wire);
    }

    for (const b of boxes) {
      const w = Math.max(0.15, b.maxX - b.minX);
      const d = Math.max(0.15, b.maxZ - b.minZ);
      const minY = b.minY ?? 0;
      const maxY = b.maxY ?? (b.h ?? 3.6);
      const h = Math.max(0.12, maxY - minY);
      const geo = new THREE.BoxGeometry(w, h, d);
      const fillMat =
        b.kind === 'platform'
          ? this.platformFillMat
          : b.kind === 'ceiling'
            ? this.ceilingFillMat
            : b.kind === 'boundary'
              ? this.boundaryFillMat
              : this.wallFillMat;
      const wireMat =
        b.kind === 'platform'
          ? this.platformWireMat
          : b.kind === 'ceiling'
            ? this.ceilingWireMat
            : b.kind === 'boundary'
              ? this.boundaryWireMat
              : this.wallWireMat;
      const fill = new THREE.Mesh(geo, fillMat);
      fill.position.set((b.minX + b.maxX) * 0.5, minY + h * 0.5, (b.minZ + b.maxZ) * 0.5);
      fill.rotation.y = b.rotY ?? 0;
      const wire = new THREE.Mesh(geo.clone(), wireMat);
      wire.position.copy(fill.position);
      wire.rotation.y = b.rotY ?? 0;
      this.staticGroup.add(fill, wire);
    }
  }

  public syncDynamicAndTriggers(
    triggers: DebugTriggerVolume[],
    dynamics: DebugDynamicTarget[],
  ): void {
    if (!this.showColliders) return;
    this.clearGroup(this.triggerGroup);
    this.clearGroup(this.dynamicGroup);

    for (const t of triggers) {
      if (!t.active) continue;
      const w = Math.max(0.4, t.maxX - t.minX);
      const d = Math.max(0.4, t.maxZ - t.minZ);
      const h = 3.2;
      const geo = new THREE.BoxGeometry(w, h, d);
      const fill = new THREE.Mesh(geo, this.triggerFillMat);
      fill.position.set((t.minX + t.maxX) * 0.5, h * 0.5, (t.minZ + t.maxZ) * 0.5);
      const wire = new THREE.Mesh(geo.clone(), this.triggerWireMat);
      wire.position.copy(fill.position);
      this.triggerGroup.add(fill, wire);
    }

    for (const d of dynamics) {
      const geo = new THREE.CylinderGeometry(d.r, d.r, d.h, 14);
      const fill = new THREE.Mesh(geo, this.dynamicFillMat);
      fill.position.set(d.x, d.y + d.h * 0.5, d.z);
      const wire = new THREE.Mesh(geo.clone(), this.dynamicWireMat);
      wire.position.copy(fill.position);
      this.dynamicGroup.add(fill, wire);
    }
  }

  public applyMaterialDebugMode(
    scene: THREE.Scene,
    mode: MaterialDebugMode,
    probeDebugSphere?: THREE.Mesh,
  ): void {
    // 1. Always restore previous saved materials cleanly first
    for (const [mesh, orig] of this.savedMaterials.entries()) {
      mesh.material = orig;
    }
    this.savedMaterials.clear();
    for (const m of this.tempDebugMaterials) m.dispose();
    this.tempDebugMaterials = [];

    this.materialMode = mode;
    if (probeDebugSphere) {
      probeDebugSphere.visible = mode === 'reflection';
    }
    if (mode === 'lit') return;

    const normalMat = new THREE.MeshNormalMaterial({
      side: THREE.DoubleSide,
    });
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
    });
    const uvCheckerMat = new THREE.MeshBasicMaterial({
      map: this.getUvCheckerTexture(),
      side: THREE.DoubleSide,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.96,
      roughness: 0.06,
      envMapIntensity: 1.5,
      side: THREE.DoubleSide,
    });
    this.tempDebugMaterials.push(normalMat, wireMat, uvCheckerMat, chromeMat);

    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      // Never override sky dome, reflection debug sphere, wind grass, VFX, or Editor Gizmo/Helper layers!
      if (
        obj.name === 'Sunset_Sky_Dome' ||
        obj.name === 'Debug_ReflectionProbe_Sphere' ||
        obj.name === 'Outer_Hills_WindGrass' ||
        obj.layers.isEnabled(RENDER_LAYERS.EDITOR_GIZMO_DEBUG) ||
        obj.layers.isEnabled(RENDER_LAYERS.VFX_TRANSPARENT) ||
        obj.layers.isEnabled(RENDER_LAYERS.SKY_BACKDROP)
      ) {
        return;
      }
      // Skip Debug Overlay, TransformControls Gizmos, and three.quarks BatchedRenderer subtrees!
      // Replacing TransformControls handle materials with MeshNormalMaterial removes `.color`,
      // which crashes TransformControlsGizmo.updateMatrixWorld (`color.clone()`) every frame!
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (
          cur === this.root ||
          cur.userData?.__skipMaterialDebug === true ||
          cur.type === 'TransformControlsGizmo' ||
          cur.type === 'TransformControlsPlane' ||
          cur.type === 'TransformControlsRoot' ||
          cur.name === 'ThreeQuarks_BatchedRenderer' ||
          cur.name === 'Editor_Center_Pivot_Proxy'
        ) {
          return;
        }
        cur = cur.parent;
      }

      const orig = obj.material;
      if (!orig) return;
      // Never override transient additive / translucent VFX ribbons, water, or energy barriers!
      const checkMat = Array.isArray(orig) ? orig[0] : orig;
      if (
        checkMat &&
        (checkMat.blending === THREE.AdditiveBlending ||
          (checkMat.transparent && checkMat.opacity < 0.92))
      ) {
        return;
      }
      this.savedMaterials.set(obj, orig);

      const assignMat = (replacement: THREE.Material) => {
        obj.material = Array.isArray(orig) ? orig.map(() => replacement) : replacement;
      };

      if (mode === 'normal') {
        assignMat(normalMat);
      } else if (mode === 'wireframe') {
        assignMat(wireMat);
      } else if (mode === 'uv_checker') {
        assignMat(uvCheckerMat);
      } else if (mode === 'reflection') {
        assignMat(chromeMat);
      } else if (mode === 'albedo') {
        const toAlbedo = (m: THREE.Material): THREE.Material => {
          const std = m as THREE.MeshStandardMaterial;
          const basic = new THREE.MeshBasicMaterial({
            color: std.color ? std.color.clone() : new THREE.Color(0xffffff),
            map: std.map ?? null,
            transparent: m.transparent,
            opacity: m.opacity,
            side: m.side,
          });
          this.tempDebugMaterials.push(basic);
          return basic;
        };
        obj.material = Array.isArray(orig) ? orig.map(toAlbedo) : toAlbedo(orig);
      }
    });
  }

  private getUvCheckerTexture(): THREE.CanvasTexture {
    if (this.uvCheckerTex) return this.uvCheckerTex;
    const size = 512;
    const cells = 8;
    const step = size / cells;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const palette = ['#1e293b', '#38bdf8', '#f43f5e', '#f59e0b'];
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const isDark = (x + y) % 2 === 0;
        const quad = (y >= 4 ? 2 : 0) + (x >= 4 ? 1 : 0);
        ctx.fillStyle = isDark ? '#0f172a' : palette[quad];
        ctx.fillRect(x * step, y * step, step, step);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x * step + 1, y * step + 1, step - 2, step - 2);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 16px monospace';
        ctx.fillText(`${String.fromCharCode(65 + x)}${y + 1}`, x * step + 10, y * step + 26);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    this.uvCheckerTex = tex;
    return tex;
  }

  public dispose(scene?: THREE.Scene): void {
    if (scene) this.applyMaterialDebugMode(scene, 'lit');
    this.clearGroup(this.staticGroup);
    this.clearGroup(this.triggerGroup);
    this.clearGroup(this.dynamicGroup);
    this.wallFillMat.dispose();
    this.wallWireMat.dispose();
    this.platformFillMat.dispose();
    this.platformWireMat.dispose();
    this.ceilingFillMat.dispose();
    this.ceilingWireMat.dispose();
    this.boundaryFillMat.dispose();
    this.boundaryWireMat.dispose();
    this.uvCheckerTex?.dispose();
    this.triggerFillMat.dispose();
    this.triggerWireMat.dispose();
    this.dynamicFillMat.dispose();
    this.dynamicWireMat.dispose();
  }
}
