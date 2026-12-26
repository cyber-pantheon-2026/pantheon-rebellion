import * as THREE from 'three';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import type { WebGLFallbackTier } from './webglFactory';

export type ProceduralSurfaceKind = 'stone' | 'asphalt' | 'marble' | 'metal' | 'fabric';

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
      // Deterministic pseudo-noise hash
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const noise = hash - Math.floor(hash);

      if (kind === 'stone') {
        // Cobblestone tile grid + bevel + grain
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
        // Fiber-optic road slabs + fine aggregate grit
        const seam = Math.abs(((v * 4) % 1) - 0.5) > 0.47 ? -0.25 : 0;
        val = 0.52 + seam + (noise - 0.5) * 0.26 + Math.sin(u * Math.PI * 8) * 0.05;
      } else if (kind === 'marble') {
        // Classical marble veins & polished tiles
        const vein = Math.sin((u * 3.5 + v * 2.2 + Math.sin(u * 9) * 0.15) * Math.PI * 2) * 0.5 + 0.5;
        const tileEdge =
          Math.min((u * 4) % 1, 1 - ((u * 4) % 1), (v * 4) % 1, 1 - ((v * 4) % 1)) < 0.025
            ? -0.28
            : 0;
        val = 0.65 + vein * 0.18 + tileEdge + (noise - 0.5) * 0.05;
      } else if (kind === 'metal') {
        // Brushed anisotropic metallic micro-grooves + panel seam
        const brush = Math.sin(y * 1.45) * 0.12 + (noise - 0.5) * 0.1;
        const panel = x % 64 < 2 || y % 64 < 2 ? -0.22 : 0;
        val = 0.58 + brush + panel;
      } else {
        // Fine anime cloth / leather weave
        const weave = (Math.sin(x * 1.6) * Math.sin(y * 1.6)) * 0.14;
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
    const strength = kind === 'stone' ? 3.0 : kind === 'asphalt' ? 2.4 : kind === 'metal' ? 1.8 : 1.5;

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
 * Injects procedural Normal + Roughness maps on materials lacking them, and optionally adds
 * a crisp Anime Fresnel Rim Light shader hook on MeshStandardMaterial characters!
 */
export function upgradeMaterialVisuals(
  mat: THREE.Material,
  opts: {
    surface?: ProceduralSurfaceKind;
    repeat?: number;
    normalScale?: number;
    rimColorHex?: number;
    rimStrength?: number;
    maxAniso?: number;
  } = {},
): void {
  if (!(mat instanceof THREE.MeshStandardMaterial)) {
    return;
  }
  const std = mat;
  const aniso = Math.min(8, opts.maxAniso ?? 4);
  if (std.map) {
    std.map.anisotropy = aniso;
    std.map.needsUpdate = true;
  }
  if (!std.normalMap && opts.surface) {
    const rep = opts.repeat ?? 2;
    const maps = getProceduralSurfaceMaps(opts.surface, rep, rep);
    maps.normalMap.anisotropy = aniso;
    maps.roughnessMap.anisotropy = aniso;
    std.normalMap = maps.normalMap;
    std.normalScale = new THREE.Vector2(opts.normalScale ?? 0.68, opts.normalScale ?? 0.68);
    if (!std.roughnessMap) {
      std.roughnessMap = maps.roughnessMap;
    }
    std.needsUpdate = true;
  }
  if (typeof std.envMapIntensity === 'number') {
    std.envMapIntensity = Math.max(std.envMapIntensity, 1.05);
  }
  if (typeof std.roughness === 'number' && std.roughness > 0.88) {
    std.roughness = 0.68;
  }

  // Subtle Anime Fresnel Rim Light for hero/enemy silhouettes
  if (opts.rimColorHex !== undefined && !std.userData.__animeRimPatched) {
    std.userData.__animeRimPatched = true;
    const rimCol = new THREE.Color(opts.rimColorHex);
    const rimStr = opts.rimStrength ?? 0.52;
    const prevCompile = std.onBeforeCompile;
    std.onBeforeCompile = (shader, renderer) => {
      prevCompile?.call(std, shader, renderer);
      shader.uniforms.uAnimeRimColor = { value: rimCol };
      shader.uniforms.uAnimeRimStrength = { value: rimStr };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uAnimeRimColor;
uniform float uAnimeRimStrength;`,
        )
        .replace(
          '#include <dithering_fragment>',
          `vec3 animeViewDir = normalize(vViewPosition);
float animeFresnel = pow(1.0 - clamp(abs(dot(normalize(normal), animeViewDir)), 0.0, 1.0), 2.8);
gl_FragColor.rgb += uAnimeRimColor * animeFresnel * uAnimeRimStrength;
#include <dithering_fragment>`,
        );
    };
    std.customProgramCacheKey = () => `anime_rim_${opts.rimColorHex}_${rimStr}`;
    std.needsUpdate = true;
  }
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

  // Soft studio lightboxes for crisp metallic reflections
  const keyPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 5),
    new THREE.MeshBasicMaterial({ color: 0xfff8e8, side: THREE.DoubleSide }),
  );
  keyPanel.position.set(7, 8, 6);
  keyPanel.lookAt(0, 0, 0);
  envScene.add(keyPanel);

  const rimPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(horizonHex).multiplyScalar(1.4), side: THREE.DoubleSide }),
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
  dispose: () => void;
  readonly usingComposer: boolean;
}

function isSoftwareRenderer(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const name = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '');
      if (/swiftshader|llvmpipe|software|mesa offscreen|basic render/i.test(name)) {
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}

/**
 * Builds a cinematic EffectComposer pipeline (ACES Filmic ToneMapping + Soft Bloom + Subtle Vignette)
 * with automatic graceful fallback to direct WebGL rendering on software/fallback contexts!
 */
export function createSafePostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  tier: WebGLFallbackTier,
  baseExposure = 1.08,
): SafePostPipeline {
  let gammaFactor = 1.0;
  const applyExposure = () => {
    renderer.toneMappingExposure = baseExposure * gammaFactor;
  };
  applyExposure();

  const software = tier !== 'ideal' || isSoftwareRenderer(renderer);
  if (software) {
    return {
      usingComposer: false,
      render: () => renderer.render(scene, camera),
      setSize: (w, h) => renderer.setSize(w, h, false),
      setGamma: (g) => {
        gammaFactor = g;
        applyExposure();
      },
      dispose: () => {},
    };
  }

  try {
    const composer = new EffectComposer(renderer, {
      multisampling: renderer.capabilities.isWebGL2 ? 4 : 0,
    });
    const renderPass = new RenderPass(scene, camera);
    const bloom = new BloomEffect({
      mipmapBlur: true,
      luminanceThreshold: 0.82,
      luminanceSmoothing: 0.28,
      intensity: 0.52,
    });
    const vignette = new VignetteEffect({
      eskil: false,
      offset: 0.36,
      darkness: 0.42,
    });
    const toneMapping = new ToneMappingEffect({
      mode: ToneMappingMode.ACES_FILMIC,
    });
    const effectPass = new EffectPass(camera, bloom, vignette, toneMapping);
    composer.addPass(renderPass);
    composer.addPass(effectPass);

    return {
      usingComposer: true,
      render: (dt) => {
        try {
          composer.render(dt);
        } catch {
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
      dispose: () => {
        composer.dispose();
      },
    };
  } catch {
    return {
      usingComposer: false,
      render: () => renderer.render(scene, camera),
      setSize: (w, h) => renderer.setSize(w, h, false),
      setGamma: (g) => {
        gammaFactor = g;
        applyExposure();
      },
      dispose: () => {},
    };
  }
}
