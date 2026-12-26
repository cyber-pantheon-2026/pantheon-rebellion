import * as THREE from 'three';
import { getStageDef } from '../data/gameData';
import type { HeroId, StageId } from '../types/game';
import { loadHeroModel, type HeroModelHandle } from './heroModels';
import { createSafeWebGLRenderer } from './webglFactory';

/**
 * Full-screen interactive 3D Dual-Hero Showcase Stage for the Chapter Select Menu.
 * Displays the player's chosen 1P (Primary) and 2P (Tag Partner) standing side-by-side
 * on a glowing astral pedestal in the center of the screen!
 */
export class DualHeroMenuStage {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly stageGroup: THREE.Group;
  private readonly accentLight: THREE.PointLight;
  private readonly ringOuter: THREE.Mesh;
  private readonly ringInner: THREE.Mesh;
  private readonly dustPoints: THREE.Points;

  private primaryRig: HeroModelHandle | null = null;
  private secondaryRig: HeroModelHandle | null = null;
  private loadSeq = 0;

  private yawOffset = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private elapsed = 0;
  private lastTs = performance.now();
  private rafId = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    const rect = container.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(2, Math.floor(rect.height || window.innerHeight));

    const { renderer } = createSafeWebGLRenderer(true);
    this.renderer = renderer;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(w, h, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.dataset.testid = 'menu-dual-hero-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090716');
    this.scene.fog = new THREE.FogExp2('#090716', 0.045);

    this.camera = new THREE.PerspectiveCamera(34, w / h, 0.2, 80);
    this.applyResponsiveCamera(w, h);

    // Dramatic 3-point anime showcase lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e1136, 1.15);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(3.2, 5.5, 4.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x67e8f9, 1.35);
    rim.position.set(-3.8, 3.2, -3.5);
    this.scene.add(rim);

    this.accentLight = new THREE.PointLight(0x38bdf8, 3.6, 14);
    this.accentLight.position.set(0, 2.3, 1.2);
    this.scene.add(this.accentLight);

    // Center Astral Pedestal & Dual Rotating Rings
    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.9, 0.24, 48),
      new THREE.MeshStandardMaterial({
        color: 0x141029,
        roughness: 0.28,
        metalness: 0.72,
      }),
    );
    floor.position.y = -0.12;
    floor.receiveShadow = true;
    this.stageGroup.add(floor);

    const innerDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(2.15, 2.15, 0.03, 48),
      new THREE.MeshStandardMaterial({
        color: 0x1d163c,
        emissive: 0x0f172a,
        roughness: 0.22,
        metalness: 0.65,
      }),
    );
    innerDisk.position.y = 0.01;
    innerDisk.receiveShadow = true;
    this.stageGroup.add(innerDisk);

    this.ringOuter = new THREE.Mesh(
      new THREE.TorusGeometry(2.42, 0.032, 10, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 }),
    );
    this.ringOuter.rotation.x = Math.PI / 2;
    this.ringOuter.position.y = 0.05;
    this.stageGroup.add(this.ringOuter);

    this.ringInner = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.022, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xa78bfa, transparent: true, opacity: 0.7 }),
    );
    this.ringInner.rotation.x = Math.PI / 2;
    this.ringInner.position.y = 0.04;
    this.stageGroup.add(this.ringInner);

    // Ambient floating star motes
    const moteCount = 90;
    const posArr = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.4 + Math.random() * 4.5;
      posArr[i * 3] = Math.cos(a) * r;
      posArr[i * 3 + 1] = 0.2 + Math.random() * 3.4;
      posArr[i * 3 + 2] = Math.sin(a) * r - 0.5;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    this.dustPoints = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: 0x7dd3fc,
        size: 0.055,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.scene.add(this.dustPoints);

    // Pointer orbit drag to admire the dual heroes
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        if (this.disposed) return;
        for (const e of entries) {
          const nw = Math.max(2, Math.floor(e.contentRect.width));
          const nh = Math.max(2, Math.floor(e.contentRect.height));
          this.applyResponsiveCamera(nw, nh);
          this.renderer.setSize(nw, nh, false);
        }
      });
      this.resizeObserver.observe(container);
    }

    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.animate);
  }

  private applyResponsiveCamera(w: number, h: number): void {
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    if (aspect < 0.85) {
      // Portrait mobile framing: pull back & aim lower so both heroes sit cleanly in the upper open viewport!
      this.camera.fov = 38;
      this.camera.position.set(0, 1.48, 7.6);
      this.camera.lookAt(0, 0.15, 0);
    } else {
      this.camera.fov = 34;
      this.camera.position.set(0, 1.62, 5.15);
      this.camera.lookAt(0, 0.96, 0);
    }
    this.camera.updateProjectionMatrix();
  }

  public setStageTheme(stageId: StageId): void {
    const def = getStageDef(stageId);
    this.accentLight.color.setHex(def.accentNum);
    (this.ringOuter.material as THREE.MeshBasicMaterial).color.setHex(def.accentNum);
    (this.dustPoints.material as THREE.PointsMaterial).color.setHex(def.accentNum);
  }

  public async setHeroes(primaryId: HeroId, secondaryId: HeroId | null): Promise<void> {
    const seq = ++this.loadSeq;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const [pRig, sRig] = await Promise.all([
      loadHeroModel(primaryId, maxAniso),
      secondaryId ? loadHeroModel(secondaryId, maxAniso) : Promise.resolve(null),
    ]);

    if (this.disposed || seq !== this.loadSeq) {
      pRig.dispose();
      sRig?.dispose();
      return;
    }

    if (this.primaryRig) {
      this.stageGroup.remove(this.primaryRig.root);
      this.primaryRig.dispose();
    }
    if (this.secondaryRig) {
      this.stageGroup.remove(this.secondaryRig.root);
      this.secondaryRig.dispose();
    }

    this.primaryRig = pRig;
    this.secondaryRig = sRig;

    if (sRig) {
      // Side-by-side heroic stance (1P slightly left-forward, 2P right-companion!)
      pRig.root.position.set(-0.68, 0.02, 0.24);
      pRig.root.rotation.y = 0.2;
      sRig.root.position.set(0.74, 0.02, -0.22);
      sRig.root.rotation.y = -0.24;
      this.stageGroup.add(pRig.root, sRig.root);
    } else {
      // Solo centered hero stance
      pRig.root.position.set(0, 0.02, 0.12);
      pRig.root.rotation.y = 0;
      this.stageGroup.add(pRig.root);
    }
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.isDragging = true;
    this.lastPointerX = e.clientX;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    this.yawOffset = THREE.MathUtils.clamp(this.yawOffset + dx * 0.008, -1.2, 1.2);
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private animate = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;
    this.elapsed += dt;

    this.stageGroup.rotation.y += (this.yawOffset - this.stageGroup.rotation.y) * Math.min(1, dt * 6);
    this.ringOuter.rotation.z = this.elapsed * 0.35;
    this.ringInner.rotation.z = -this.elapsed * 0.55;
    this.dustPoints.rotation.y = this.elapsed * 0.08;

    this.primaryRig?.update(dt, this.elapsed, false, 0);
    this.secondaryRig?.update(dt, this.elapsed + 1.1, false, 0);

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.primaryRig?.dispose();
    this.secondaryRig?.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
