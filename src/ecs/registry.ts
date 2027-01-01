import rawAssetManifest from '../data/asset.json';
import type { AssetEntry, AssetManifest, PrefabEntry, SceneEntityDef } from './types';

/**
 * Canonical key-value Asset & Prefab Registry backed directly by 3D Artist's
 * standardized `src/data/asset.json` (17/17 .glb/.vrm entries + 9 ECS prefabs).
 */
export const ASSET_MANIFEST: AssetManifest = rawAssetManifest as unknown as AssetManifest;

export function getAssetById(id: string): AssetEntry | undefined {
  return ASSET_MANIFEST.assets[id];
}

export function getPrefabById(id: string): PrefabEntry | undefined {
  return ASSET_MANIFEST.prefabs[id];
}

export function getPrefabDefaultScale(prefabId: string): [number, number, number] {
  const pref = getPrefabById(prefabId);
  const s = pref?.components?.Transform?.scale;
  if (Array.isArray(s) && s.length === 3) {
    return [Number(s[0]) || 1, Number(s[1]) || 1, Number(s[2]) || 1];
  }
  return [1, 1, 1];
}

export interface PrefabOverrideStatus {
  isPrefabInstance: boolean;
  hasOverrides: boolean;
  scaleOverridden: boolean;
  overriddenComponents: string[];
}

/**
 * Unity 6 Prefab Override Evaluation:
 * - Root `position` and `rotationDeg` are NEVER considered Prefab overrides!
 * - Only non-root `scale` divergence or modified `components` produce sparse overrides.
 */
export function evaluatePrefabOverrides(entity: SceneEntityDef | null): PrefabOverrideStatus {
  if (!entity || !entity.prefabId) {
    return {
      isPrefabInstance: false,
      hasOverrides: false,
      scaleOverridden: false,
      overriddenComponents: [],
    };
  }
  const pref = getPrefabById(entity.prefabId);
  if (!pref) {
    return {
      isPrefabInstance: false,
      hasOverrides: false,
      scaleOverridden: false,
      overriddenComponents: [],
    };
  }

  const defScale = getPrefabDefaultScale(entity.prefabId);
  const scaleOverridden =
    Math.abs(entity.transform.scale[0] - defScale[0]) > 0.002 ||
    Math.abs(entity.transform.scale[1] - defScale[1]) > 0.002 ||
    Math.abs(entity.transform.scale[2] - defScale[2]) > 0.002;

  const overriddenComponents: string[] = [];
  const allKeys = new Set([
    ...Object.keys(pref.components ?? {}),
    ...Object.keys(entity.components ?? {}),
  ]);
  for (const key of allKeys) {
    if (key === 'Transform') continue;
    const baseVal = JSON.stringify(pref.components?.[key] ?? null);
    const curVal = JSON.stringify(entity.components?.[key] ?? null);
    if (baseVal !== curVal) {
      overriddenComponents.push(key);
    }
  }

  return {
    isPrefabInstance: true,
    hasOverrides: scaleOverridden || overriddenComponents.length > 0,
    scaleOverridden,
    overriddenComponents,
  };
}

/**
 * Unity 6 "Apply to Prefab": writes explicit scale + non-root component values back into the
 * Prefab prototype (NEVER touches root position/rotation!).
 */
export function applyEntityOverridesToPrefab(entity: SceneEntityDef): boolean {
  if (!entity.prefabId) return false;
  const pref = getPrefabById(entity.prefabId);
  if (!pref) return false;
  const nextScale: [number, number, number] = [...entity.transform.scale];
  pref.components = {
    ...pref.components,
    Transform: {
      ...(pref.components.Transform ?? {}),
      scale: nextScale,
    },
  };
  for (const [k, v] of Object.entries(entity.components)) {
    if (k === 'Transform') continue;
    if (v && typeof v === 'object') {
      pref.components[k] = { ...(v as Record<string, unknown>) };
    }
  }
  return true;
}

/**
 * Unity 6 "Revert": restores scale & non-root components from Prefab defaults while
 * strictly preserving the instance's unique root position and rotationDeg!
 */
export function revertEntityToPrefab(entity: SceneEntityDef): SceneEntityDef {
  if (!entity.prefabId) return entity;
  const pref = getPrefabById(entity.prefabId);
  if (!pref) return entity;
  const defScale = getPrefabDefaultScale(entity.prefabId);
  const restoredComponents: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(pref.components)) {
    restoredComponents[k] =
      v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
  }
  return {
    ...entity,
    transform: {
      position: [...entity.transform.position] as [number, number, number],
      rotationDeg: [...entity.transform.rotationDeg] as [number, number, number],
      scale: defScale,
    },
    components: restoredComponents,
    prefabOverrides: undefined,
  };
}

export function getAllAssets(): AssetEntry[] {
  return Object.values(ASSET_MANIFEST.assets);
}

export function getAllPrefabIds(): string[] {
  return Object.keys(ASSET_MANIFEST.prefabs);
}

export interface HeroAnimStrategyEntry {
  heroId: 'gemini' | 'deepseek' | 'chatgpt';
  label: string;
  prefabId: string;
  modelAssetId: string;
  animAssetId: string;
  weaponAssetId: string | null;
  weaponBone: string | null;
  disableAutoHumanBones: boolean;
  stateTransitions: Array<{
    state: string;
    clip: string;
    loop: boolean;
    blendSec: number;
    rule: string;
  }>;
}

