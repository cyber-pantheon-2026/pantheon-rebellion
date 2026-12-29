import rawAssetManifest from '../data/asset.json';
import type { AssetEntry, AssetManifest, PrefabEntry } from './types';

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
