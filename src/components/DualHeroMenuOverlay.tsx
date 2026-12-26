import React from 'react';
import { getDifficultyDef, HERO_LIST, pickText, STAGES, UI_TEXT } from '../data/gameData';
import { countMainRescued, isStageUnlocked } from '../systems/saveStore';
import type { HeroId, Locale, SaveSlotData, StageId } from '../types/game';

interface DualHeroMenuOverlayProps {
  locale: Locale;
  activeSlot: 1 | 2 | 3;
  slotData: SaveSlotData;
  selectedStage: StageId;
  driveStatus: string;
  onChangeLocale: (loc: Locale) => void;
  onSelectStage: (id: StageId) => void;
  onSetPrimary: (id: HeroId) => void;
  onSetSecondary: (id: HeroId | null) => void;
  onSwitchSlot: (slotId: 1 | 2 | 3) => void;
  onUploadDrive: () => void;
  onRestoreDrive: () => void;
  onOpenOptions: () => void;
  onDeploy: () => void;
  onReplayIntro: () => void;
  onBackTitle: () => void;
}

export const DualHeroMenuOverlay: React.FC<DualHeroMenuOverlayProps> = ({
  locale,
  activeSlot,
  slotData,
  selectedStage,
  driveStatus,
  onChangeLocale,
  onSelectStage,
  onSetPrimary,
  onSetSecondary,
  onSwitchSlot,
  onUploadDrive,
  onRestoreDrive,
  onOpenOptions,
  onDeploy,
  onReplayIntro,
  onBackTitle,
}) => {
  const rescuedCount = countMainRescued(slotData);
  const canDeploy = isStageUnlocked(slotData, selectedStage);
  const diffDef = getDifficultyDef(slotData.difficulty);

  return (
    <div className="dual-menu-overlay" data-testid="dual-hero-menu">
      {/* TOP BAR */}
      <header className="menu-topbar">
        <div className="menu-brand">
          <span className="menu-kicker">{pickText(UI_TEXT.menuTitle, locale)}</span>
          <h1>{pickText(UI_TEXT.gameTitle, locale)}</h1>
        </div>
        <div className="menu-top-actions">
          <span
            className="menu-diff-badge"
            style={{ borderColor: diffDef.accentHex, color: diffDef.accentHex }}
          >
            {pickText(diffDef.name, locale)}
          </span>
          <span className="menu-orbs-pill">◆ {slotData.redOrbs}</span>
          <div className="locale-group">
            {(['zh-TW', 'en', 'ja'] as Locale[]).map((loc) => (
              <button
                key={loc}
                type="button"
                className={`loc-btn ${locale === loc ? 'active' : ''}`}
                onClick={() => onChangeLocale(loc)}
              >
                {loc === 'zh-TW' ? '繁中' : loc === 'en' ? 'EN' : '日本語'}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="reb-mini-btn cyan"
            onClick={onOpenOptions}
            data-testid="menu-options-btn"
          >
            ⚙ OPTIONS
          </button>
          <button type="button" className="reb-mini-btn" onClick={onReplayIntro}>
            {pickText(UI_TEXT.replayIntro, locale)}
          </button>
          <button type="button" className="reb-mini-btn" onClick={onBackTitle}>
            {pickText(UI_TEXT.backTitle, locale)}
          </button>
        </div>
      </header>

      {/* MIDDLE ROW: Left Floating Chapters Panel | Open Center 3D Dual-Hero Stage | Right Floating Squad & Saves Panel */}
      <div className="menu-mid-grid">
        {/* LEFT PANEL: 7 Chapters */}
        <aside className="menu-glass-panel menu-left-panel" data-testid="menu-chapters-panel">
          <div className="panel-title">
            <span>{pickText(UI_TEXT.chaptersPanel, locale)}</span>
            <small>{rescuedCount}/4</small>
          </div>
          <div className="chapter-list">
            {STAGES.map((st) => {
              const open = isStageUnlocked(slotData, st.id);
              const cleared = slotData.clearedStages.includes(st.id);
              const bestRank = slotData.bestStyleByStage[st.id];
              return (
                <button
                  key={st.id}
                  type="button"
                  disabled={!open}
                  className={`chapter-item ${selectedStage === st.id ? 'selected' : ''} ${!open ? 'locked' : ''}`}
                  style={
                    selectedStage === st.id
                      ? { borderColor: st.accentHex, boxShadow: `0 0 18px ${st.accentHex}33` }
                      : undefined
                  }
                  onClick={() => onSelectStage(st.id)}
                  data-testid={`chapter-btn-${st.id}`}
                >
                  <div className="chapter-item-top">
                    <strong>{pickText(st.name, locale)}</strong>
                    {cleared ? (
                      <span className="ch-tag clear">
                        {bestRank ?? 'S'} · {pickText(UI_TEXT.clearedTag, locale)}
                      </span>
                    ) : !open ? (
                      <span className="ch-tag lock">{pickText(UI_TEXT.lockedTag, locale)}</span>
                    ) : null}
                  </div>
                  <div className="chapter-item-sub">
                    {pickText(st.subtitle, locale)} · Boss: {st.bossName}
                  </div>
                </button>
              );
            })}
          </div>
          {rescuedCount < 4 && (
            <div className="menu-lock-note">{pickText(UI_TEXT.whiteHouseLockHint, locale)}</div>
          )}
        </aside>

        {/* CENTER OPEN VIEWPORT (Dual 3D Heroes Standing Side-by-Side in Front of 3D Chapter Landmark!) */}
        <div className="menu-center-spacer" aria-hidden="true">
          <div className="hero-stage-nameplate">
            <span>
              1P · {pickText(HERO_LIST.find((h) => h.id === slotData.tagPrimary)!.name, locale)}
            </span>
            {slotData.tagSecondary && (
              <span>
                2P · {pickText(HERO_LIST.find((h) => h.id === slotData.tagSecondary)!.name, locale)}
              </span>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: 2-Hero Tag Loadout + 3 Local Slots + Google Drive Snapshot */}
        <aside className="menu-glass-panel menu-right-panel" data-testid="menu-squad-panel">
          <div className="panel-title">
            <span>{pickText(UI_TEXT.squadPanel, locale)}</span>
            <small>{slotData.unlockedHeroes.length}/6</small>
          </div>
          <div className="squad-list">
            {HERO_LIST.map((hero) => {
              const unlocked = slotData.unlockedHeroes.includes(hero.id);
              const is1P = slotData.tagPrimary === hero.id;
              const is2P = slotData.tagSecondary === hero.id;
              return (
                <div
                  key={hero.id}
                  className={`squad-row ${!unlocked ? 'locked' : ''}`}
                  style={is1P || is2P ? { borderColor: hero.accentHex } : undefined}
                >
                  <img className="squad-avatar" src={hero.avatarUrl} alt="" />
                  <div className="squad-info">
                    <strong>{unlocked ? pickText(hero.name, locale) : '???'}</strong>
                    <span>
                      {unlocked ? pickText(hero.title, locale) : pickText(UI_TEXT.lockedTag, locale)}
                    </span>
                  </div>
                  <div className="squad-btns">
                    <button
                      type="button"
                      disabled={!unlocked}
                      className={`slot-pick-btn ${is1P ? 'active-1p' : ''}`}
                      onClick={() => onSetPrimary(hero.id)}
                      data-testid={`pick-1p-${hero.id}`}
                    >
                      1P
                    </button>
                    <button
                      type="button"
                      disabled={!unlocked || is1P}
                      className={`slot-pick-btn ${is2P ? 'active-2p' : ''}`}
                      onClick={() => onSetSecondary(is2P ? null : hero.id)}
                      data-testid={`pick-2p-${hero.id}`}
                    >
                      2P
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="panel-divider" />

          {/* 3-Slot Local Save Quick Switcher */}
          <div className="slot-switch-row">
            {([1, 2, 3] as const).map((sn) => (
              <button
                key={sn}
                type="button"
                className={`slot-tab-btn ${activeSlot === sn ? 'active' : ''}`}
                onClick={() => onSwitchSlot(sn)}
                data-testid={`menu-slot-${sn}`}
              >
                {pickText(UI_TEXT.slotLabel, locale)} {sn}
              </button>
            ))}
          </div>

          {/* Independent Google Drive 3-Slot Snapshot */}
          <div className="drive-mini-box">
            <div className="drive-mini-btns">
              <button type="button" className="reb-mini-btn cyan" onClick={onUploadDrive}>
                ☁ {pickText(UI_TEXT.driveUpload, locale)}
              </button>
              <button type="button" className="reb-mini-btn" onClick={onRestoreDrive}>
                ⟳ {pickText(UI_TEXT.driveRestore, locale)}
              </button>
            </div>
            {driveStatus && <div className="drive-mini-status">{driveStatus}</div>}
          </div>
        </aside>
      </div>

      {/* BOTTOM CENTER: Heroic DEPLOY CTA */}
      <footer className="menu-bottom-cta">
        <button
          type="button"
          disabled={!canDeploy}
          className="deploy-hero-btn"
          onClick={onDeploy}
          data-testid="menu-deploy-btn"
        >
          <span className="deploy-btn-icon">⚔</span>
          <span>{pickText(UI_TEXT.deployBtn, locale)}</span>
        </button>
      </footer>
    </div>
  );
};
