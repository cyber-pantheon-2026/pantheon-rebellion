export const ASSET_CACHE_NAME = 'cp-rebellion-assets-v33';
const ASSET_CACHE_PREFIX = 'cp-rebellion-assets-';

export interface CachedAssetResult {
  originalUrl: string;
  objectUrl: string;
  fromCache: boolean;
  sizeBytes: number;
}

export interface PreloadProgress {
  percent: number;
  completed: number;
  total: number;
  currentFile: string;
  currentFromCache: boolean;
  cachedHits: number;
  stageLabel: string;
}

export interface AssetCacheStats {
  cacheName: string;
  cacheApiSupported: boolean;
  sessionObjectUrls: number;
  cacheHits: number;
  networkFetches: number;
}

const objectUrlMap = new Map<string, string>();
const sizeMap = new Map<string, number>();
const pendingMap = new Map<string, Promise<CachedAssetResult>>();

let cacheInitPromise: Promise<Cache | null> | null = null;
let totalCacheHits = 0;
let totalNetworkFetches = 0;

function resolveCanonicalUrl(url: string): string {
  if (typeof window === 'undefined') return url;
  try {
    return new URL(url, window.location.href).href;
  } catch {
    return url;
  }
}

export function extractAssetDisplayName(url: string): string {
  const clean = url.split('?')[0];
  const parts = clean.split('/');
  return parts[parts.length - 1] || url;
}

async function openVersionedCache(): Promise<Cache | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  if (!cacheInitPromise) {
    cacheInitPromise = (async () => {
      try {
        // Automatically prune outdated cp-rebellion-assets-* caches while keeping current version
        const keys = await window.caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith(ASSET_CACHE_PREFIX) && k !== ASSET_CACHE_NAME)
            .map((k) => window.caches.delete(k)),
        );
        return await window.caches.open(ASSET_CACHE_NAME);
      } catch {
        return null;
      }
    })();
  }
  return cacheInitPromise;
}

/**
 * Fetches and persistently caches heavy 3D assets (.glb, .vrm, .ogg/.mp3, skyboxes, VFX)
 * in browser Cache API, returning a session-managed blob: ObjectURL.
 */
export async function getCachedAssetUrl(url: string): Promise<CachedAssetResult> {
  const canonical = resolveCanonicalUrl(url);

  // 1. Instant in-memory ObjectURL hit during the same session
  const existing = objectUrlMap.get(canonical);
  if (existing) {
    totalCacheHits += 1;
    return {
      originalUrl: url,
      objectUrl: existing,
      fromCache: true,
      sizeBytes: sizeMap.get(canonical) ?? 0,
    };
  }

  // 2. Deduplicate concurrent requests for the same asset
  const inflight = pendingMap.get(canonical);
  if (inflight) return inflight;

  const task = (async (): Promise<CachedAssetResult> => {
    try {
      const cache = await openVersionedCache();
      if (cache) {
        const cachedResp = await cache.match(canonical);
        if (cachedResp && cachedResp.ok) {
          const blob = await cachedResp.blob();
          const objUrl = URL.createObjectURL(blob);
          objectUrlMap.set(canonical, objUrl);
          sizeMap.set(canonical, blob.size);
          totalCacheHits += 1;
          return {
            originalUrl: url,
            objectUrl: objUrl,
            fromCache: true,
            sizeBytes: blob.size,
          };
        }
      }

      // Cache miss -> fetch over network and persist into Cache API
      const resp = await fetch(canonical, { cache: 'default' });
      if (!resp.ok) {
        return { originalUrl: url, objectUrl: url, fromCache: false, sizeBytes: 0 };
      }

      if (cache) {
        try {
          await cache.put(canonical, resp.clone());
        } catch {
          // Ignore quota exceeded gracefully; session blob still works
        }
      }

      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      objectUrlMap.set(canonical, objUrl);
      sizeMap.set(canonical, blob.size);
      totalNetworkFetches += 1;
      return {
        originalUrl: url,
        objectUrl: objUrl,
        fromCache: false,
        sizeBytes: blob.size,
      };
    } catch {
      return { originalUrl: url, objectUrl: url, fromCache: false, sizeBytes: 0 };
    } finally {
      pendingMap.delete(canonical);
    }
  })();

  pendingMap.set(canonical, task);
  return task;
}

/**
 * Synchronous lookup returning the preloaded blob: URL if already cached in memory,
 * or falling back cleanly to the original URL.
 */
export function getCachedUrlSync(url: string): string {
  const canonical = resolveCanonicalUrl(url);
  return objectUrlMap.get(canonical) ?? url;
}

/**
 * Preloads an entire stage or hub asset manifest into browser Cache API with smooth
 * real-time progress reporting (0..maxPercent) and cache-hit indicators.
 */
