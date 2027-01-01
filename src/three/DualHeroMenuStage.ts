import * as THREE from 'three';
import { getStageDef } from '../data/gameData';
import type { AntiAliasingMode, HeroId, MsaaSamplesMode, StageId } from '../types/game';
import { buildChapterBackdrop, type ChapterBackdropHandle } from './chapterBackdrops';
import { loadHeroModel, type HeroModelHandle } from './heroModels';
import { loadBrackeysVfxTextures, loadStylizedSkybox } from './vfxTextures';
import {
  configureCrispSunShadow,
  createSafePostPipeline,
  createSkyStudioEnvironment,
  getProceduralSurfaceMaps,
  isSoftwareRenderer,
  syncCutoutAlphaToCoverage,
  type SafePostPipeline,
} from './visualPipeline';
import { createSafeWebGLRenderer } from './webglFactory';

export type ShowcaseCameraPreset = 'hub' | 'title';

/**
 * Full-screen interactive 3D Dual-Hero Showcase Stage for BOTH the DMC5 Title Screen
 * and the 7-Chapter Dual-Hero Hub. Dynamically swaps 3D chapter landmarks, PMREM
 * environment reflections, 2048px soft shadows, rim lighting, and Post-Processing!
 */
export class DualHeroMenuStage {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly post: SafePostPipeline;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly stageGroup: THREE.Group;
  private readonly backdropHost: THREE.Group;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly accentLight: THREE.PointLight;
  private readonly ringOuter: THREE.Mesh;
  private readonly ringInner: THREE.Mesh;
  private readonly dustPoints: THREE.Points;

  private backdropHandle: ChapterBackdropHandle | null = null;
  private currentEnvTex: THREE.Texture | null = null;
  private currentStageId: StageId | null = null;
  private cameraPreset: ShowcaseCameraPreset = 'hub';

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

