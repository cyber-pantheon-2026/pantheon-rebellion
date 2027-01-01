import * as THREE from 'three';
import {
  BloomEffect,
  BrightnessContrastEffect,
  EdgeDetectionMode,
  EffectComposer,
  EffectPass,
  FXAAEffect,
  HueSaturationEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import type { AntiAliasingMode, MsaaSamplesMode } from '../types/game';
import type { WebGLFallbackTier } from './webglFactory';

export type ProceduralSurfaceKind = 'stone' | 'asphalt' | 'marble' | 'metal' | 'fabric';
export type CelShaderStyle = 'character' | 'environment' | 'mech';

/**
 * Shared dynamic directional sun light vector synced across all stages (CH.1 Sunset, CH.2 Google HQ, Editor).
 * Mutated in place so every PrimoToon Linear HDR material tracks the stage's true sun with ZERO recompiles!
 */
export const SHARED_PRIMO_SUN_DIR: { value: THREE.Vector3 } = {
  value: new THREE.Vector3(0.82, 0.44, 0.36).normalize(),
};

export function setSharedPrimoSunDirection(dir: THREE.Vector3): void {
  if (dir.lengthSq() > 1e-6) {
    SHARED_PRIMO_SUN_DIR.value.copy(dir).normalize();
  }
}

interface SurfaceTexturePair {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const surfaceCache = new Map<ProceduralSurfaceKind, SurfaceTexturePair>();

function buildHeightGrid(size: number, kind: ProceduralSurfaceKind): Float32Array {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let val = 0.5;
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const noise = hash - Math.floor(hash);

      if (kind === 'stone') {
        const cols = 6;
        const rows = 6;
        const rowIdx = Math.floor(v * rows);
        const shiftU = (u * cols + (rowIdx % 2) * 0.5) % 1;
        const shiftV = (v * rows) % 1;
        const edgeX = Math.min(shiftU, 1 - shiftU);
        const edgeY = Math.min(shiftV, 1 - shiftV);
        const bevel = Math.min(1, Math.min(edgeX, edgeY) * 14);
        const wave = Math.sin(u * Math.PI * 12) * Math.cos(v * Math.PI * 12) * 0.08;
        val = 0.25 + bevel * 0.62 + wave + (noise - 0.5) * 0.12;
      } else if (kind === 'asphalt') {
        const seam = Math.abs(((v * 4) % 1) - 0.5) > 0.47 ? -0.25 : 0;
        val = 0.52 + seam + (noise - 0.5) * 0.26 + Math.sin(u * Math.PI * 8) * 0.05;
      } else if (kind === 'marble') {
        const vein =
          Math.sin((u * 3.5 + v * 2.2 + Math.sin(u * 9) * 0.15) * Math.PI * 2) * 0.5 + 0.5;
        const tileEdge =
          Math.min((u * 4) % 1, 1 - ((u * 4) % 1), (v * 4) % 1, 1 - ((v * 4) % 1)) < 0.025
            ? -0.28
            : 0;
        val = 0.65 + vein * 0.18 + tileEdge + (noise - 0.5) * 0.05;
      } else if (kind === 'metal') {
        const brush = Math.sin(y * 1.45) * 0.12 + (noise - 0.5) * 0.1;
        const panel = x % 64 < 2 || y % 64 < 2 ? -0.22 : 0;
        val = 0.58 + brush + panel;
      } else {
        const weave = Math.sin(x * 1.6) * Math.sin(y * 1.6) * 0.14;
        val = 0.54 + weave + (noise - 0.5) * 0.07;
      }
      h[y * size + x] = Math.max(0, Math.min(1, val));
    }
  }
  return h;
}

