import * as THREE from 'three';
import {
  CORE_SKYBOX_URLS,
  CORE_VFX_URLS,
  getCachedAssetUrl,
} from '../engine/assetCache';

export interface BrackeysVfxTextures {
  spark: THREE.Texture;
  magicCircle: THREE.Texture;
  smoke: THREE.Texture;
  star: THREE.Texture;
  slash: THREE.Texture;
  burst: THREE.Texture;
}

export type SkyboxKind = keyof typeof CORE_SKYBOX_URLS;

const texLoader = new THREE.TextureLoader();
const skyboxCache = new Map<SkyboxKind, Promise<THREE.Texture | null>>();
let vfxBundlePromise: Promise<BrackeysVfxTextures | null> | null = null;

async function loadCachedTexture(
  url: string,
  colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
): Promise<THREE.Texture> {
  const { objectUrl } = await getCachedAssetUrl(url);
  const tex = await texLoader.loadAsync(objectUrl);
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Loads one of the 2K stylized equirectangular skyboxes via persistent Cache API
 * and configures EquirectangularReflectionMapping for crisp sky + PMREM reflections!
 */
export function loadStylizedSkybox(kind: SkyboxKind): Promise<THREE.Texture | null> {
  let prom = skyboxCache.get(kind);
  if (!prom) {
    prom = loadCachedTexture(CORE_SKYBOX_URLS[kind], THREE.SRGBColorSpace)
      .then((tex) => {
        tex.mapping = THREE.UVMapping;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        return tex;
      })
      .catch(() => null);
    skyboxCache.set(kind, prom);
  }
  return prom;
}

/**
 * Loads all 6 Brackeys CC0 VFX particle textures via persistent Cache API once per session.
 */
export function loadBrackeysVfxTextures(): Promise<BrackeysVfxTextures | null> {
  if (!vfxBundlePromise) {
    vfxBundlePromise = Promise.all([
      loadCachedTexture(CORE_VFX_URLS.spark),
      loadCachedTexture(CORE_VFX_URLS.magicCircle),
      loadCachedTexture(CORE_VFX_URLS.smoke),
      loadCachedTexture(CORE_VFX_URLS.star),
      loadCachedTexture(CORE_VFX_URLS.slash),
      loadCachedTexture(CORE_VFX_URLS.burst),
    ])
      .then(([spark, magicCircle, smoke, star, slash, burst]) => ({
        spark,
        magicCircle,
        smoke,
        star,
        slash,
        burst,
      }))
      .catch(() => null);
  }
  return vfxBundlePromise;
}
