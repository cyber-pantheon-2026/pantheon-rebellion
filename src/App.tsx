import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DebugInspector } from './components/DebugInspector';
import { DmcHud } from './components/DmcHud';
import { DualHeroMenuOverlay } from './components/DualHeroMenuOverlay';
import { LoadingScreen, type LoadingScreenState } from './components/LoadingScreen';
import { LocalAreaMap } from './components/LocalAreaMap';
import { OptionsPanel } from './components/OptionsPanel';
import { SceneEditorView } from './components/SceneEditorView';
import { DIFFICULTIES, getStageDef, pickText, UI_TEXT } from './data/gameData';
import { getAssetCacheStats, type AssetCacheStats } from './engine/assetCache';
import { rebellionAudio } from './systems/audioSynth';
import {
  createEmptySlot,
  hasUnlockedMenu,
  loadSaveStore,
  persistSaveStore,
  recordStageClear,
  restoreDriveSnapshot,
  uploadDriveSnapshot,
} from './systems/saveStore';
import { DualHeroMenuStage } from './three/DualHeroMenuStage';
import {
  RebellionStageEngine,
  type StageEngineDebugApi,
} from './three/RebellionStageEngine';
import type {
  CombatHudSnapshot,
  DamagePopup,
  DebugOverlayState,
  DifficultyId,
  GameSettings,
  HeroId,
  Locale,
  MaterialDebugMode,
  SaveStoreState,
  ScreenMode,
  StageId,
  StyleRank,
} from './types/game';

type TitleSubView = 'root' | 'start';

declare global {
  interface Window {
    __REBELLION_DEBUG__?: {
      getMode: () => ScreenMode;
      getStore: () => SaveStoreState;
      getCacheStats: () => AssetCacheStats;
      getLoadedSfxCount: () => number;
      getBgmState: () => string;
      stage: () => StageEngineDebugApi | null;
      showcase: () => ReturnType<DualHeroMenuStage['getDebugInfo']> | null;
    };
  }
}