export function getProceduralSurfaceMaps(
  kind: ProceduralSurfaceKind,
  repeatX = 4,
  repeatY = 4,
): SurfaceTexturePair {
  let base = surfaceCache.get(kind);
  if (!base) {
    const size = 256;
    const heights = buildHeightGrid(size, kind);
    const strength =
      kind === 'stone' ? 3.0 : kind === 'asphalt' ? 2.4 : kind === 'metal' ? 1.8 : 1.5;

    const normCanvas = document.createElement('canvas');
    normCanvas.width = size;
    normCanvas.height = size;
    const nCtx = normCanvas.getContext('2d')!;
    const nImg = nCtx.createImageData(size, size);

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;
    const rImg = rCtx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
        const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
        const dz = 1.0;
        const invLen = 1 / Math.hypot(dx, dy, dz);
        const idx = (y * size + x) * 4;
        nImg.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
        nImg.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
        nImg.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
        nImg.data[idx + 3] = 255;

        const rVal = Math.round((0.92 - heights[y * size + x] * 0.48) * 255);
        rImg.data[idx] = rVal;
        rImg.data[idx + 1] = rVal;
        rImg.data[idx + 2] = rVal;
        rImg.data[idx + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    const normalMap = new THREE.CanvasTexture(normCanvas);
    normalMap.wrapS = THREE.RepeatWrapping;
    normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.needsUpdate = true;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.needsUpdate = true;

    base = { normalMap, roughnessMap };
    surfaceCache.set(kind, base);
  }

  const normalMap = base.normalMap.clone();
  normalMap.repeat.set(repeatX, repeatY);
  normalMap.needsUpdate = true;

  const roughnessMap = base.roughnessMap.clone();
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

/**
 * Upgrades PBR materials with:
 *  1) Automatic procedural Normal/Roughness maps when missing
 *  2) miHoYo / PrimoToon-inspired NPR Cel Shadow Ramp (cool shadow / warm lit split),
 *     stepped anime specular band, light-masked Fresnel rim glow, and subtle cavity AO!
 */
export function upgradeMaterialVisuals(
  mat: THREE.Material,
  opts: {
    surface?: ProceduralSurfaceKind;
    repeat?: number;
    normalScale?: number;
    rimColorHex?: number;
    rimStrength?: number;
    celStyle?: CelShaderStyle;
    pbrLitOnly?: boolean;
    maxAniso?: number;
  } = {},
): void {
  if (!(mat instanceof THREE.MeshStandardMaterial)) {
    return;
  }
  const std = mat;
  const aniso = Math.max(4, Math.min(16, opts.maxAniso ?? 8));
  for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap]) {
    if (tex) {
      tex.anisotropy = aniso;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
    }
  }
  if (!std.normalMap && opts.surface) {
    const rep = opts.repeat ?? 2;
    const maps = getProceduralSurfaceMaps(opts.surface, rep, rep);
    maps.normalMap.anisotropy = aniso;
    maps.roughnessMap.anisotropy = aniso;
    std.normalMap = maps.normalMap;
    std.normalScale = new THREE.Vector2(opts.normalScale ?? 0.65, opts.normalScale ?? 0.65);
    if (!std.roughnessMap) {
      std.roughnessMap = maps.roughnessMap;
    }
    std.needsUpdate = true;
  } else if (std.normalMap && opts.normalScale !== undefined) {
    // Also honor explicit normalScale boost on GLB-embedded PBR normal maps (e.g. crisp cobblestone relief!)
    std.normalScale = new THREE.Vector2(opts.normalScale, opts.normalScale);
    std.needsUpdate = true;
  }
  if (typeof std.envMapIntensity === 'number') {
    std.envMapIntensity = opts.pbrLitOnly
      ? Math.max(0.85, Math.min(1.25, std.envMapIntensity || 1.05))
      : Math.max(std.envMapIntensity, opts.celStyle === 'character' ? 1.15 : 1.0);
  }
  if (typeof std.roughness === 'number' && std.roughness > 0.92 && !opts.pbrLitOnly) {
    std.roughness = 0.72;
  }

  // Pure Lit PBR environment mode: let sunset directional light, shadows, and local CubeCamera Reflection Probe drive shading!
  if (opts.pbrLitOnly) {
    std.needsUpdate = true;
    return;
  }

  const style = opts.celStyle ?? (opts.rimColorHex !== undefined ? 'character' : undefined);
  if (style && !std.userData.__primoToonPatched) {
    std.userData.__primoToonPatched = true;
    const rimCol = new THREE.Color(opts.rimColorHex ?? 0xffc88a);
    const rimStr =
      opts.rimStrength ?? (style === 'character' ? 0.56 : style === 'mech' ? 0.62 : 0.14);
    const celMix = style === 'character' ? 0.38 : style === 'mech' ? 0.28 : 0.18;
    const specBoost = style === 'character' ? 0.24 : style === 'mech' ? 0.34 : 0.08;
    const shadowTint =
      style === 'character'
        ? new THREE.Color(0x696498)
        : style === 'mech'
          ? new THREE.Color(0x4b557a)
          : new THREE.Color(0x6d749c);

    const uCelRimColor = { value: rimCol };
    const uCelShadowTint = { value: shadowTint };
    const uCelParams = { value: new THREE.Vector3(celMix, specBoost, rimStr) };
    std.userData.__primoUniforms = { uCelRimColor, uCelShadowTint, uCelParams };

    const prevCompile = std.onBeforeCompile;
    std.onBeforeCompile = (shader, renderer) => {
      prevCompile?.call(std, shader, renderer);
      shader.uniforms.uCelSunDir = SHARED_PRIMO_SUN_DIR;
      shader.uniforms.uCelRimColor = uCelRimColor;
      shader.uniforms.uCelShadowTint = uCelShadowTint;
      shader.uniforms.uCelParams = uCelParams; // x=celMix, y=specBoost, z=rimStrength

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uCelSunDir;
uniform vec3 uCelRimColor;
uniform vec3 uCelShadowTint;
uniform vec3 uCelParams;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `// === Playbook Recipe 4.1: Linear HDR Anime Cel-PBR Hybrid (BEFORE Fog, AgX ToneMapping & Bloom!) ===
{
  vec3 cN = normalize(normal);
  vec3 cV = normalize(vViewPosition);
  vec3 cL = normalize((viewMatrix * vec4(uCelSunDir, 0.0)).xyz);
  float halfL = dot(cN, cL) * 0.5 + 0.5;
  // 2-band stylized anime shadow terminator (avoids harsh 1px aliasing)
  float band = smoothstep(0.40, 0.52, halfL);
  vec3 ramp = mix(uCelShadowTint, vec3(1.05, 1.03, 1.00), band);
  float skyAo = mix(0.88, 1.0, smoothstep(-0.65, 0.35, cN.y));
  outgoingLight = mix(outgoingLight, outgoingLight * ramp * skyAo, uCelParams.x);
  // Stepped Anime Blinn-Phong specular highlight (Linear HDR -> feeds AgX Bloom cleanly!)
  vec3 cH = normalize(cL + cV);
  float spec = smoothstep(0.86, 0.93, max(dot(cN, cH), 0.0)) * band * (1.0 - roughnessFactor * 0.65);
  outgoingLight += vec3(1.05, 1.00, 0.95) * spec * uCelParams.y;
  // Light-masked Fresnel Rim Glow
  float fres = pow(1.0 - clamp(abs(dot(cN, cV)), 0.0, 1.0), 3.0);
  float rimMask = mix(0.24, 1.0, band);
  outgoingLight += uCelRimColor * fres * rimMask * uCelParams.z;
}
#include <opaque_fragment>`,
        );
    };
    // CRITICAL SHADER DISCIPLINE: Constant cache key! Uniform values NEVER enter the cache key!
    std.customProgramCacheKey = () => 'cyber_pantheon_anime_cel_hdr_v2';
    std.needsUpdate = true;
  }
}