/**
 * Authoritative Animation Strategy Map displayed inside the 3D Scene Editor's
 * Character Detail Viewer (matches heroModels.ts & RebellionStageEngine.ts 1:1).
 */
export const HERO_ANIMATION_STRATEGIES: HeroAnimStrategyEntry[] = [
  {
    heroId: 'gemini',
    label: 'Gemini · Starlight Catgirl (VRM 1.0)',
    prefabId: 'prefab.hero_gemini',
    modelAssetId: 'hero.gemini_vroid',
    animAssetId: 'anim.gemini_mixamo',
    weaponAssetId: 'weapon.starlight_wand',
    weaponBone: 'J_Bip_R_Hand',
    disableAutoHumanBones: true,
    stateTransitions: [
      { state: 'Idle', clip: 'Idle', loop: true, blendSec: 0.16, rule: 'speed < 0.25 && grounded' },
      { state: 'Run', clip: 'Run', loop: true, blendSec: 0.12, rule: 'speed >= 0.25 && grounded' },
      { state: 'Jump', clip: 'Jump', loop: false, blendSec: 0.08, rule: '!grounded (Space)' },
      { state: 'Dash', clip: 'Dash', loop: false, blendSec: 0.06, rule: 'dodgeTimer > 0 (Shift/K)' },
      { state: 'Combo 1', clip: 'Attack_Combo_1', loop: false, blendSec: 0.06, rule: 'LMB / J step 1' },
      { state: 'Combo 2', clip: 'Attack_Combo_2', loop: false, blendSec: 0.06, rule: 'LMB / J step 2 (cancel window)' },
      { state: 'Combo 3', clip: 'Attack_Combo_3', loop: false, blendSec: 0.07, rule: 'LMB / J finisher / RMB Heavy' },
      { state: 'Ultimate', clip: 'Ultimate', loop: false, blendSec: 0.08, rule: 'ultimateCharge == 100 (L)' },
      { state: 'Hit', clip: 'Hit', loop: false, blendSec: 0.05, rule: 'damage taken (interruptible by Dash)' },
    ],
  },
  {
    heroId: 'deepseek',
    label: 'DeepSeek · Abyssal Blade Maid (VRM 1.0)',
    prefabId: 'prefab.hero_deepseek',
    modelAssetId: 'hero.deepseek_vroid',
    animAssetId: 'anim.deepseek_mixamo',
    weaponAssetId: null,
    weaponBone: 'J_Bip_R_Hand',
    disableAutoHumanBones: true,
    stateTransitions: [
      { state: 'Idle', clip: 'Idle', loop: true, blendSec: 0.16, rule: 'speed < 0.25 && grounded' },
      { state: 'Run', clip: 'Run', loop: true, blendSec: 0.12, rule: 'speed >= 0.25 && grounded' },
      { state: 'Jump', clip: 'Jump', loop: false, blendSec: 0.08, rule: '!grounded (Space)' },
      { state: 'Dash', clip: 'Dash', loop: false, blendSec: 0.06, rule: 'dodgeTimer > 0 (Shift/K)' },
      { state: 'Combo 1', clip: 'Attack_Combo_1', loop: false, blendSec: 0.06, rule: 'LMB / J step 1' },
      { state: 'Combo 2', clip: 'Attack_Combo_2', loop: false, blendSec: 0.06, rule: 'LMB / J step 2' },
      { state: 'Combo 3', clip: 'Attack_Combo_3', loop: false, blendSec: 0.07, rule: 'LMB / J finisher' },
      { state: 'Ultimate', clip: 'Ultimate', loop: false, blendSec: 0.08, rule: 'ultimateCharge == 100 (L)' },
      { state: 'Hit', clip: 'Hit', loop: false, blendSec: 0.05, rule: 'damage taken' },
    ],
  },
  {
    heroId: 'chatgpt',
    label: 'ChatGPT · White Dragon Paladin (VRM 1.0)',
    prefabId: 'prefab.hero_chatgpt',
    modelAssetId: 'hero.chatgpt_vroid',
    animAssetId: 'anim.chatgpt_mixamo',
    weaponAssetId: 'weapon.dragon_lance',
    weaponBone: 'J_Bip_R_Hand',
    disableAutoHumanBones: true,
    stateTransitions: [
      { state: 'Idle', clip: 'Idle', loop: true, blendSec: 0.16, rule: 'speed < 0.25 && grounded' },
      { state: 'Run', clip: 'Run', loop: true, blendSec: 0.12, rule: 'speed >= 0.25 && grounded' },
      { state: 'Jump', clip: 'Jump', loop: false, blendSec: 0.08, rule: '!grounded (Space)' },
      { state: 'Dash', clip: 'Dash', loop: false, blendSec: 0.06, rule: 'dodgeTimer > 0 (Shift/K)' },
      { state: 'Combo 1', clip: 'Attack_Combo_1', loop: false, blendSec: 0.06, rule: 'LMB / J step 1' },
      { state: 'Combo 2', clip: 'Attack_Combo_2', loop: false, blendSec: 0.06, rule: 'LMB / J step 2' },
      { state: 'Combo 3', clip: 'Attack_Combo_3', loop: false, blendSec: 0.07, rule: 'LMB / J finisher' },
      { state: 'Ultimate', clip: 'Ultimate', loop: false, blendSec: 0.08, rule: 'ultimateCharge == 100 (L)' },
      { state: 'Hit', clip: 'Hit', loop: false, blendSec: 0.05, rule: 'damage taken' },
    ],
  },
];