export const App: React.FC = () => {
  const [store, setStore] = useState<SaveStoreState>(() => loadSaveStore());
  const [mode, setMode] = useState<ScreenMode>('title');
  const [titleSubView, setTitleSubView] = useState<TitleSubView>('root');
  const [titleFocusIdx, setTitleFocusIdx] = useState<number>(0);
  const [slotFocusIdx, setSlotFocusIdx] = useState<number>(0); // 0..2 -> Slot 1..3
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyId>(
    () => loadSaveStore().slots[loadSaveStore().activeSlot].difficulty,
  );
  const [optionsOpen, setOptionsOpen] = useState<boolean>(false);
  const [isDesktopPc, setIsDesktopPc] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(min-width: 768px) and (pointer: fine)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px) and (pointer: fine)');
    const sync = () => {
      setIsDesktopPc(mq.matches);
      if (!mq.matches && modeRef.current === 'editor') {
        setMode('title');
      }
    };
    sync();
    mq.addEventListener?.('change', sync);
    window.addEventListener('resize', sync);
    return () => {
      mq.removeEventListener?.('change', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  const [activeStageId, setActiveStageId] = useState<StageId>('plaza');
  const [selectedStageId, setSelectedStageId] = useState<StageId>('google_hq');
  const [playIntroOnLaunch, setPlayIntroOnLaunch] = useState<boolean>(true);
  const [stageRunSeq, setStageRunSeq] = useState<number>(0);

  const [hud, setHud] = useState<CombatHudSnapshot | null>(null);
  const [popups, setPopups] = useState<DamagePopup[]>([]);
  const [driveStatus, setDriveStatus] = useState<string>('');
  const [mapOpen, setMapOpen] = useState<boolean>(false);
  const [debugState, setDebugState] = useState<DebugOverlayState>({
    open: false,
    showColliders: false,
    materialMode: 'lit',
  });
  const [loadingState, setLoadingState] = useState<LoadingScreenState>({
    visible: false,
    fadingOut: false,
    percent: 0,
    currentFile: '',
    currentFromCache: false,
    cachedHits: 0,
    totalFiles: 1,
    phaseText: 'PRELOADING 3D ASSETS',
    stageTitle: '',
  });

  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const stageEngineRef = useRef<RebellionStageEngine | null>(null);
  const showcaseHostRef = useRef<HTMLDivElement | null>(null);
  const showcaseStageRef = useRef<DualHeroMenuStage | null>(null);

  const storeRef = useRef(store);
  storeRef.current = store;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const locale: Locale = store.locale;
  const settings: GameSettings = store.settings;
  const activeSlotData = store.slots[store.activeSlot];

  const updateStore = useCallback((fn: (prev: SaveStoreState) => SaveStoreState) => {
    setStore((prev) => {
      const next = fn(prev);
      persistSaveStore(next);
      return next;
    });
  }, []);

  // Live sync audio & visual settings everywhere + lobby BGM crossfade on Title/Hub!
  useEffect(() => {
    const master = settings.audioMuted ? 0 : (settings.masterVolume ?? 1.0);
    rebellionAudio.setVolumes(settings.bgmVolume * master, settings.sfxVolume * master);
    stageEngineRef.current?.applySettings(settings);
    showcaseStageRef.current?.setGamma(settings.gamma);
    showcaseStageRef.current?.setMsaaSamples(settings.msaaSamples ?? 2);
    showcaseStageRef.current?.setAntiAliasing(settings.antiAliasing ?? 'smaa');
  }, [settings]);

  useEffect(() => {
    if (mode === 'editor') {
      rebellionAudio.muteImmediateBgm();
    } else if (mode === 'title' || mode === 'menu') {
      rebellionAudio.setBgmState('lobby');
    }
  }, [mode]);

  const handleSetLocale = useCallback(
    (loc: Locale) => {
      rebellionAudio.play('click');
      updateStore((prev) => ({ ...prev, locale: loc }));
    },
    [updateStore],
  );

  const handleChangeSettings = useCallback(
    (patch: Partial<GameSettings>) => {
      rebellionAudio.play('click');
      updateStore((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
    },
    [updateStore],
  );

  // Launch a linear 3-zone stage
  const launchStage = useCallback((stageId: StageId, withIntro: boolean) => {
    rebellionAudio.ensureAmbientBgm();
    rebellionAudio.play('slash1');
    setOptionsOpen(false);
    setActiveStageId(stageId);
    setPlayIntroOnLaunch(withIntro);
    setPopups([]);
    setStageRunSeq((n) => n + 1);
    setMode('stage');
  }, []);

  // Select slot from Title Layer 2 (Difficulty + Save Slots):
  const handlePlaySlot = useCallback(
    (slotId: 1 | 2 | 3) => {
      rebellionAudio.ensureAmbientBgm();
      rebellionAudio.play('slash2');
      const slot = storeRef.current.slots[slotId];
      const nextDiff = selectedDifficulty;
      updateStore((prev) => ({
        ...prev,
        activeSlot: slotId,
        slots: {
          ...prev.slots,
          [slotId]: {
            ...prev.slots[slotId],
            started: true,
            difficulty: nextDiff,
            updatedAt: Date.now(),
          },
        },
      }));
      if (hasUnlockedMenu(slot)) {
        setSelectedStageId(slot.clearedStages.includes('google_hq') ? 'openai_hq' : 'google_hq');
        setTitleSubView('root');
        setMode('menu');
      } else {
        setTitleSubView('root');
        launchStage('plaza', !slot.introSeen);
      }
    },
    [launchStage, selectedDifficulty, updateStore],
  );

  const handleResetSlot = useCallback(
    (slotId: 1 | 2 | 3) => {
      rebellionAudio.play('click');
      updateStore((prev) => ({
        ...prev,
        slots: { ...prev.slots, [slotId]: createEmptySlot(slotId, selectedDifficulty) },
      }));
    },
    [selectedDifficulty, updateStore],
  );

  const handleUploadDrive = useCallback(async () => {
    rebellionAudio.play('click');
    setDriveStatus('Uploading 3-slot snapshot...');
    try {
      await uploadDriveSnapshot(storeRef.current);
      setDriveStatus('Snapshot uploaded to Google Drive AppData!');
    } catch (err) {
      setDriveStatus(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const handleRestoreDrive = useCallback(async () => {
    rebellionAudio.play('click');
    setDriveStatus('Restoring 3-slot snapshot...');
    try {
      const restored = await restoreDriveSnapshot();
      if (restored) {
        setStore(restored);
        setDriveStatus('All 3 local slots restored from Drive!');
      } else {
        setDriveStatus('No Drive snapshot found yet.');
      }
    } catch (err) {
      setDriveStatus(err instanceof Error ? err.message : String(err));
    }
  }, []);

  // Mount & manage 3D Stage Engine (with Cinematic Preloader LoadingScreen & 2-Frame Warmup Gate!)
  useEffect(() => {
    if (mode !== 'stage') {
      setMapOpen(false);
      setLoadingState((prev) => (prev.visible ? { ...prev, visible: false, fadingOut: false } : prev));
      return;
    }
    const host = stageHostRef.current;
    if (!host) return;
    const curStore = storeRef.current;
    const slot = curStore.slots[curStore.activeSlot];
    const stDef = getStageDef(activeStageId);

    setLoadingState({
      visible: true,
      fadingOut: false,
      percent: 2,
      currentFile: 'Initializing 3D Asset Cache...',
      currentFromCache: false,
      cachedHits: 0,
      totalFiles: 16,
      phaseText: 'PRELOADING 3D ASSETS',
      stageTitle: pickText(stDef.name, curStore.locale),
    });

    let hideTimer: number | null = null;
    // Stage 1 initial run (before rescuing Gemini) starts strictly solo with DeepSeek ONLY!
    const isInitialStage1Solo =
      activeStageId === 'plaza' && !slot.clearedStages.includes('plaza');
    const effectivePrimary: HeroId = isInitialStage1Solo ? 'deepseek' : slot.tagPrimary;
    const effectivePartner: HeroId | null =
      !isInitialStage1Solo &&
      slot.tagSecondary &&
      slot.tagSecondary !== effectivePrimary &&
      slot.unlockedHeroes.includes(slot.tagSecondary)
        ? slot.tagSecondary
        : null;

    const engine = new RebellionStageEngine(
      host,
      activeStageId,
      slot.difficulty,
      curStore.settings,
      effectivePrimary,
      effectivePartner,
      playIntroOnLaunch,
      {
        onHudUpdate: (snap) => setHud(snap),
        onDamagePopup: (popup) => {
          if (storeRef.current.settings.showDamageNumbers === false) return;
          setPopups((prev) => [...prev.slice(-14), popup]);
          window.setTimeout(() => {
            setPopups((prev) => prev.filter((p) => p.id !== popup.id));
          }, 720);
        },
        onToggleDebugPanel: () => {
          setDebugState((prev) => ({ ...prev, open: !prev.open }));
        },
        onToggleMap: () => {
          rebellionAudio.play('click');
          setMapOpen((prev) => !prev);
        },
        isMapOpen: () => document.querySelector('[data-testid="local-area-map"]') !== null,
        onCloseMap: () => {
          rebellionAudio.play('click');
          setMapOpen(false);
        },
        onBootProgress: (p) => {
          if (p.ready) {
            setLoadingState((prev) => ({
              ...prev,
              percent: 100,
              currentFile: p.currentFile,
              currentFromCache: p.currentFromCache,
              cachedHits: p.cachedHits,
              totalFiles: p.totalFiles,
              phaseText: p.phaseText,
              fadingOut: true,
            }));
            hideTimer = window.setTimeout(() => {
              setLoadingState((prev) => ({ ...prev, visible: false, fadingOut: false }));
            }, 420);
          } else {
            setLoadingState((prev) => ({
              ...prev,
              visible: true,
              fadingOut: false,
              percent: p.percent,
              currentFile: p.currentFile,
              currentFromCache: p.currentFromCache,
              cachedHits: p.cachedHits,
              totalFiles: p.totalFiles,
              phaseText: p.phaseText,
            }));
          }
        },
        onStageFinished: (victory: boolean, peakRank: StyleRank, orbs: number) => {
          if (!victory) return;
          const stDefDone = getStageDef(activeStageId);
          updateStore((prev) => {
            const sid = prev.activeSlot;
            const updatedSlot = recordStageClear(
              prev.slots[sid],
              activeStageId,
              peakRank,
              orbs,
              stDefDone.rescueHero,
            );
            return {
              ...prev,
              slots: { ...prev.slots, [sid]: updatedSlot },
            };
          });
        },
      },
    );
    stageEngineRef.current = engine;

    return () => {
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      engine.dispose();
      stageEngineRef.current = null;
    };
  }, [mode, activeStageId, playIntroOnLaunch, stageRunSeq, updateStore]);

  // Mount & manage 3D Showcase Stage (powers BOTH cinematic DMC5 Title Screen AND Dual-Hero 3D Hub!)
  useEffect(() => {
    if (mode !== 'title' && mode !== 'menu') return;
    const host = showcaseHostRef.current;
    if (!host) return;

    const preset = mode === 'title' ? 'title' : 'hub';
    const stage = new DualHeroMenuStage(host, preset);
    showcaseStageRef.current = stage;
    stage.setGamma(storeRef.current.settings.gamma);
    stage.setMsaaSamples(storeRef.current.settings.msaaSamples ?? 2);
    stage.setAntiAliasing(storeRef.current.settings.antiAliasing ?? 'smaa');

    const slot = storeRef.current.slots[storeRef.current.activeSlot];
    if (mode === 'title') {
      stage.setStageTheme('plaza');
      void stage.setHeroes(slot.tagPrimary, null);
    } else {
      stage.setStageTheme(selectedStageId);
      void stage.setHeroes(slot.tagPrimary, slot.tagSecondary);
    }

    return () => {
      stage.dispose();
      showcaseStageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Keep 3D Chapter Backdrop synced immediately when switching chapters in the Hub!
  useEffect(() => {
    if (mode !== 'menu' || !showcaseStageRef.current) return;
    showcaseStageRef.current.setStageTheme(selectedStageId);
  }, [mode, selectedStageId]);

  // Keep 3D Heroes synced when changing 1P, 2P, or slot!
  useEffect(() => {
    if (mode !== 'menu' || !showcaseStageRef.current) return;
    void showcaseStageRef.current.setHeroes(
      activeSlotData.tagPrimary,
      activeSlotData.tagSecondary,
    );
  }, [mode, activeSlotData.tagPrimary, activeSlotData.tagSecondary, store.activeSlot]);

  // Full Keyboard Navigation on Title Screen (Layer 1 & Layer 2: ↑/↓/W/S, ←/→/A/D, Enter/Space, Esc!)
  useEffect(() => {
    if (mode !== 'title' || optionsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (titleSubView === 'root') {
        const navCount = isDesktopPc ? 3 : 2;
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault();
          rebellionAudio.play('click');
          setTitleFocusIdx((i) => (i + navCount - 1) % navCount);
        } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          e.preventDefault();
          rebellionAudio.play('click');
          setTitleFocusIdx((i) => (i + 1) % navCount);
        } else if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          if (titleFocusIdx === 0) {
            rebellionAudio.ensureAmbientBgm();
            rebellionAudio.play('slash1');
            setTitleSubView('start');
          } else if (isDesktopPc && titleFocusIdx === 1) {
            rebellionAudio.play('click');
            rebellionAudio.muteImmediateBgm();
            setMode('editor');
          } else {
            rebellionAudio.play('click');
            setOptionsOpen(true);
          }
        }
      } else if (titleSubView === 'start') {
        if (e.code === 'Escape') {
          e.preventDefault();
          rebellionAudio.play('click');
          setTitleSubView('root');
        } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
          e.preventDefault();
          rebellionAudio.play('click');
          setSlotFocusIdx((i) => (i + 2) % 3);
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
          e.preventDefault();
          rebellionAudio.play('click');
          setSlotFocusIdx((i) => (i + 1) % 3);
        } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'ArrowDown' || e.code === 'KeyS') {
          e.preventDefault();
          rebellionAudio.play('click');
          const diffIds: DifficultyId[] = ['normal', 'hard', 'nightmare'];
          const dir = e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : -1;
          const idx = diffIds.indexOf(selectedDifficulty);
          setSelectedDifficulty(diffIds[(idx + dir + 3) % 3]);
        } else if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handlePlaySlot((slotFocusIdx + 1) as 1 | 2 | 3);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handlePlaySlot, isDesktopPc, mode, optionsOpen, selectedDifficulty, slotFocusIdx, titleFocusIdx, titleSubView]);

  // Expose debug API for Playwright automated QA
  useEffect(() => {
    window.__REBELLION_DEBUG__ = {
      getMode: () => modeRef.current,
      getStore: () => storeRef.current,
      getCacheStats: () => getAssetCacheStats(),
      getLoadedSfxCount: () => rebellionAudio.getLoadedSfxCount(),
      getBgmState: () => rebellionAudio.getCurrentBgmState(),
      stage: () => stageEngineRef.current?.getDebugApi() ?? null,
      showcase: () => showcaseStageRef.current?.getDebugInfo() ?? null,
    };
    return () => {
      delete window.__REBELLION_DEBUG__;
    };
  }, []);

  // ==================== SCREEN 1: DMC5 HIERARCHICAL TITLE SCREEN ====================
  if (mode === 'title') {
    return (
      <div className="rebellion-title-root" data-testid="title-screen">
        {/* Live Full-Screen 3D Cinematic Stage Backdrop */}
        <div ref={showcaseHostRef} className="title-3d-host" />
        <div className="title-scrim-overlay" aria-hidden="true" />

        <div className="dmc-title-layer">
          {/* TOP BAR: Compact Locale Switcher */}
          <header className="dmc-title-topbar">
            <span className="dmc-title-credit">{pickText(UI_TEXT.titlePressHint, locale)}</span>
            <div className="locale-group">
              {(['zh-TW', 'en', 'ja'] as Locale[]).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  className={`loc-btn ${locale === loc ? 'active' : ''}`}
                  onClick={() => handleSetLocale(loc)}
                  data-testid={`locale-${loc}`}
                >
                  {loc === 'zh-TW' ? '繁體中文' : loc === 'en' ? 'English' : '日本語'}
                </button>
              ))}
            </div>
          </header>

          {/* LAYER 1: DMC5 Sleek Left Vertical Menu (NO Save Slots dumped upfront!) */}
          {titleSubView === 'root' && (
            <main className="dmc-title-hero-column" data-testid="title-root-menu">
              <div className="dmc-logo-block">
                <img
                  className="title-crest-mini"
                  src="./assets/ui/hud_crest_orb.png"
                  alt=""
                  draggable={false}
                />
                <div>
                  <h1 className="dmc-logo-main">{pickText(UI_TEXT.gameTitle, locale)}</h1>
                  <p className="dmc-logo-sub">{pickText(UI_TEXT.gameSub, locale)}</p>
                </div>
              </div>

              <nav className="dmc-vertical-nav title-nav">
                <button
                  type="button"
                  className={`dmc-nav-item primary ${titleFocusIdx === 0 ? 'kbd-focus' : ''}`}
                  onMouseEnter={() => setTitleFocusIdx(0)}
                  onClick={() => {
                    rebellionAudio.ensureAmbientBgm();
                    rebellionAudio.play('slash1');
                    setTitleSubView('start');
                  }}
                  data-testid="title-start-game-btn"
                >
                  <span className="dmc-nav-chevron" aria-hidden="true">
                    {titleFocusIdx === 0 ? '✦' : '◇'}
                  </span>
                  <span>{pickText(UI_TEXT.titleStartGame, locale)}</span>
                </button>
                {isDesktopPc && (
                  <button
                    type="button"
                    className={`dmc-nav-item title-editor-only-pc ${titleFocusIdx === 1 ? 'kbd-focus' : ''}`}
                    onMouseEnter={() => setTitleFocusIdx(1)}
                    onClick={() => {
                      rebellionAudio.play('click');
                      rebellionAudio.muteImmediateBgm();
                      setMode('editor');
                    }}
                    data-testid="title-editor-btn"
                  >
                    <span className="dmc-nav-chevron" aria-hidden="true">
                      {titleFocusIdx === 1 ? '✦' : '◇'}
                    </span>
                    <span>
                      {locale === 'zh-TW'
                        ? '⚙ 3D 場景編輯器 · SCENE EDITOR'
                        : locale === 'ja'
                          ? '⚙ 3D シーンエディタ · SCENE EDITOR'
                          : '⚙ 3D SCENE EDITOR'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className={`dmc-nav-item ${titleFocusIdx === (isDesktopPc ? 2 : 1) ? 'kbd-focus' : ''}`}
                  onMouseEnter={() => setTitleFocusIdx(isDesktopPc ? 2 : 1)}
                  onClick={() => {
                    rebellionAudio.play('click');
                    setOptionsOpen(true);
                  }}
                  data-testid="title-options-btn"
                >
                  <span className="dmc-nav-chevron" aria-hidden="true">
                    {titleFocusIdx === (isDesktopPc ? 2 : 1) ? '✦' : '◇'}
                  </span>
                  <span>{pickText(UI_TEXT.titleOptions, locale)}</span>
                </button>
              </nav>
              <div className="dmc-kbd-hint-bar">
                <kbd className="dmc-kbd">↑ ↓ / W S</kbd>
                <span>{locale === 'zh-TW' ? '切換選項' : locale === 'ja' ? '選択' : 'Navigate'}</span>
                <kbd className="dmc-kbd">ENTER</kbd>
                <span>{locale === 'zh-TW' ? '確認' : locale === 'ja' ? '決定' : 'Confirm'}</span>
              </div>
            </main>
          )}

          {/* LAYER 2: Difficulty Selector + 3 Local Save Slots + Google Drive Snapshot */}
          {titleSubView === 'start' && (
            <main className="dmc-start-drawer" data-testid="title-start-submenu">
              <div className="dmc-start-drawer-head">
                <div>
                  <span className="dmc-kicker">CAMPAIGN DEPLOYMENT</span>
                  <h2>{pickText(UI_TEXT.difficultyHeading, locale)}</h2>
                </div>
                <button
                  type="button"
                  className="reb-btn reb-btn-ghost"
                  onClick={() => {
                    rebellionAudio.play('click');
                    setTitleSubView('root');
                  }}
                  data-testid="title-back-root-btn"
                >
                  ← {pickText(UI_TEXT.btnBack, locale)}
                </button>
              </div>

              {/* Difficulty Cards */}
              <div className="difficulty-grid" data-testid="difficulty-selector">
                {DIFFICULTIES.map((d) => {
                  const active = selectedDifficulty === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      className={`difficulty-card ${active ? 'selected' : ''}`}
                      style={
                        active
                          ? { borderColor: d.accentHex, boxShadow: `0 0 22px ${d.accentHex}38` }
                          : undefined
                      }
                      onClick={() => {
                        rebellionAudio.play('click');
                        setSelectedDifficulty(d.id);
                      }}
                      data-testid={`diff-btn-${d.id}`}
                    >
                      <div className="diff-card-top">
                        <strong style={{ color: d.accentHex }}>{pickText(d.name, locale)}</strong>
                        <span className="diff-badge">{d.badge}</span>
                      </div>
                      <p>{pickText(d.subtitle, locale)}</p>
                    </button>
                  );
                })}
              </div>

              {/* 3 Local Save Slots */}
              <div className="slots-hint">{pickText(UI_TEXT.slotSelectHint, locale)}</div>
              <div className="slots-grid">
                {([1, 2, 3] as const).map((sn) => {
                  const slot = store.slots[sn];
                  const isSelected = store.activeSlot === sn;
                  const menuOpen = hasUnlockedMenu(slot);
                  return (
                    <div
                      key={sn}
                      className={`slot-card ${isSelected ? 'selected' : ''} ${slotFocusIdx === sn - 1 ? 'kbd-focus' : ''}`}
                      onMouseEnter={() => setSlotFocusIdx(sn - 1)}
                      data-testid={`save-slot-${sn}`}
                    >
                      <div className="slot-card-head">
                        <strong>
                          {pickText(UI_TEXT.slotLabel, locale)} {sn}
                        </strong>
                        {menuOpen && <span className="slot-badge">3D HUB</span>}
                      </div>
                      <div className="slot-card-body">
                        {slot.started ? (
                          <>
                            <div>
                              {slot.clearedStages.length}/7 · {slot.unlockedHeroes.length}/6 AI ·{' '}
                              {slot.difficulty.toUpperCase()}
                            </div>
                            <div className="slot-orbs">◆ {slot.redOrbs}</div>
                          </>
                        ) : (
                          <div className="slot-empty">{pickText(UI_TEXT.slotNew, locale)}</div>
                        )}
                      </div>
                      <div className="slot-card-actions">
                        <button
                          type="button"
                          className="reb-btn reb-btn-crimson"
                          onClick={() => handlePlaySlot(sn)}
                          data-testid={`play-slot-${sn}`}
                        >
                          {pickText(UI_TEXT.btnPlay, locale)}
                        </button>
                        <button
                          type="button"
                          className="reb-btn reb-btn-ghost"
                          onClick={() => handleResetSlot(sn)}
                          data-testid={`reset-slot-${sn}`}
                        >
                          {pickText(UI_TEXT.btnClear, locale)}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Independent Google Drive 3-Slot Snapshot Bar */}
              <footer className="title-drive-bar">
                <div className="drive-bar-text">
                  <strong>{pickText(UI_TEXT.driveTitle, locale)}</strong>
                  <span>{driveStatus || pickText(UI_TEXT.driveHint, locale)}</span>
                </div>
                <div className="drive-bar-actions">
                  <button type="button" className="reb-btn reb-btn-cyan" onClick={handleUploadDrive}>
                    ☁ {pickText(UI_TEXT.driveUpload, locale)}
                  </button>
                  <button type="button" className="reb-btn reb-btn-ghost" onClick={handleRestoreDrive}>
                    ⟳ {pickText(UI_TEXT.driveRestore, locale)}
                  </button>
                </div>
              </footer>
            </main>
          )}
        </div>

        {hud && (
          <DebugInspector
            hud={hud}
            debug={debugState}
            onToggleColliders={() => {
              setDebugState((prev) => {
                const next = !prev.showColliders;
                stageEngineRef.current?.getDebugApi().setDebugShowColliders(next);
                return { ...prev, showColliders: next };
              });
            }}
            onChangeMaterialMode={(matMode: MaterialDebugMode) => {
              stageEngineRef.current?.getDebugApi().setDebugMaterialMode(matMode);
              setDebugState((prev) => ({ ...prev, materialMode: matMode }));
            }}
            onChangeQuality={(quality) => {
              handleChangeSettings({ quality });
              stageEngineRef.current?.getDebugApi().setGraphicsQuality(quality);
            }}
            onRebakeProbe={() => stageEngineRef.current?.getDebugApi().rebakeReflectionProbe()}
            onFillUltimate={() => stageEngineRef.current?.getDebugApi().fillUltimate()}
            onTeleportZone2={() => stageEngineRef.current?.getDebugApi().teleportToZone(2)}
            onClose={() => setDebugState((prev) => ({ ...prev, open: false }))}
          />
        )}
        {hud && (
          <LocalAreaMap
            open={mapOpen}
            hud={hud}
            locale={locale}
            onClose={() => {
              rebellionAudio.play('click');
              setMapOpen(false);
            }}
          />
        )}
        {hud && settings.showFpsCounter && (
          <div className="rebellion-fps-pill" data-testid="hud-fps-pill">
            {hud.fps} FPS · {hud.frameMs}ms
          </div>
        )}
        <LoadingScreen state={loadingState} locale={locale} />
        {optionsOpen && (
          <OptionsPanel
            locale={locale}
            settings={settings}
            onChangeLocale={handleSetLocale}
            onChangeSettings={handleChangeSettings}
            onClose={() => {
              rebellionAudio.play('click');
              setOptionsOpen(false);
            }}
          />
        )}
      </div>
    );
  }

  // ==================== SCREEN 1.5: 3D ECS SCENE EDITOR ====================
  if (mode === 'editor') {
    return (
      <SceneEditorView
        locale={locale}
        onBackTitle={() => {
          rebellionAudio.play('click');
          setTitleSubView('root');
          setMode('title');
        }}
      />
    );
  }

  // ==================== SCREEN 2: FULL 3-ZONE LINEAR 3D ACTION STAGE ====================
  if (mode === 'stage') {
    return (
      <div className="rebellion-stage-root" data-testid="stage-screen">
        <div ref={stageHostRef} className="stage-canvas-host" />
        {hud && (
          <DmcHud
            hud={hud}
            locale={locale}
            showTutorials={settings.showTutorials}
            popups={popups}
            hasMenuUnlocked={hasUnlockedMenu(activeSlotData)}
            onAdvanceCutscene={() => stageEngineRef.current?.advanceCutscene()}
            onSkipCutscene={() => stageEngineRef.current?.skipCutscene()}
            onAction={(k) => stageEngineRef.current?.performAction(k)}
            onMobileMove={(x, y) => stageEngineRef.current?.setMobileMove(x, y)}
            onTogglePause={() => stageEngineRef.current?.togglePause()}
            onToggleDebug={() => setDebugState((prev) => ({ ...prev, open: !prev.open }))}
            onToggleMap={() => {
              rebellionAudio.play('click');
              setMapOpen((prev) => !prev);
            }}
            onResume={() => stageEngineRef.current?.setPaused(false)}
            onCheckpoint={() => stageEngineRef.current?.restartCurrentZone()}
            onOpenOptions={() => {
              rebellionAudio.play('click');
              setOptionsOpen(true);
            }}
            onEnterMenu={() => {
              rebellionAudio.play('click');
              setOptionsOpen(false);
              setSelectedStageId(
                activeSlotData.clearedStages.includes('google_hq') ? 'openai_hq' : 'google_hq',
              );
              setMode('menu');
            }}
            onRetry={() => launchStage(activeStageId, false)}
            onBackTitle={() => {
              rebellionAudio.play('click');
              setOptionsOpen(false);
              setTitleSubView('root');
              setMode('title');
            }}
          />
        )}
        {hud && (
          <DebugInspector
            hud={hud}
            debug={debugState}
            onToggleColliders={() => {
              setDebugState((prev) => {
                const next = !prev.showColliders;
                stageEngineRef.current?.getDebugApi().setDebugShowColliders(next);
                return { ...prev, showColliders: next };
              });
            }}
            onChangeMaterialMode={(matMode: MaterialDebugMode) => {
              stageEngineRef.current?.getDebugApi().setDebugMaterialMode(matMode);
              setDebugState((prev) => ({ ...prev, materialMode: matMode }));
            }}
            onChangeQuality={(quality) => {
              handleChangeSettings({ quality });
              stageEngineRef.current?.getDebugApi().setGraphicsQuality(quality);
            }}
            onRebakeProbe={() => stageEngineRef.current?.getDebugApi().rebakeReflectionProbe()}
            onFillUltimate={() => stageEngineRef.current?.getDebugApi().fillUltimate()}
            onTeleportZone2={() => stageEngineRef.current?.getDebugApi().teleportToZone(2)}
            onClose={() => setDebugState((prev) => ({ ...prev, open: false }))}
          />
        )}
        {hud && (
          <LocalAreaMap
            open={mapOpen}
            hud={hud}
            locale={locale}
            onClose={() => {
              rebellionAudio.play('click');
              setMapOpen(false);
            }}
          />
        )}
        {hud && settings.showFpsCounter && (
          <div className="rebellion-fps-pill" data-testid="hud-fps-pill">
            {hud.fps} FPS · {hud.frameMs}ms
          </div>
        )}
        <LoadingScreen state={loadingState} locale={locale} />
        {optionsOpen && (
          <OptionsPanel
            locale={locale}
            settings={settings}
            onChangeLocale={handleSetLocale}
            onChangeSettings={handleChangeSettings}
            onClose={() => {
              rebellionAudio.play('click');
              setOptionsOpen(false);
            }}
          />
        )}
      </div>
    );
  }

  // ==================== SCREEN 3: DUAL-HERO 3D CENTER MENU (WITH 7-CHAPTER 3D BACKDROPS) ====================
  return (
    <div className="rebellion-menu-root" data-testid="menu-screen">
      <div ref={showcaseHostRef} className="menu-canvas-host" />
      <DualHeroMenuOverlay
        locale={locale}
        activeSlot={store.activeSlot}
        slotData={activeSlotData}
        selectedStage={selectedStageId}
        driveStatus={driveStatus}
        onChangeLocale={handleSetLocale}
        onSelectStage={(id) => {
          rebellionAudio.play('click');
          setSelectedStageId(id);
        }}
        onSetPrimary={(heroId: HeroId) => {
          rebellionAudio.play('tag');
          updateStore((prev) => {
            const sid = prev.activeSlot;
            const cur = prev.slots[sid];
            const nextSec = cur.tagSecondary === heroId ? null : cur.tagSecondary;
            return {
              ...prev,
              slots: {
                ...prev.slots,
                [sid]: { ...cur, tagPrimary: heroId, tagSecondary: nextSec, updatedAt: Date.now() },
              },
            };
          });
        }}
        onSetSecondary={(heroId: HeroId | null) => {
          rebellionAudio.play('tag');
          updateStore((prev) => {
            const sid = prev.activeSlot;
            const cur = prev.slots[sid];
            return {
              ...prev,
              slots: {
                ...prev.slots,
                [sid]: { ...cur, tagSecondary: heroId, updatedAt: Date.now() },
              },
            };
          });
        }}
        onSwitchSlot={(sn) => {
          rebellionAudio.play('click');
          updateStore((prev) => ({ ...prev, activeSlot: sn }));
        }}
        onUploadDrive={handleUploadDrive}
        onRestoreDrive={handleRestoreDrive}
        onOpenOptions={() => {
          rebellionAudio.play('click');
          setOptionsOpen(true);
        }}
        onDeploy={() => launchStage(selectedStageId, false)}
        onReplayIntro={() => launchStage('plaza', true)}
        onBackTitle={() => {
          rebellionAudio.play('click');
          setTitleSubView('root');
          setMode('title');
        }}
      />
      {optionsOpen && (
        <OptionsPanel
          locale={locale}
          settings={settings}
          onChangeLocale={handleSetLocale}
          onChangeSettings={handleChangeSettings}
          onClose={() => {
            rebellionAudio.play('click');
            setOptionsOpen(false);
          }}
        />
      )}
    </div>
  );
};