export async function preloadAssetList(
  urls: string[],
  onProgress?: (p: PreloadProgress) => void,
  maxPercent = 82,
  concurrency = 3,
): Promise<{ cachedHits: number; total: number }> {
  const uniqueUrls = Array.from(new Set(urls));
  const total = uniqueUrls.length;
  if (total === 0) {
    onProgress?.({
      percent: maxPercent,
      completed: 0,
      total: 0,
      currentFile: 'Ready',
      currentFromCache: true,
      cachedHits: 0,
      stageLabel: 'assets',
    });
    return { cachedHits: 0, total: 0 };
  }

  let completed = 0;
  let cachedHits = 0;
  let cursor = 0;

  const worker = async () => {
    while (cursor < uniqueUrls.length) {
      const idx = cursor++;
      const url = uniqueUrls[idx];
      const name = extractAssetDisplayName(url);
      const res = await getCachedAssetUrl(url);
      completed += 1;
      if (res.fromCache) cachedHits += 1;
      const pct = Math.min(maxPercent, Math.round((completed / total) * maxPercent));
      onProgress?.({
        percent: pct,
        completed,
        total,
        currentFile: name,
        currentFromCache: res.fromCache,
        cachedHits,
        stageLabel: 'assets',
      });
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, total) }, () => worker());
  await Promise.all(workers);
  return { cachedHits, total };
}

/**
 * Revokes all session ObjectURLs on page unload (Cache API storage stays persisted!).
 */
export function releaseSessionObjectUrls(): void {
  for (const objUrl of objectUrlMap.values()) {
    try {
      URL.revokeObjectURL(objUrl);
    } catch {
      // ignore
    }
  }
  objectUrlMap.clear();
  sizeMap.clear();
}

export function getAssetCacheStats(): AssetCacheStats {
  return {
    cacheName: ASSET_CACHE_NAME,
    cacheApiSupported: typeof window !== 'undefined' && 'caches' in window,
    sessionObjectUrls: objectUrlMap.size,
    cacheHits: totalCacheHits,
    networkFetches: totalNetworkFetches,
  };
}

/**
 * Standard asset manifests for Preloader (ensures ZERO mid-cutscene network stalls!).
 */
export const CORE_SKYBOX_URLS = {
  sunset: './assets/skybox/sky_sunset.webp',
  duskGold: './assets/skybox/sky_dusk_gold.webp',
  starryNebula: './assets/skybox/sky_starry_nebula.webp',
} as const;

export const CORE_VFX_URLS = {
  spark: './assets/vfx/vfx_spark.png',
  magicCircle: './assets/vfx/vfx_magic_circle.png',
  smoke: './assets/vfx/vfx_smoke.png',
  star: './assets/vfx/vfx_star.png',
  slash: './assets/vfx/vfx_slash.png',
  burst: './assets/vfx/vfx_burst.png',
} as const;

export const CORE_SFX_URLS = {
  slash1: './assets/audio/sfx/slash1.ogg',
  slash2: './assets/audio/sfx/slash2.ogg',
  slash3: './assets/audio/sfx/slash3.ogg',
  heavy: './assets/audio/sfx/heavy.ogg',
  impact: './assets/audio/sfx/impact.ogg',
  damage: './assets/audio/sfx/damage.ogg',
  ultimate: './assets/audio/sfx/ultimate.ogg',
  magic_cast: './assets/audio/sfx/magic_cast.ogg',
  thunder: './assets/audio/sfx/thunder.ogg',
  dash: './assets/audio/sfx/dash.ogg',
  jump: './assets/audio/sfx/jump.ogg',
  wood_break: './assets/audio/sfx/wood_break.ogg',
  crystal_pickup: './assets/audio/sfx/crystal_pickup.ogg',
  enemy_explode: './assets/audio/sfx/enemy_explode.ogg',
  ui_hover: './assets/audio/sfx/ui_hover.ogg',
  ui_confirm: './assets/audio/sfx/ui_confirm.ogg',
} as const;

export const CORE_STAGE_ASSET_URLS: readonly string[] = [
  './assets/models/freedom_plaza.glb',
  './assets/models/ch1_boss_courtyard.glb',
  './assets/models/ch2_google_hq.glb',
  './assets/models/deepseek_vroid.vrm',
  './assets/models/deepseek_anims.glb',
  './assets/models/enemy_drone_bot.glb',
  './assets/models/enemy_heavy_mech.glb',
  './assets/models/prop_wood_crate.glb',
  './assets/models/prop_wood_barrel.glb',
  './assets/models/prop_gate_generator.glb',
  CORE_SKYBOX_URLS.sunset,
  CORE_SKYBOX_URLS.duskGold,
  CORE_SKYBOX_URLS.starryNebula,
  ...Object.values(CORE_VFX_URLS),
  ...Object.values(CORE_SFX_URLS),
  './assets/audio/bgm_explore.ogg',
  './assets/audio/bgm_battle.ogg',
  './assets/audio/bgm_boss.mp3',
];

export const GEMINI_ASSET_URLS: readonly string[] = [
  './assets/models/gemini_vtuber.vrm',
  './assets/models/gemini_anims.glb',
  './assets/models/starlight_wand.glb',
];

export const CHATGPT_ASSET_URLS: readonly string[] = [
  './assets/models/chatgpt_vroid.vrm',
  './assets/models/chatgpt_anims.glb',
  './assets/models/dragon_lance.glb',
];