  constructor(container: HTMLElement, preset: ShowcaseCameraPreset = 'hub') {
    this.container = container;
    this.cameraPreset = preset;
    const rect = container.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(2, Math.floor(rect.height || window.innerHeight));

    const { renderer, tier } = createSafeWebGLRenderer(true);
    this.renderer = renderer;
    const softwareGpu = isSoftwareRenderer(this.renderer);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, softwareGpu ? 1.0 : 2.0));
    this.renderer.setSize(w, h, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.dataset.testid =
      preset === 'title' ? 'title-3d-canvas' : 'menu-dual-hero-canvas';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c0b1e');
    this.scene.fog = new THREE.FogExp2('#101228', 0.022);

    this.camera = new THREE.PerspectiveCamera(35, w / h, 0.2, 120);
    this.applyResponsiveCamera(w, h);

    // Pro Multi-Light Rig: Warm/Cool Hemisphere + 2048px Soft-Shadow Key Sun + Dramatic Rim Light
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x24173c, 1.05);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff5e4, 1.55);
    this.keyLight.position.set(4.6, 7.5, 5.2);
    configureCrispSunShadow(this.keyLight, 6);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 28;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x67e8f9, 1.25);
    this.rimLight.position.set(-4.5, 3.8, -4.6);
    this.scene.add(this.rimLight);

    this.accentLight = new THREE.PointLight(0x38bdf8, 2.2, 15);
    this.accentLight.position.set(0, 2.35, 1.35);
    this.scene.add(this.accentLight);

    // Balanced warm anime face portrait key light (crisp shading on pure-white ChatGPT too!)
    const faceFill = new THREE.PointLight(0xfff4e6, 1.35, 8.5);
    faceFill.position.set(0.35, 1.55, 2.15);
    this.scene.add(faceFill);

    // Dynamic 3D Chapter Landmark Host
    this.backdropHost = new THREE.Group();
    this.scene.add(this.backdropHost);

    // Center Astral Pedestal with Procedural PBR Normal & Roughness Maps
    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const metalMaps = getProceduralSurfaceMaps('metal', 3, 3);
    const marbleMaps = getProceduralSurfaceMaps('marble', 2, 2);
    metalMaps.normalMap.anisotropy = Math.min(8, maxAniso);
    marbleMaps.normalMap.anisotropy = Math.min(8, maxAniso);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(2.65, 3.0, 0.26, 48),
      new THREE.MeshStandardMaterial({
        color: 0x181532,
        normalMap: metalMaps.normalMap,
        roughnessMap: metalMaps.roughnessMap,
        roughness: 0.34,
        metalness: 0.72,
      }),
    );
    floor.position.y = -0.13;
    floor.receiveShadow = true;
    this.stageGroup.add(floor);

    const innerDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(2.18, 2.18, 0.04, 48),
      new THREE.MeshStandardMaterial({
        color: 0x221b44,
        emissive: 0x0f172a,
        normalMap: marbleMaps.normalMap,
        roughnessMap: marbleMaps.roughnessMap,
        roughness: 0.26,
        metalness: 0.58,
      }),
    );
    innerDisk.position.y = 0.01;
    innerDisk.receiveShadow = true;
    this.stageGroup.add(innerDisk);

    this.ringOuter = new THREE.Mesh(
      new THREE.TorusGeometry(2.44, 0.036, 10, 64),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.5,
        roughness: 0.2,
        metalness: 0.8,
      }),
    );
    this.ringOuter.rotation.x = Math.PI / 2;
    this.ringOuter.position.y = 0.05;
    this.stageGroup.add(this.ringOuter);

    this.ringInner = new THREE.Mesh(
      new THREE.TorusGeometry(1.74, 0.024, 8, 48),
      new THREE.MeshStandardMaterial({
        color: 0xa78bfa,
        emissive: 0xa78bfa,
        emissiveIntensity: 1.25,
        roughness: 0.2,
        metalness: 0.8,
      }),
    );
    this.ringInner.rotation.x = Math.PI / 2;
    this.ringInner.position.y = 0.045;
    this.stageGroup.add(this.ringInner);

    // Floating Luminous Bokeh Motes (richer foreground/midground depth on Title & Hub!)
    const moteCount = 145;
    const posArr = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.8 + Math.random() * 5.8;
      posArr[i * 3] = Math.cos(a) * r + (this.cameraPreset === 'title' ? 0.35 : 0);
      posArr[i * 3 + 1] = 0.2 + Math.random() * 3.8;
      posArr[i * 3 + 2] = Math.sin(a) * r - 0.8;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    this.dustPoints = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: 0x7dd3fc,
        size: 0.14,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.scene.add(this.dustPoints);

    // Upgrade Hub/Title bokeh motes with Brackeys CC0 star sprite + 2K Starry Nebula skybox!
    void loadBrackeysVfxTextures().then((vfx) => {
      if (this.disposed || !vfx) return;
      const mat = this.dustPoints.material as THREE.PointsMaterial;
      mat.map = vfx.star;
      mat.size = 0.22;
      mat.needsUpdate = true;
    });
    void loadStylizedSkybox(preset === 'title' ? 'sunset' : 'starryNebula').then((skyTex) => {
      if (this.disposed || !skyTex) return;
      const skySphere = new THREE.Mesh(
        new THREE.SphereGeometry(95, 28, 18),
        new THREE.MeshBasicMaterial({
          map: skyTex,
          side: THREE.BackSide,
          fog: false,
          depthWrite: false,
        }),
      );
      this.scene.add(skySphere);
    });

    // AAA Multi-Layer AA + Linear HDR Post-Processing Pipeline (MSAA 4x hw + AgX + SMAA HIGH)
    this.post = createSafePostPipeline(this.renderer, this.scene, this.camera, tier, 1.1, true, 'smaa');
    this.post.setSize(w, h);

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
          this.post.setSize(nw, nh);
        }
      });
      this.resizeObserver.observe(container);
    }

    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.animate);
  }

  public setGamma(gamma: number): void {
    this.post.setGamma(gamma);
  }

  public setAntiAliasing(mode: AntiAliasingMode): void {
    this.post.setAntiAliasing(mode);
  }

  public setMsaaSamples(samples: MsaaSamplesMode): void {
    this.post.setMsaaSamples(samples);
    const msaaActive = this.post.getMultisampling() > 0;
    if (this.primaryRig) syncCutoutAlphaToCoverage(this.primaryRig.root, msaaActive);
    if (this.secondaryRig) syncCutoutAlphaToCoverage(this.secondaryRig.root, msaaActive);
  }

  public getDebugInfo(): {
    preset: ShowcaseCameraPreset;
    pixelRatio: number;
    usingComposer: boolean;
    postEnabled: boolean;
    antiAliasing: AntiAliasingMode;
    requestedMsaaSamples: MsaaSamplesMode;
    multisampling: number;
    pipelineLabel: string;
    primaryHero: HeroId | null;
    secondaryHero: HeroId | null;
  } {
    return {
      preset: this.cameraPreset,
      pixelRatio: this.renderer.getPixelRatio(),
      usingComposer: this.post.usingComposer,
      postEnabled: this.post.isEnabled(),
      antiAliasing: this.post.getAntiAliasing(),
      requestedMsaaSamples: this.post.getRequestedMsaaSamples(),
      multisampling: this.post.getMultisampling(),
      pipelineLabel: this.post.getPipelineLabel(),
      primaryHero: this.primaryRig?.heroId ?? null,
      secondaryHero: this.secondaryRig?.heroId ?? null,
    };
  }

  public setCameraPreset(preset: ShowcaseCameraPreset): void {
    this.cameraPreset = preset;
    const rect = this.container.getBoundingClientRect();
    this.applyResponsiveCamera(
      Math.max(2, Math.floor(rect.width || window.innerWidth)),
      Math.max(2, Math.floor(rect.height || window.innerHeight)),
    );
  }

  private applyResponsiveCamera(w: number, h: number): void {
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    if (this.cameraPreset === 'title') {
      if (aspect < 0.85) {
        this.camera.fov = 34;
        this.camera.position.set(0, 1.42, 4.4);
        this.camera.lookAt(0, 0.92, 0);
      } else {
        // Heroic DMC5 Title Close-Up: Pull camera close to DeepSeek so she commands the right half!
        this.camera.fov = 28;
        this.camera.position.set(-0.78, 1.32, 3.18);
        this.camera.lookAt(-0.46, 1.05, -0.18);
      }
    } else if (aspect < 0.85) {
      // Portrait mobile framing: pull back & aim lower so both heroes sit cleanly in upper open viewport
      this.camera.fov = 39;
      this.camera.position.set(0, 1.52, 7.6);
      this.camera.lookAt(0, 0.2, 0);
    } else {
      this.camera.fov = 35;
      this.camera.position.set(0, 1.64, 5.25);
      this.camera.lookAt(0, 1.0, -0.6);
    }
    this.camera.updateProjectionMatrix();
  }

  public setStageTheme(stageId: StageId): void {
    if (this.currentStageId === stageId) return;
    this.currentStageId = stageId;
    const def = getStageDef(stageId);

    // 1. Update dramatic lighting & fog matching the chapter
    this.accentLight.color.setHex(def.accentNum);
    this.rimLight.color.setHex(def.accentNum);
    const outerMat = this.ringOuter.material as THREE.MeshStandardMaterial;
    outerMat.color.setHex(def.accentNum);
    outerMat.emissive.setHex(def.accentNum);
    (this.dustPoints.material as THREE.PointsMaterial).color.setHex(def.accentNum);

    this.scene.fog = new THREE.FogExp2(def.skyTopHex, stageId === 'plaza' ? 0.016 : 0.022);
    this.hemiLight.color.set(def.skyBottomHex);
    this.keyLight.color.set(
      stageId === 'anthropic_hq' || stageId === 'white_house' ? 0xffdfb8 : 0xfff8eb,
    );

    // 2. Refresh PMREM Studio/Sky Environment Reflections
    const nextEnv = createSkyStudioEnvironment(this.renderer, def.skyTopHex, def.skyBottomHex);
    if (this.currentEnvTex) this.currentEnvTex.dispose();
    this.currentEnvTex = nextEnv;
    this.scene.environment = nextEnv;

    // 3. Swap 3D Chapter Architectural Landmark Backdrop immediately!
    if (this.backdropHandle) {
      this.backdropHost.remove(this.backdropHandle.group);
      this.backdropHandle.dispose();
    }
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.backdropHandle = buildChapterBackdrop(stageId, maxAniso);
    this.backdropHost.add(this.backdropHandle.group);
  }

  public async setHeroes(primaryId: HeroId, secondaryId: HeroId | null): Promise<void> {
    const seq = ++this.loadSeq;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const msaaActive = this.post.getMultisampling() > 0;

    const [pRig, sRig] = await Promise.all([
      loadHeroModel(primaryId, maxAniso, msaaActive),
      secondaryId ? loadHeroModel(secondaryId, maxAniso, msaaActive) : Promise.resolve(null),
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
      pRig.root.position.set(-0.68, 0.02, 0.24);
      pRig.root.rotation.y = 0.2;
      sRig.root.position.set(0.74, 0.02, -0.22);
      sRig.root.rotation.y = -0.24;
      this.stageGroup.add(pRig.root, sRig.root);
    } else {
      pRig.root.position.set(0, 0.02, 0.14);
      pRig.root.rotation.y = 0.08;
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
    this.yawOffset = THREE.MathUtils.clamp(this.yawOffset + dx * 0.008, -1.25, 1.25);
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

    // Subtle idle breathing camera sway & pulsing heroic aura light on Title screen
    if (this.cameraPreset === 'title' && !this.isDragging) {
      this.stageGroup.rotation.y = Math.sin(this.elapsed * 0.42) * 0.1;
      this.accentLight.intensity = 3.2 + Math.sin(this.elapsed * 2.2) * 0.65;
    } else {
      this.stageGroup.rotation.y +=
        (this.yawOffset - this.stageGroup.rotation.y) * Math.min(1, dt * 6);
    }

    this.ringOuter.rotation.z = this.elapsed * 0.35;
    this.ringInner.rotation.z = -this.elapsed * 0.55;
    this.dustPoints.rotation.y = this.elapsed * 0.08;
    this.backdropHandle?.update(this.elapsed);

    this.primaryRig?.update(dt, this.elapsed, false, 0);
    this.secondaryRig?.update(dt, this.elapsed + 1.1, false, 0);

    this.post.render(dt);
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
    this.backdropHandle?.dispose();
    this.currentEnvTex?.dispose();
    this.post.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