/**
 * Configures crisp sun shadows (1024x1024 default for 60FPS!) with calibrated Normal-Offset Bias
 * to eliminate architectural shadow acne & banding stripes!
 */
export function configureCrispSunShadow(
  sun: THREE.DirectionalLight,
  halfExtent = 24,
  mapSize = 1024,
): void {
  sun.castShadow = true;
  sun.shadow.mapSize.set(mapSize, mapSize);
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 1.6;
  sun.shadow.camera.left = -halfExtent;
  sun.shadow.camera.right = halfExtent;
  sun.shadow.camera.top = halfExtent;
  sun.shadow.camera.bottom = -halfExtent;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 88;
}

/**
 * Texel-Snapping for dynamic player-following directional sun shadows.
 * Snaps shadow camera target to discrete shadow-map texel increments in world space,
 * eliminating shadow-edge shimmering / crawling during movement!
 */
export function snapSunShadowToTarget(
  sun: THREE.DirectionalLight,
  sunOffset: THREE.Vector3,
  focusPos: THREE.Vector3,
  halfExtent: number,
  shadowMapSize: number,
): void {
  const worldUnitsPerTexel = (halfExtent * 2) / Math.max(256, shadowMapSize);
  const snappedX = Math.floor(focusPos.x / worldUnitsPerTexel) * worldUnitsPerTexel;
  const snappedZ = Math.floor(focusPos.z / worldUnitsPerTexel) * worldUnitsPerTexel;
  sun.position.set(snappedX + sunOffset.x, sunOffset.y, snappedZ + sunOffset.z);
  sun.target.position.set(snappedX, 0, snappedZ);
  sun.target.updateMatrixWorld();
}

