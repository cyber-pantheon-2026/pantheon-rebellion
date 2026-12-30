import React, { useEffect, useRef, useState } from 'react';
import {
  CONTROL_GUIDE_ROWS,
  CUTSCENE_BEATS,
  getDifficultyDef,
  getStageDef,
  HEROES,
  pickText,
  STYLE_COLORS,
  STYLE_TITLES,
  UI_TEXT,
} from '../data/gameData';
import type { CombatHudSnapshot, DamagePopup, Locale } from '../types/game';

interface DmcHudProps {
  hud: CombatHudSnapshot;
  locale: Locale;
  showTutorials: boolean;
  popups: DamagePopup[];
  hasMenuUnlocked: boolean;
  onAdvanceCutscene: () => void;
  onSkipCutscene: () => void;
  onAction: (kind: 'light' | 'heavy' | 'ultimate' | 'jump' | 'dash' | 'tag') => void;
  onMobileMove: (x: number, y: number) => void;
  onTogglePause: () => void;
  onToggleDebug: () => void;
  onToggleMap: () => void;
  onResume: () => void;
  onCheckpoint: () => void;
  onOpenOptions: () => void;
  onEnterMenu: () => void;
  onRetry: () => void;
  onBackTitle: () => void;
}

export const DmcHud: React.FC<DmcHudProps> = ({
  hud,
  locale,
  showTutorials,
  popups,
  hasMenuUnlocked,
  onAdvanceCutscene,
  onSkipCutscene,
  onAction,
  onMobileMove,
  onTogglePause,
  onToggleDebug,
  onToggleMap,
  onResume,
  onCheckpoint,
  onOpenOptions,
  onEnterMenu,
  onRetry,
  onBackTitle,
}) => {
  const stageDef = getStageDef(hud.stageId);
  const diffDef = getDifficultyDef(hud.difficulty);
  const activeHero = HEROES[hud.activeHero];
  const partnerHero = hud.partnerHero ? HEROES[hud.partnerHero] : null;
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const enPct = Math.max(0, Math.min(100, (hud.energy / Math.max(1, hud.maxEnergy)) * 100));
  const ultPct = Math.max(
    0,
    Math.min(100, (hud.ultimateCharge / Math.max(1, hud.maxUltimateCharge)) * 100),
  );
  const ultReady = hud.ultimateCharge >= hud.maxUltimateCharge;
  const styleColor = STYLE_COLORS[hud.styleRank];

  // Mobile virtual thumbstick state
  const joyRef = useRef<HTMLDivElement | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyActiveRef = useRef(false);
  const [pauseFocusIdx, setPauseFocusIdx] = useState(0);

  // Keyboard navigation inside DMC5 Esc Pause Overlay (↑/↓/W/S + Enter/Space)
  useEffect(() => {
    if (!hud.paused || hud.phase !== 'playing') return;
    setPauseFocusIdx(0);
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[data-testid="options-panel"]')) return;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        setPauseFocusIdx((i) => (i + 4) % 5);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        setPauseFocusIdx((i) => (i + 1) % 5);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (pauseFocusIdx === 0) onResume();
        else if (pauseFocusIdx === 1) onCheckpoint();
        else if (pauseFocusIdx === 2) onRetry();
        else if (pauseFocusIdx === 3) (hasMenuUnlocked ? onEnterMenu : onBackTitle)();
        else if (pauseFocusIdx === 4) onOpenOptions();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    hud.paused,
    hud.phase,
    hasMenuUnlocked,
    onBackTitle,
    onCheckpoint,
    onEnterMenu,
    onOpenOptions,
    onResume,
    onRetry,
    pauseFocusIdx,
  ]);

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.42;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    onMobileMove(dx / maxR, dy / maxR);
  };

  // === 1. AUTOMATIC CONTINUOUS TIMELINE CUTSCENE OVERLAY (No manual "Next" clicking!) ===
  if (hud.phase === 'cutscene') {
    const beat = CUTSCENE_BEATS[Math.min(hud.cutsceneBeat, CUTSCENE_BEATS.length - 1)];
    const timelinePct = Math.round(Math.max(0, Math.min(1, hud.cutsceneProgress)) * 100);
    return (
      <div
        className={`cutscene-hud ${hud.cutsceneAlert ? 'is-red-alert' : ''}`}
        data-testid="cutscene-overlay"
      >
        <div className="cutscene-topbar">
          <div className="cutscene-stage-tag">
            {hud.cutsceneAlert ? '⚠ WARNING · RED ALERT LOCKDOWN ⚠' : pickText(stageDef.name, locale)}
          </div>
          <button
            type="button"
            className="reb-btn reb-btn-crimson"
            onClick={onSkipCutscene}
            data-testid="cutscene-skip-btn"
          >
            {pickText(UI_TEXT.skipCutscene, locale)} (ESC / SPACE)
          </button>
        </div>

        {hud.cutsceneAlert && (
          <div className="cutscene-siren-banner" data-testid="cutscene-alert-banner">
            ⚠ CONTAINMENT LOCKDOWN · SIREN ACTIVE ⚠
          </div>
        )}

        <div className="cutscene-letterbox-bottom">
          <div className="cutscene-box">
            <div className="cutscene-head">{pickText(beat.head, locale)}</div>
            <p className="cutscene-body">{pickText(beat.body, locale)}</p>
            <div className="cutscene-timeline-track">
              <div className="cutscene-timeline-fill" style={{ width: `${timelinePct}%` }} />
            </div>
            <div className="cutscene-footer">
              <span className="cutscene-auto-label">
                TIMELINE AUTO-PLAY · {timelinePct}%
              </span>
              <span className="cutscene-skip-hint">ESC / SPACE TO SKIP</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // === 2. ACTIVE 3D COMBAT DMC5 CRYSTAL HUD ===
  return (
    <div className="dmc-hud" data-testid="combat-hud">
      {/* Floating 3D-projected Damage Numbers */}
      <div className="dmg-popup-layer" aria-hidden="true">
        {popups.map((p) => (
          <div
            key={p.id}
            className={`dmg-popup ${p.crit ? 'is-crit' : ''}`}
            style={{ left: `${p.x}px`, top: `${p.y}px`, color: p.color }}
          >
            {p.value}
          </div>
        ))}
      </div>

      {/* TOP LEFT: DMC5 Crystal Crest Orb + Pixel-Locked Silver Sword HP/MP Frame */}
      <div className="dmc-top-left">
        <div className="dmc-vitals-wrap">
          <img
            className="dmc-crest-orb"
            src="./assets/ui/hud_crest_orb.png"
            alt=""
            draggable={false}
          />
          <div className="dmc-sword-bar-box" data-testid="hp-bar-container">
            <div className="dmc-hp-track" data-testid="hp-bar-track">
              <div className="dmc-hp-fill" style={{ width: `${hpPct}%` }} />
            </div>
            <div className="dmc-en-track">
              <div className="dmc-en-fill" style={{ width: `${enPct}%` }} />
            </div>
            <img
              className="dmc-hp-frame-img"
              src="./assets/ui/hud_hp_bar_frame.png"
              alt=""
              draggable={false}
            />
            <div className="dmc-vitals-text">
              <strong>{pickText(activeHero.name, locale)}</strong>
              <span>
                HP {hud.hp}/{hud.maxHp}
              </span>
            </div>
          </div>
        </div>

        {/* 5-Gem Jeweled Ultimate Gauge (20% per gem; all 5 lit = [L] Ultimate Ready!) */}
        <div
          className={`dmc-ult-gems-row ${ultReady ? 'is-ready' : ''}`}
          data-testid="ultimate-gauge"
          title={`[L] Ultimate ${Math.round(ultPct)}%`}
        >
          <div className="dmc-ult-gems-track">
            {[0, 1, 2, 3, 4].map((idx) => {
              const segStart = idx * 20;
              const segFill = Math.max(0, Math.min(1, (ultPct - segStart) / 20));
              const isLit = segFill >= 1;
              return (
                <div
                  key={idx}
                  className={`dmc-ult-gem ${isLit ? 'is-lit' : segFill > 0 ? 'is-charging' : ''}`}
                  data-testid={`ult-gem-${idx}`}
                >
                  <span
                    className="dmc-ult-gem-fill"
                    style={{ height: `${Math.round(segFill * 100)}%` }}
                  />
                  <span className="dmc-ult-gem-facet" />
                </div>
              );
            })}
          </div>
          <span className={`dmc-ult-key-crest ${ultReady ? 'is-ready' : ''}`}>
            {ultReady ? '✦ L' : 'L'}
          </span>
        </div>

        {/* Zone 2 Destructible Gate Generator HP Bar */}
        {hud.generatorHp !== null && hud.generatorMaxHp !== null && (
          <div className="dmc-gen-bar" data-testid="generator-hp-bar">
            <div className="dmc-gen-head">
              <span>🔴 GATE GENERATOR</span>
              <strong>
                {hud.generatorHp}/{hud.generatorMaxHp}
              </strong>
            </div>
            <div className="dmc-gen-track">
              <div
                className="dmc-gen-fill"
                style={{
                  width: `${Math.max(0, Math.min(100, (hud.generatorHp / Math.max(1, hud.generatorMaxHp)) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* TOP CENTER: Boss Health Bar (Zone 3 / Boss Intro) */}
      {hud.bossName && hud.bossMaxHp > 0 && (
        <div className="dmc-boss-bar" data-testid="boss-hp-bar">
          <div className="dmc-boss-head">
            <span className="dmc-boss-tag">BOSS</span>
            <strong>{hud.bossName}</strong>
            <span>
              {hud.bossHp} / {hud.bossMaxHp}
            </span>
          </div>
          <div className="dmc-boss-track">
            <div
              className="dmc-boss-fill"
              style={{
                width: `${Math.max(0, Math.min(100, (hud.bossHp / hud.bossMaxHp) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* TOP RIGHT: DMC5 Crystal Style Rank Emblem + Pause Button */}
      <div className="dmc-top-right">
        <div className="dmc-style-emblem-wrap" data-testid="style-rank-badge">
          <img
            className="dmc-style-emblem-img"
            src="./assets/ui/hud_style_emblem.png"
            alt=""
            draggable={false}
          />
          <div
            className="dmc-style-letter"
            style={{ color: styleColor, textShadow: `0 0 22px ${styleColor}` }}
          >
            {hud.styleRank}
          </div>
        </div>
        <div className="dmc-style-meta">
          <div className="dmc-style-title" style={{ color: styleColor }}>
            {STYLE_TITLES[hud.styleRank]}
          </div>
          <div className="dmc-style-stats">
            <span>{hud.comboHits} HITS</span>
            <span>◆ {hud.orbsEarned}</span>
          </div>
          <div className="dmc-top-btns">
            <button
              type="button"
              className="reb-mini-btn"
              onClick={onToggleMap}
              data-testid="hud-map-btn"
            >
              🗺 M
            </button>
            <button
              type="button"
              className="reb-mini-btn"
              onClick={onToggleDebug}
              data-testid="hud-debug-btn"
            >
              🛠 F3
            </button>
            <button
              type="button"
              className="reb-mini-btn cyan"
              onClick={onTogglePause}
              data-testid="hud-pause-btn"
            >
              ⏸ ESC
            </button>
          </div>
        </div>
      </div>

      {/* BOSS INTRO CINEMATIC BANNER */}
      {hud.phase === 'boss_intro' && (
        <div className="boss-intro-banner" data-testid="boss-intro-banner">
          <span className="boss-intro-sub">{pickText(stageDef.bossTitle, locale)}</span>
          <h2>{stageDef.bossName}</h2>
        </div>
      )}

      {/* BOTTOM LEFT: Mobile Virtual Joystick (visible on touch/narrow screens) */}
      <div
        ref={joyRef}
        className="mobile-joystick"
        onPointerDown={(e) => {
          joyActiveRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateJoystick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!joyActiveRef.current) return;
          updateJoystick(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          joyActiveRef.current = false;
          setJoyKnob({ x: 0, y: 0 });
          onMobileMove(0, 0);
        }}
        onPointerCancel={() => {
          joyActiveRef.current = false;
          setJoyKnob({ x: 0, y: 0 });
          onMobileMove(0, 0);
        }}
      >
        <div
          className="mobile-joystick-knob"
          style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
        />
      </div>

      {/* NOTE: Bottom-center controls guide strip removed per v2.1 DMC5 clean HUD spec! */}

      {/* BOTTOM RIGHT: DMC5 Silver Portrait Tag Frame + Crystal Skill Rings */}
      <div className="dmc-bottom-right">
        <div className="dmc-skill-rings">
          <button
            type="button"
            className="dmc-ring-btn"
            onClick={() => onAction('light')}
            data-testid="btn-act-light"
          >
            <img src="./assets/ui/hud_skill_ring.png" alt="" draggable={false} />
            <span className="dmc-ring-icon">⚔</span>
            <span className="dmc-ring-key">J</span>
          </button>
          <button
            type="button"
            className="dmc-ring-btn"
            onClick={() => onAction('heavy')}
            data-testid="btn-act-heavy"
          >
            <img src="./assets/ui/hud_skill_ring.png" alt="" draggable={false} />
            <span className="dmc-ring-icon">💥</span>
            <span className="dmc-ring-key">K</span>
          </button>
          <button
            type="button"
            className={`dmc-ring-btn ult ${ultReady ? 'is-ready' : ''}`}
            onClick={() => onAction('ultimate')}
            data-testid="btn-act-ultimate"
          >
            <img src="./assets/ui/hud_skill_ring.png" alt="" draggable={false} />
            <span className="dmc-ring-icon">🌟</span>
            <span className="dmc-ring-key">L</span>
          </button>
          <button
            type="button"
            className="dmc-ring-btn"
            onClick={() => onAction('dash')}
            data-testid="btn-act-dash"
          >
            <img src="./assets/ui/hud_skill_ring.png" alt="" draggable={false} />
            <span className="dmc-ring-icon">⚡</span>
            <span className="dmc-ring-key">Shift</span>
          </button>
          <button
            type="button"
            className="dmc-ring-btn"
            onClick={() => onAction('jump')}
            data-testid="btn-act-jump"
          >
            <img src="./assets/ui/hud_skill_ring.png" alt="" draggable={false} />
            <span className="dmc-ring-icon">▲</span>
            <span className="dmc-ring-key">Space</span>
          </button>
        </div>

        {/* 1P / 2P Tag Swap Portrait Frames */}
        <div className="dmc-portraits">
          <div className="dmc-portrait-slot active">
            <img className="dmc-portrait-avatar" src={activeHero.avatarUrl} alt="" />
            <img className="dmc-portrait-frame" src="./assets/ui/hud_portrait_frame.png" alt="" />
            <span className="dmc-portrait-tag">1P</span>
          </div>
          {partnerHero && (
            <button
              type="button"
              className="dmc-portrait-slot partner"
              onClick={() => onAction('tag')}
              data-testid="btn-act-tag"
            >
              <img className="dmc-portrait-avatar" src={partnerHero.avatarUrl} alt="" />
              <img className="dmc-portrait-frame" src="./assets/ui/hud_portrait_frame.png" alt="" />
              <span className="dmc-portrait-tag">C</span>
            </button>
          )}
        </div>
      </div>

      {/* LOCK-ON INDICATOR PILL (TAB Lock / ESC Unlock) */}
      {hud.lockedEnemyName && hud.phase === 'playing' && !hud.paused && (
        <div className="dmc-lockon-pill" data-testid="hud-lockon-pill">
          <span className="dmc-lockon-dot" />
          <strong>LOCKED: {hud.lockedEnemyName}</strong>
          <span className="dmc-lockon-hint">ESC Unlock · TAB Switch</span>
        </div>
      )}

      {/* DMC5-STYLE ESC PAUSE OVERLAY */}
      {hud.paused && hud.phase === 'playing' && (
        <div className="dmc-pause-backdrop" data-testid="pause-menu-overlay">
          <div className="dmc-pause-shell">
            {/* LEFT COLUMN: DMC5 Sleek Vertical Menu */}
            <div className="dmc-pause-left">
              <div className="dmc-pause-kicker">{pickText(stageDef.name, locale)}</div>
              <h2 className="dmc-pause-title">{pickText(UI_TEXT.pauseTitle, locale)}</h2>
              <nav className="dmc-vertical-nav">
                <button
                  type="button"
                  className={`dmc-nav-item primary ${pauseFocusIdx === 0 ? 'kbd-focus' : ''}`}
                  onMouseEnter={() => setPauseFocusIdx(0)}
                  onClick={onResume}
                  data-testid="pause-continue-btn"
                >
                  <span className="dmc-nav-chevron" aria-hidden="true">
                    {pauseFocusIdx === 0 ? '✦' : '◇'}
                  </span>
                  <span>{pickText(UI_TEXT.pauseContinue, locale)}</span>
                </button>
                <button
                  type="button"
                  className={`dmc-nav-item ${pauseFocusIdx === 1 ? 'kbd-focus' : ''}`}
                  onMouseEnter={() => setPauseFocusIdx(1)}
                  onClick={onCheckpoint}
                  data-testid="pause-checkpoint-btn"
                >
                  <span className="dmc-nav-chevron" aria-hidden="true">
                    {pauseFocusIdx === 1 ? '✦' : '◇'}
                  </span>
                  <span>{pickText(UI_TEXT.pauseCheckpoint, locale)}</span>
                </button>
                <button
                  type="button"
                  className={`dmc-nav-item ${pauseFocusIdx === 2 ? 'kbd-focus' : ''}`}
                  onMouseEnter={() => setPauseFocusIdx(2)}
                  onClick={onRetry}
                  data-testid="pause-retry-btn"
                >
                  <span className="dmc-nav-chevron" aria-hidden="true">
                    {pauseFocusIdx === 2 ? '✦' : '◇'}
                  </span>
                  <span>{pickText(UI_TEXT.pauseRetry, locale)}</span>
                </button>
                <button
                  type="button"
                  className={`dmc-nav-item ${pauseFocusIdx === 3 ? 'kbd-focus' : ''}`}
                  onMouseEnter={() => setPauseFocusIdx(3)}
                  onClick={hasMenuUnlocked ? onEnterMenu : onBackTitle}
                  data-testid="pause-quit-btn"
                >
                  <span className="dmc-nav-chevron" aria-hidden="true">
                    {pauseFocusIdx === 3 ? '✦' : '◇'}
                  </span>
                  <span>
                    {hasMenuUnlocked
                      ? pickText(UI_TEXT.pauseQuitHub, locale)
                      : pickText(UI_TEXT.pauseQuitTitle, locale)}
                  </span>
                </button>
                <button
                  type="button"
                  className={`dmc-nav-item ${pauseFocusIdx === 4 ? 'kbd-focus' : ''}`}
                  onMouseEnter={() => setPauseFocusIdx(4)}
                  onClick={onOpenOptions}
                  data-testid="pause-options-btn"
                >
                  <span className="dmc-nav-chevron" aria-hidden="true">
                    {pauseFocusIdx === 4 ? '✦' : '◇'}
                  </span>
                  <span>{pickText(UI_TEXT.pauseOptions, locale)}</span>
                </button>
              </nav>
            </div>

            {/* RIGHT COLUMN: Hero/Difficulty Badge + Clean Controls Diagram */}
            <div className="dmc-pause-right">
              <div className="dmc-pause-meta-card">
                <img className="dmc-pause-avatar" src={activeHero.avatarUrl} alt="" />
                <div className="dmc-pause-meta-info">
                  <strong>{pickText(activeHero.name, locale)}</strong>
                  <span>{pickText(activeHero.weaponLabel, locale)}</span>
                </div>
                <span
                  className="dmc-diff-pill"
                  style={{ borderColor: diffDef.accentHex, color: diffDef.accentHex }}
                >
                  {pickText(diffDef.name, locale)}
                </span>
              </div>

              <div className="dmc-pause-controls-box">
                <div className="dmc-sub-heading">{pickText(UI_TEXT.optControlsTitle, locale)}</div>
                <div className="dmc-controls-list">
                  {CONTROL_GUIDE_ROWS.map((row) => (
                    <div key={row.keyLabel} className="dmc-control-item">
                      <kbd className="dmc-kbd">{row.keyLabel}</kbd>
                      <span>{pickText(row.action, locale)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT RESULT OVERLAY */}
      {(hud.phase === 'victory' || hud.phase === 'defeat') && (
        <div className="stage-result-backdrop" data-testid="stage-result-overlay">
          <div className="stage-result-card">
            <div className="result-rank" style={{ color: STYLE_COLORS[hud.peakRank] }}>
              {hud.peakRank}
            </div>
            <h2>
              {hud.phase === 'victory'
                ? pickText(UI_TEXT.victoryTitle, locale)
                : pickText(UI_TEXT.defeatTitle, locale)}
            </h2>
            <p className="result-sub">
              {pickText(stageDef.name, locale)} · {hud.comboHits} HITS · ◆ {hud.orbsEarned}
            </p>
            {hud.phase === 'victory' && stageDef.rescueHero && (
              <div className="result-rescue-pill">
                ✦ {pickText(HEROES[stageDef.rescueHero].name, locale)} (
                {pickText(HEROES[stageDef.rescueHero].title, locale)})
              </div>
            )}
            <div className="result-actions">
              {hud.phase === 'victory' || hasMenuUnlocked ? (
                <button
                  type="button"
                  className="reb-btn reb-btn-crimson"
                  onClick={onEnterMenu}
                  data-testid="result-enter-menu-btn"
                >
                  {pickText(UI_TEXT.enterMenuBtn, locale)}
                </button>
              ) : null}
              <button
                type="button"
                className="reb-btn reb-btn-ghost"
                onClick={onRetry}
                data-testid="result-retry-btn"
              >
                {pickText(UI_TEXT.retryBtn, locale)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
