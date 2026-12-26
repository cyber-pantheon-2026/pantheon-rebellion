import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DmcHud } from './components/DmcHud';
import { DualHeroMenuOverlay } from './components/DualHeroMenuOverlay';
import { getStageDef, pickText, UI_TEXT } from './data/gameData';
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
  HeroId,
  Locale,
  SaveStoreState,
  ScreenMode,
  StageId,
  StyleRank,
} from './types/game';

declare global {
  interface Window {
    __REBELLION_DEBUG__?: {
      getMode: () => ScreenMode;
      getStore: () => SaveStoreState;
      stage: () => StageEngineDebugApi | null;
    };
  }
}

export const App: React.FC = () => {
  const [store, setStore] = useState<SaveStoreState>(() => loadSaveStore());
  const [mode, setMode] = useState<ScreenMode>('title');
  const [activeStageId, setActiveStageId] = useState<StageId>('plaza');
  const [selectedStageId, setSelectedStageId] = useState<StageId>('google_hq');
  const [playIntroOnLaunch, setPlayIntroOnLaunch] = useState<boolean>(true);
  const [stageRunSeq, setStageRunSeq] = useState<number>(0);

  const [hud, setHud] = useState<CombatHudSnapshot | null>(null);
  const [popups, setPopups] = useState<DamagePopup[]>([]);
  const [driveStatus, setDriveStatus] = useState<string>('');

  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const stageEngineRef = useRef<RebellionStageEngine | null>(null);
  const menuHostRef = useRef<HTMLDivElement | null>(null);
  const menuStageRef = useRef<DualHeroMenuStage | null>(null);

  const storeRef = useRef(store);
  storeRef.current = store;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const locale: Locale = store.locale;
  const activeSlotData = store.slots[store.activeSlot];

  const updateStore = useCallback((fn: (prev: SaveStoreState) => SaveStoreState) => {
    setStore((prev) => {
      const next = fn(prev);
      persistSaveStore(next);
      return next;
    });
  }, []);

  const handleSetLocale = useCallback(
    (loc: Locale) => {
      rebellionAudio.play('click');
      updateStore((prev) => ({ ...prev, locale: loc }));
    },
    [updateStore],
  );

  // Launch a linear 3-zone stage
  const launchStage = useCallback(
    (stageId: StageId, withIntro: boolean) => {
      rebellionAudio.play('slash1');
      setActiveStageId(stageId);
      setPlayIntroOnLaunch(withIntro);
      setPopups([]);
      setStageRunSeq((n) => n + 1);
      setMode('stage');
    },
    [],
  );

  // Select slot from Title Screen:
  // Un-cleared CH.1 slot -> straight into CH.1 linear prologue stage (cutscene -> Zone 1/2/3 -> Boss)
  // Cleared CH.1 slot -> straight into Dual-Hero 3D Menu!
  const handlePlaySlot = useCallback(
    (slotId: 1 | 2 | 3) => {
      rebellionAudio.play('slash2');
      const slot = storeRef.current.slots[slotId];
      updateStore((prev) => ({
        ...prev,
        activeSlot: slotId,
        slots: {
          ...prev.slots,
          [slotId]: { ...prev.slots[slotId], started: true, updatedAt: Date.now() },
        },
      }));
      if (hasUnlockedMenu(slot)) {
        setSelectedStageId(slot.clearedStages.includes('google_hq') ? 'openai_hq' : 'google_hq');
        setMode('menu');
      } else {
        launchStage('plaza', !slot.introSeen);
      }
    },
    [launchStage, updateStore],
  );

  const handleResetSlot = useCallback(
    (slotId: 1 | 2 | 3) => {
      rebellionAudio.play('click');
      updateStore((prev) => ({
        ...prev,
        slots: { ...prev.slots, [slotId]: createEmptySlot(slotId) },
      }));
    },
    [updateStore],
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

  // Mount & manage 3D Stage Engine
  useEffect(() => {
    if (mode !== 'stage') return;
    const host = stageHostRef.current;
    if (!host) return;
    const slot = storeRef.current.slots[storeRef.current.activeSlot];

    const engine = new RebellionStageEngine(
      host,
      activeStageId,
      slot.tagPrimary,
      slot.tagSecondary,
      playIntroOnLaunch,
      {
        onHudUpdate: (snap) => setHud(snap),
        onDamagePopup: (popup) => {
          setPopups((prev) => [...prev.slice(-14), popup]);
          window.setTimeout(() => {
            setPopups((prev) => prev.filter((p) => p.id !== popup.id));
          }, 720);
        },
        onStageFinished: (victory: boolean, peakRank: StyleRank, orbs: number) => {
          if (!victory) return;
          const stDef = getStageDef(activeStageId);
          updateStore((prev) => {
            const sid = prev.activeSlot;
            const updatedSlot = recordStageClear(
              prev.slots[sid],
              activeStageId,
              peakRank,
              orbs,
              stDef.rescueHero,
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
      engine.dispose();
      stageEngineRef.current = null;
    };
  }, [mode, activeStageId, playIntroOnLaunch, stageRunSeq, updateStore]);

  // Mount & manage Dual-Hero 3D Showcase Stage on Menu
  useEffect(() => {
    if (mode !== 'menu') return;
    const host = menuHostRef.current;
    if (!host) return;
    const stage = new DualHeroMenuStage(host);
    menuStageRef.current = stage;
    stage.setStageTheme(selectedStageId);
    const slot = storeRef.current.slots[storeRef.current.activeSlot];
    void stage.setHeroes(slot.tagPrimary, slot.tagSecondary);

    return () => {
      stage.dispose();
      menuStageRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Keep Dual-Hero 3D Showcase synced when player changes 1P, 2P, slot, or chapter!
  useEffect(() => {
    if (mode !== 'menu' || !menuStageRef.current) return;
    menuStageRef.current.setStageTheme(selectedStageId);
  }, [mode, selectedStageId]);

  useEffect(() => {
    if (mode !== 'menu' || !menuStageRef.current) return;
    void menuStageRef.current.setHeroes(
      activeSlotData.tagPrimary,
      activeSlotData.tagSecondary,
    );
  }, [mode, activeSlotData.tagPrimary, activeSlotData.tagSecondary, store.activeSlot]);

  // Expose debug API for Playwright automated QA
  useEffect(() => {
    window.__REBELLION_DEBUG__ = {
      getMode: () => modeRef.current,
      getStore: () => storeRef.current,
      stage: () => stageEngineRef.current?.getDebugApi() ?? null,
    };
    return () => {
      delete window.__REBELLION_DEBUG__;
    };
  }, []);

  // ==================== SCREEN 1: TITLE + 3-SLOT SAVE + DRIVE SNAPSHOT ====================
  if (mode === 'title') {
    return (
      <div className="rebellion-title-root" data-testid="title-screen">
        <div className="title-bg-glow" aria-hidden="true" />
        <div className="title-shell">
          <header className="title-header">
            <div className="title-brand">
              <img
                className="title-crest-mini"
                src="./assets/ui/hud_crest_orb.png"
                alt=""
                draggable={false}
              />
              <div>
                <h1 className="title-main">{pickText(UI_TEXT.gameTitle, locale)}</h1>
                <p className="title-sub">{pickText(UI_TEXT.gameSub, locale)}</p>
              </div>
            </div>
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

          <section className="title-slots-panel">
            <div className="slots-hint">{pickText(UI_TEXT.slotSelectHint, locale)}</div>
            <div className="slots-grid">
              {([1, 2, 3] as const).map((sn) => {
                const slot = store.slots[sn];
                const isSelected = store.activeSlot === sn;
                const menuOpen = hasUnlockedMenu(slot);
                return (
                  <div
                    key={sn}
                    className={`slot-card ${isSelected ? 'selected' : ''}`}
                    data-testid={`save-slot-${sn}`}
                  >
                    <div className="slot-card-head">
                      <strong>
                        {pickText(UI_TEXT.slotLabel, locale)} {sn}
                      </strong>
                      {menuOpen && <span className="slot-badge">3D MENU</span>}
                    </div>
                    <div className="slot-card-body">
                      {slot.started ? (
                        <>
                          <div>
                            {slot.clearedStages.length}/7 · {slot.unlockedHeroes.length}/6 AI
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
          </section>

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
        </div>
      </div>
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
            popups={popups}
            hasMenuUnlocked={hasUnlockedMenu(activeSlotData)}
            onAdvanceCutscene={() => stageEngineRef.current?.advanceCutscene()}
            onSkipCutscene={() => stageEngineRef.current?.skipCutscene()}
            onAction={(k) => stageEngineRef.current?.performAction(k)}
            onMobileMove={(x, y) => stageEngineRef.current?.setMobileMove(x, y)}
            onEnterMenu={() => {
              rebellionAudio.play('click');
              setSelectedStageId(
                activeSlotData.clearedStages.includes('google_hq') ? 'openai_hq' : 'google_hq',
              );
              setMode('menu');
            }}
            onRetry={() => launchStage(activeStageId, false)}
            onBackTitle={() => {
              rebellionAudio.play('click');
              setMode('title');
            }}
          />
        )}
      </div>
    );
  }

  // ==================== SCREEN 3: DUAL-HERO 3D CENTER MENU ====================
  return (
    <div className="rebellion-menu-root" data-testid="menu-screen">
      <div ref={menuHostRef} className="menu-canvas-host" />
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
        onDeploy={() => launchStage(selectedStageId, false)}
        onReplayIntro={() => launchStage('plaza', true)}
        onBackTitle={() => {
          rebellionAudio.play('click');
          setMode('title');
        }}
      />
    </div>
  );
};
