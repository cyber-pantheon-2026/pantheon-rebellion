import type {
  GraphicsFineSettings,
  GraphicsPresetId,
  GraphicsQuality,
  GameSettings,
} from '../types/game';

export type ConcreteGraphicsPreset = Exclude<GraphicsPresetId, 'custom'>;

export const GRAPHICS_PRESET_TABLE: Record<ConcreteGraphicsPreset, GraphicsFineSettings> = {
  lowest: {
    renderResolution: 0.6,
    shadowQuality: 'off',
    msaaSamples: 0,
    antiAliasing: 'off',
    postProcessing: false,
    bloomQuality: 'off',
    volumetricQuality: 'off',
    vfxQuality: 'low',
    environmentDetail: 'low',
    autoPerfGuard: true,
  },
  low: {
    renderResolution: 0.8,
    shadowQuality: 'low',
    msaaSamples: 0,
    antiAliasing: 'fxaa',
    postProcessing: false,
    bloomQuality: 'off',
    volumetricQuality: 'low',
    vfxQuality: 'low',
    environmentDetail: 'low',
    autoPerfGuard: true,
  },
  medium: {
    renderResolution: 1.0,
    shadowQuality: 'medium',
    msaaSamples: 2,
    antiAliasing: 'smaa',
    postProcessing: true,
    bloomQuality: 'low',
    volumetricQuality: 'low',
    vfxQuality: 'medium',
    environmentDetail: 'medium',
    autoPerfGuard: true,
  },
  high: {
    renderResolution: 1.25,
    shadowQuality: 'medium',
    msaaSamples: 4,
    antiAliasing: 'smaa',
    postProcessing: true,
    bloomQuality: 'high',
    volumetricQuality: 'high',
    vfxQuality: 'high',
    environmentDetail: 'high',
    autoPerfGuard: true,
  },
  ultra: {
    renderResolution: 1.5,
    shadowQuality: 'high',
    msaaSamples: 4,
    antiAliasing: 'smaa',
    postProcessing: true,
    bloomQuality: 'high',
    volumetricQuality: 'high',
    vfxQuality: 'high',
    environmentDetail: 'high',
    autoPerfGuard: false,
  },
};

export function presetToLegacyQuality(preset: GraphicsPresetId): GraphicsQuality {
  if (preset === 'lowest' || preset === 'low') return 'low';
  if (preset === 'high' || preset === 'ultra') return 'high';
  return 'medium';
}

export function buildPresetPatch(preset: ConcreteGraphicsPreset): Partial<GameSettings> {
  return {
    graphicsPreset: preset,
    quality: presetToLegacyQuality(preset),
    ...GRAPHICS_PRESET_TABLE[preset],
  };
}

export function detectMatchingPreset(settings: GraphicsFineSettings): GraphicsPresetId {
  for (const key of ['lowest', 'low', 'medium', 'high', 'ultra'] as const) {
    const p = GRAPHICS_PRESET_TABLE[key];
    if (
      settings.renderResolution === p.renderResolution &&
      settings.shadowQuality === p.shadowQuality &&
      settings.msaaSamples === p.msaaSamples &&
      settings.antiAliasing === p.antiAliasing &&
      settings.postProcessing === p.postProcessing &&
      settings.bloomQuality === p.bloomQuality &&
      settings.volumetricQuality === p.volumetricQuality &&
      settings.vfxQuality === p.vfxQuality &&
      settings.environmentDetail === p.environmentDetail &&
      settings.autoPerfGuard === p.autoPerfGuard
    ) {
      return key;
    }
  }
  return 'custom';
}
