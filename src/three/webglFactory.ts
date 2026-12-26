import * as THREE from 'three';

export type WebGLFallbackTier = 'ideal' | 'relaxed' | 'minimal' | 'bare';

export interface SafeWebGLRendererResult {
  renderer: THREE.WebGLRenderer;
  tier: WebGLFallbackTier;
}

/**
 * 4-tier Graceful Fallback Ladder with a fresh <canvas> per attempt so Linux Chrome
 * ANGLE-Vulkan / Mesa rejecting strict attributes never breaks WebGL initialization.
 */
export function createSafeWebGLRenderer(wantAA = true): SafeWebGLRendererResult {
  const attempts: Array<{
    tier: WebGLFallbackTier;
    create: () => THREE.WebGLRenderer;
  }> = [
    {
      tier: 'ideal',
      create: () =>
        new THREE.WebGLRenderer({
          canvas: document.createElement('canvas'),
          antialias: wantAA,
          alpha: false,
          powerPreference: 'high-performance',
          failIfMajorPerformanceCaveat: false,
        }),
    },
    {
      tier: 'relaxed',
      create: () =>
        new THREE.WebGLRenderer({
          canvas: document.createElement('canvas'),
          antialias: false,
          alpha: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        }),
    },
    {
      tier: 'minimal',
      create: () =>
        new THREE.WebGLRenderer({
          canvas: document.createElement('canvas'),
        }),
    },
    {
      tier: 'bare',
      create: () => new THREE.WebGLRenderer(),
    },
  ];

  let lastError: unknown = null;
  for (const attempt of attempts) {
    try {
      const renderer = attempt.create();
      return { renderer, tier: attempt.tier };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError ?? 'Failed to initialize WebGL context'));
}
