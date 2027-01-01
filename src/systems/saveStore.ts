import { GRAPHICS_PRESET_TABLE } from '../data/graphicsPresets';
import { MAIN_RESCUE_HEROES, STYLE_ORDER } from '../data/gameData';
import type {
  DifficultyId,
  GameSettings,
  GraphicsPresetId,
  GraphicsQuality,
  HeroId,
  Locale,
  MsaaSamplesMode,
  SaveSlotData,
  SaveStoreState,
  StageId,
  StyleRank,
} from '../types/game';

const STORAGE_KEY = 'pantheon_rebellion_web_v2_slots';
const DRIVE_FILENAME = 'pantheon-rebellion-slots-snapshot.json';
const DRIVE_CLIENT_ID = '510784628492-5n4f0m8v3q6k1b9d2h7p4r8t6w1y3z5a.apps.googleusercontent.com';

export function createDefaultSettings(): GameSettings {
  return {
    showTutorials: true,
    cameraSensitivity: 1.0,
    invertCameraX: false,
    invertCameraY: false,
    autoLockAssist: true,
    showDamageNumbers: true,
    uiScale: 1.0,
    showFpsCounter: false,
    graphicsPreset: 'medium',
    quality: 'medium',
    ...GRAPHICS_PRESET_TABLE.medium,
    gamma: 1.0,
    masterVolume: 1.0,
    bgmVolume: 0.65,
    sfxVolume: 0.82,
    voiceVolume: 0.85,
    audioMuted: false,
  };
}

function normalizeUnlockedHeroes(list?: HeroId[], clearedStages?: StageId[]): HeroId[] {
  const cleared = clearedStages ?? [];
  const base: HeroId[] = ['deepseek'];
  // Only unlock Gemini once Stage 1 (plaza) has been cleared, or preserve genuinely unlocked heroes after Stage 1!
  if (cleared.includes('plaza')) {
    for (const h of list ?? []) {
      if (!base.includes(h)) base.push(h);
    }
    if (!base.includes('gemini')) base.push('gemini');
  }
  return base;
}

export function createEmptySlot(slotId: 1 | 2 | 3, difficulty: DifficultyId = 'normal'): SaveSlotData {
  return {
    slotId,
    started: false,
    introSeen: false,
    difficulty,
    clearedStages: [],
    unlockedHeroes: ['deepseek'],
    tagPrimary: 'deepseek',
    tagSecondary: null,
    redOrbs: 0,
    bestStyleByStage: {},
    updatedAt: Date.now(),
  };
}

export function createDefaultStore(): SaveStoreState {
  return {
    version: 2,
    activeSlot: 1,
    locale: 'zh-TW',
    settings: createDefaultSettings(),
    slots: {
      1: createEmptySlot(1),
      2: createEmptySlot(2),
      3: createEmptySlot(3),
    },
  };
}

function normalizeDifficulty(d: unknown): DifficultyId {
  if (d === 'hard' || d === 'nightmare' || d === 'normal') return d;
  return 'normal';
}

function normalizePreset(p: unknown): GraphicsPresetId {
  if (p === 'lowest' || p === 'low' || p === 'medium' || p === 'high' || p === 'ultra' || p === 'custom') {
    return p;
  }
  return 'medium';
}

function normalizeQuality(q: unknown): GraphicsQuality {
  if (q === 'low' || q === 'medium' || q === 'high') return q;
  return 'medium';
}

function normalizeMsaa(m: unknown): MsaaSamplesMode {
  if (m === 0 || m === 2 || m === 4) return m;
  return 2;
}

export function loadSaveStore(): SaveStoreState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultStore();
    const parsed = JSON.parse(raw) as Partial<SaveStoreState>;
    const base = createDefaultStore();
    const locale: Locale =
      parsed.locale === 'en' || parsed.locale === 'ja' || parsed.locale === 'zh-TW'
        ? parsed.locale
        : 'zh-TW';
    const activeSlot: 1 | 2 | 3 =
      parsed.activeSlot === 2 || parsed.activeSlot === 3 ? parsed.activeSlot : 1;
    const settings: GameSettings = {
      ...createDefaultSettings(),
      ...(parsed.settings ?? {}),
      graphicsPreset: normalizePreset(parsed.settings?.graphicsPreset),
      quality: normalizeQuality(parsed.settings?.quality),
      msaaSamples: normalizeMsaa(parsed.settings?.msaaSamples),
    };
    const hydrateSlot = (slotId: 1 | 2 | 3): SaveSlotData => {
      const rawSlot = parsed.slots?.[slotId];
      const clearedStages = Array.isArray(rawSlot?.clearedStages) ? rawSlot.clearedStages : [];
      const unlockedHeroes = normalizeUnlockedHeroes(rawSlot?.unlockedHeroes, clearedStages);
      const tagPrimary: HeroId =
        rawSlot?.tagPrimary && unlockedHeroes.includes(rawSlot.tagPrimary)
          ? rawSlot.tagPrimary
          : 'deepseek';
      const tagSecondary: HeroId | null =
        rawSlot?.tagSecondary &&
        rawSlot.tagSecondary !== tagPrimary &&
        unlockedHeroes.includes(rawSlot.tagSecondary)
          ? rawSlot.tagSecondary
          : null;
      return {
        ...createEmptySlot(slotId),
        ...(rawSlot ?? {}),
        slotId,
        clearedStages,
        unlockedHeroes,
        tagPrimary,
        tagSecondary,
        difficulty: normalizeDifficulty(rawSlot?.difficulty),
      };
    };
    const slots: Record<1 | 2 | 3, SaveSlotData> = {
      1: hydrateSlot(1),
      2: hydrateSlot(2),
      3: hydrateSlot(3),
    };
    return { ...base, activeSlot, locale, settings, slots };
  } catch {
    return createDefaultStore();
  }
}