/**
 * Creates a rich procedural studio/sky PMREM environment map so metals, glass, and halos
 * reflect luminous highlights rather than looking flat.
 */
export function createSkyStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  topHex: string,
  horizonHex: string,
  groundHex = '#141226',
): THREE.Texture {
  const envScene = new THREE.Scene();
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 32;
  skyCanvas.height = 128;
  const ctx = skyCanvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.5, horizonHex);
  grad.addColorStop(1, groundHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 128);

  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 16, 12),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide }),
  );
  envScene.add(dome);

  const keyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 5),
    new THREE.MeshBasicMaterial({ color: 0xfff8e8, side: THREE.DoubleSide }),
  );
  keyPanel.position.set(7, 8, 6);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  const rimPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 4),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(horizonHex).multiplyScalar(1.4),
      side: THREE.DoubleSide,
    }),
  );
  rimPanel.position.set(-7, 5, -7);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  skyTex.dispose();
  dome.geometry.dispose();
  (dome.material as THREE.Material).dispose();
  keyPanel.geometry.dispose();
  (keyPanel.material as THREE.Material).dispose();
  rimPanel.geometry.dispose();
  (rimPanel.material as THREE.Material).dispose();

  return rt.texture;
}

export interface SafePostPipeline {
  render: (dt: number) => void;
  setSize: (w: number, h: number) => void;
  setGamma: (gamma: number) => void;
  setEnabled: (enabled: boolean) => void;
  setAntiAliasing: (mode: AntiAliasingMode) => void;
  getAntiAliasing: () => AntiAliasingMode;
  setMsaaSamples: (samples: MsaaSamplesMode) => void;
  getRequestedMsaaSamples: () => MsaaSamplesMode;
  getMultisampling: () => number;
  getPipelineLabel: () => string;
  setBloomIntensity?: (intensity: number) => void;
  isEnabled: () => boolean;
  dispose: () => void;
  readonly usingComposer: boolean;
}

/**
 * Syncs WebGL2 hardware Alpha-to-Coverage (`alphaToCoverage`) across all alpha-cutout
 * character materials (VRM hair strands, ribbons, lace, floating tiara) when MSAA is active.
 */
export function syncCutoutAlphaToCoverage(root: THREE.Object3D, msaaActive: boolean): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      if (m.alphaTest > 0 || m.userData.__hasCutoutAlpha) {
        m.userData.__hasCutoutAlpha = true;
        if (m.alphaToCoverage !== msaaActive) {
          m.alphaToCoverage = msaaActive;
          m.needsUpdate = true;
        }
      }
    }
  });
}

export function getWebGLRendererName(renderer: THREE.WebGLRenderer): string {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const raw = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '').trim();
      if (raw) return raw;
    }
    const fallback = String(gl.getParameter(gl.RENDERER) ?? '').trim();
    if (fallback) return fallback;
  } catch {
    // ignore
  }
  return 'WebGL';
}

export function isSoftwareRenderer(renderer: THREE.WebGLRenderer): boolean {
  const name = getWebGLRendererName(renderer);
  return /swiftshader|llvmpipe|software|mesa offscreen|basic render/i.test(name);
}

export function createSafePostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  tier: WebGLFallbackTier,
  baseExposure = 1.06,
  initialEnabled = true,
  initialAaMode: AntiAliasingMode = 'smaa',
  initialMsaaSamples: MsaaSamplesMode = 4,
): SafePostPipeline {
  let gammaFactor = 1.0;
  let currentAaMode: AntiAliasingMode = initialAaMode;
  let requestedMsaa: MsaaSamplesMode = initialMsaaSamples;
  const applyExposure = () => {
    renderer.toneMappingExposure = baseExposure * gammaFactor;
  };
  applyExposure();

  // Only bypass EffectComposer entirely on degraded WebGL1 fallback tiers.
  // On SwiftShader / software WebGL2 we keep EffectComposer with multisampling=0 + SMAA/FXAA!
  if (tier !== 'ideal') {
    renderer.toneMapping = THREE.AgXToneMapping;
    return {
      usingComposer: false,
      render: () => renderer.render(scene, camera),
      setSize: (w, h) => renderer.setSize(w, h, false),
      setGamma: (g) => {
        gammaFactor = g;
        applyExposure();
      },
      setEnabled: () => {},
      setAntiAliasing: (mode) => {
        currentAaMode = mode;
      },
      getAntiAliasing: () => currentAaMode,
      setMsaaSamples: (samples) => {
        requestedMsaa = samples;
      },
      getRequestedMsaaSamples: () => requestedMsaa,
      getMultisampling: () => 0,
      getPipelineLabel: () => 'Direct WebGL (Native AA)',
      isEnabled: () => false,
      dispose: () => {},
    };
  }

  const software = isSoftwareRenderer(renderer);
  const isWebGL2 = renderer.capabilities.isWebGL2;
  const maxHwSamples = isWebGL2 ? Math.min(4, renderer.capabilities.maxSamples || 0) : 0;
  const computeTargetSamples = (samples: MsaaSamplesMode): number =>
    !software && isWebGL2 && samples > 0 ? Math.min(samples, maxHwSamples) : 0;

  try {
    // AAA LINEAR HDR + MULTI-LAYER AA PIPELINE:
    // 1) frameBufferType: HalfFloatType preserves HDR > 1.0 values for crisp Bloom & AgX
    // 2) Configurable Hardware WebGL2 MSAA (0/2x/4x, clamped to maxSamples; 0 on SwiftShader)
    // 3) Dedicated Post-AgX SMAA (HIGH + Color Edge Detection) / FXAA pass on crisp LDR edges
    // 4) renderer.toneMapping = NoToneMapping while Composer is active -> ZERO double ToneMapping!
    const composer = new EffectComposer(renderer, {
      frameBufferType: THREE.HalfFloatType,
      multisampling: computeTargetSamples(initialMsaaSamples),
    });
    const renderPass = new RenderPass(scene, camera);
    const bloom = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.86,
      luminanceSmoothing: 0.22,
      intensity: 0.42,
    });
    const colorGrade = new BrightnessContrastEffect({
      brightness: -0.01,
      contrast: 0.06,
    });
    const saturation = new HueSaturationEffect({
      hue: 0.006,
      saturation: 0.1,
    });
    const vignette = new VignetteEffect({
      eskil: false,
      offset: 0.38,
      darkness: 0.34,
    });
    const toneMapping = new ToneMappingEffect({
      mode: ToneMappingMode.AGX,
    });
    const hdrPass = new EffectPass(camera, bloom, colorGrade, saturation, vignette, toneMapping);

    const smaaEffect = new SMAAEffect({
      preset: SMAAPreset.HIGH,
      edgeDetectionMode: EdgeDetectionMode.COLOR,
    });
    const smaaPass = new EffectPass(camera, smaaEffect);

    const fxaaEffect = new FXAAEffect();
    const fxaaPass = new EffectPass(camera, fxaaEffect);

    composer.addPass(renderPass);
    composer.addPass(hdrPass);
    composer.addPass(smaaPass);
    composer.addPass(fxaaPass);
    // Explicitly manage renderToScreen so live AA mode toggling NEVER leaves a dangling target!
    composer.autoRenderToScreen = false;

    const syncMsaaSamples = (samples: MsaaSamplesMode) => {
      requestedMsaa = samples;
      const targetSamples = computeTargetSamples(samples);
      if (composer.multisampling !== targetSamples) {
        composer.multisampling = targetSamples;
      }
    };

    const syncAntiAliasing = (mode: AntiAliasingMode) => {
      currentAaMode = mode;
      smaaPass.enabled = mode === 'smaa';
      fxaaPass.enabled = mode === 'fxaa';
      hdrPass.renderToScreen = mode === 'off';
      smaaPass.renderToScreen = mode === 'smaa';
      fxaaPass.renderToScreen = mode === 'fxaa';
    };
    syncMsaaSamples(initialMsaaSamples);
    syncAntiAliasing(initialAaMode);

    let enabled = initialEnabled;
    const syncToneMappingMode = (composerActive: boolean) => {
      renderer.toneMapping = composerActive ? THREE.NoToneMapping : THREE.AgXToneMapping;
    };
    syncToneMappingMode(enabled);

    return {
      usingComposer: true,
      render: (dt) => {
        if (!enabled) {
          if (renderer.toneMapping !== THREE.AgXToneMapping) {
            renderer.toneMapping = THREE.AgXToneMapping;
          }
          renderer.render(scene, camera);
          return;
        }
        if (renderer.toneMapping !== THREE.NoToneMapping) {
          renderer.toneMapping = THREE.NoToneMapping;
        }
        try {
          composer.render(dt);
        } catch {
          enabled = false;
          syncToneMappingMode(false);
          renderer.render(scene, camera);
        }
      },
      setSize: (w, h) => {
        renderer.setSize(w, h, false);
        composer.setSize(w, h, false);
      },
      setGamma: (g) => {
        gammaFactor = g;
        applyExposure();
      },
      setEnabled: (flag) => {
        enabled = flag;
        syncToneMappingMode(enabled);
      },
      setAntiAliasing: (mode) => {
        syncAntiAliasing(mode);
      },
      getAntiAliasing: () => currentAaMode,
      setMsaaSamples: (samples) => {
        syncMsaaSamples(samples);
      },
      getRequestedMsaaSamples: () => requestedMsaa,
      getMultisampling: () => (enabled ? composer.multisampling : 0),
      getPipelineLabel: () => {
        if (!enabled) return 'Direct WebGL (Native AA)';
        const msaa = composer.multisampling;
        const aaTag =
          currentAaMode === 'smaa'
            ? 'SMAA HIGH'
            : currentAaMode === 'fxaa'
              ? 'FXAA'
              : 'AA Off';
        return msaa > 0
          ? `pmndrs/postprocessing (MSAA ${msaa}× + ${aaTag})`
          : `pmndrs/postprocessing (${aaTag})`;
      },
      setBloomIntensity: (val) => {
        bloom.intensity = Math.max(0, val);
      },
      isEnabled: () => enabled,
      dispose: () => {
        syncToneMappingMode(false);
        composer.dispose();
      },
    };
  } catch {
    renderer.toneMapping = THREE.AgXToneMapping;
    return {
      usingComposer: false,
      render: () => renderer.render(scene, camera),
      setSize: (w, h) => renderer.setSize(w, h, false),
      setGamma: (g) => {
        gammaFactor = g;
        applyExposure();
      },
      setEnabled: () => {},
      setAntiAliasing: (mode) => {
        currentAaMode = mode;
      },
      getAntiAliasing: () => currentAaMode,
      setMsaaSamples: (samples) => {
        requestedMsaa = samples;
      },
      getRequestedMsaaSamples: () => requestedMsaa,
      getMultisampling: () => 0,
      getPipelineLabel: () => 'Direct WebGL (Native AA)',
      isEnabled: () => false,
      dispose: () => {},
    };
  }
}