export function persistSaveStore(store: SaveStoreState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota failure
  }
}

export function countMainRescued(slot: SaveSlotData): number {
  return MAIN_RESCUE_HEROES.filter((id) => slot.unlockedHeroes.includes(id)).length;
}

export function isWhiteHouseUnlocked(slot: SaveSlotData): boolean {
  return countMainRescued(slot) >= MAIN_RESCUE_HEROES.length;
}

export function isStageUnlocked(slot: SaveSlotData, stageId: StageId): boolean {
  if (stageId === 'white_house') return isWhiteHouseUnlocked(slot);
  return true;
}

export function hasUnlockedMenu(slot: SaveSlotData): boolean {
  return slot.clearedStages.includes('plaza');
}

export function recordStageClear(
  slot: SaveSlotData,
  stageId: StageId,
  peakRank: StyleRank,
  orbs: number,
  rescueHero: HeroId | null,
): SaveSlotData {
  const clearedStages = slot.clearedStages.includes(stageId)
    ? [...slot.clearedStages]
    : [...slot.clearedStages, stageId];
  const unlockedHeroes =
    rescueHero && !slot.unlockedHeroes.includes(rescueHero)
      ? [...slot.unlockedHeroes, rescueHero]
      : [...slot.unlockedHeroes];
  let tagSecondary = slot.tagSecondary;
  if (!tagSecondary && rescueHero && rescueHero !== slot.tagPrimary) {
    tagSecondary = rescueHero;
  }
  const prevBest = slot.bestStyleByStage[stageId];
  const bestRank =
    !prevBest || STYLE_ORDER.indexOf(peakRank) > STYLE_ORDER.indexOf(prevBest)
      ? peakRank
      : prevBest;

  return {
    ...slot,
    started: true,
    introSeen: true,
    clearedStages,
    unlockedHeroes,
    tagSecondary,
    redOrbs: slot.redOrbs + orbs,
    bestStyleByStage: {
      ...slot.bestStyleByStage,
      [stageId]: bestRank,
    },
    updatedAt: Date.now(),
  };
}

// Independent Google Drive 3-Slot AppData Snapshot (GIS OAuth, ONLY triggered on explicit button click)
interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (cfg: {
    client_id: string;
    scope: string;
    callback: (res: GoogleTokenResponse) => void;
  }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
}

function requestDriveToken(): Promise<string> {
  return new Promise((resolve, reject) => {
    const g = (window as unknown as { google?: { accounts?: { oauth2?: GoogleAccountsOAuth2 } } }).google;
    if (!g?.accounts?.oauth2) {
      reject(new Error('Google Identity Services script unavailable'));
      return;
    }
    const client = g.accounts.oauth2.initTokenClient({
      client_id: DRIVE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: (res) => {
        if (res.access_token) resolve(res.access_token);
        else reject(new Error(res.error ?? 'OAuth cancelled'));
      },
    });
    client.requestAccessToken({ prompt: '' });
  });
}

async function findDriveSnapshotFileId(token: string): Promise<string | null> {
  const q = encodeURIComponent(`name='${DRIVE_FILENAME}' and 'appDataFolder' in parents and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,name)&q=${q}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) throw new Error(`Drive query failed (${res.status})`);
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

export async function uploadDriveSnapshot(store: SaveStoreState): Promise<void> {
  const token = await requestDriveToken();
  const existingId = await findDriveSnapshotFileId(token);
  const metadata = existingId
    ? { name: DRIVE_FILENAME }
    : { name: DRIVE_FILENAME, parents: ['appDataFolder'] };
  const boundary = 'rebellion_snapshot_boundary';
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(store)}\r\n--${boundary}--`;
  const url = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const res = await fetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) throw new Error(`Drive upload failed (${res.status})`);
}

export async function restoreDriveSnapshot(): Promise<SaveStoreState | null> {
  const token = await requestDriveToken();
  const fileId = await findDriveSnapshotFileId(token);
  if (!fileId) return null;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!res.ok) throw new Error(`Drive download failed (${res.status})`);
  const data = (await res.json()) as SaveStoreState;
  if (!data?.slots?.[1]) throw new Error('Invalid snapshot format');
  const merged: SaveStoreState = {
    ...createDefaultStore(),
    ...data,
    settings: { ...createDefaultSettings(), ...(data.settings ?? {}) },
  };
  persistSaveStore(merged);
  return merged;
}
