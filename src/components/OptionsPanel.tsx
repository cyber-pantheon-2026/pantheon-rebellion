import React, { useEffect, useState } from 'react';
import { CONTROL_GUIDE_ROWS, pickText, UI_TEXT } from '../data/gameData';
import type { GameSettings, GraphicsQuality, Locale } from '../types/game';

interface OptionsPanelProps {
  locale: Locale;
  settings: GameSettings;
  onChangeLocale: (loc: Locale) => void;
  onChangeSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

const LOCALES: Locale[] = ['zh-TW', 'en', 'ja'];
const QUALITIES: GraphicsQuality[] = ['low', 'medium', 'high'];
const ROW_COUNT = 8;

export const OptionsPanel: React.FC<OptionsPanelProps> = ({
  locale,
  settings,
  onChangeLocale,
  onChangeSettings,
  onClose,
}) => {
  const [focusIdx, setFocusIdx] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        setFocusIdx((i) => (i + ROW_COUNT - 1) % ROW_COUNT);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        setFocusIdx((i) => (i + 1) % ROW_COUNT);
      } else if (
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'KeyA' ||
        e.code === 'KeyD'
      ) {
        e.preventDefault();
        const dir = e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : -1;
        if (focusIdx === 0) onChangeSettings({ showTutorials: !settings.showTutorials });
        else if (focusIdx === 1) onChangeSettings({ invertCameraX: !settings.invertCameraX });
        else if (focusIdx === 2) onChangeSettings({ invertCameraY: !settings.invertCameraY });
        else if (focusIdx === 3) {
          const next = Math.round(Math.max(0.7, Math.min(1.45, settings.gamma + dir * 0.05)) * 100) / 100;
          onChangeSettings({ gamma: next });
        } else if (focusIdx === 4) {
          const next = Math.round(Math.max(0, Math.min(1, settings.bgmVolume + dir * 0.05)) * 100) / 100;
          onChangeSettings({ bgmVolume: next });
        } else if (focusIdx === 5) {
          const next = Math.round(Math.max(0, Math.min(1, settings.sfxVolume + dir * 0.05)) * 100) / 100;
          onChangeSettings({ sfxVolume: next });
        } else if (focusIdx === 6) {
          const curIdx = QUALITIES.indexOf(settings.quality ?? 'medium');
          onChangeSettings({ quality: QUALITIES[(curIdx + dir + QUALITIES.length) % QUALITIES.length] });
        } else if (focusIdx === 7) {
          const curIdx = LOCALES.indexOf(locale);
          onChangeLocale(LOCALES[(curIdx + dir + LOCALES.length) % LOCALES.length]);
        }
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (focusIdx === 0) onChangeSettings({ showTutorials: !settings.showTutorials });
        else if (focusIdx === 1) onChangeSettings({ invertCameraX: !settings.invertCameraX });
        else if (focusIdx === 2) onChangeSettings({ invertCameraY: !settings.invertCameraY });
        else if (focusIdx === 6) {
          const curIdx = QUALITIES.indexOf(settings.quality ?? 'medium');
          onChangeSettings({ quality: QUALITIES[(curIdx + 1) % QUALITIES.length] });
        } else if (focusIdx === 7) {
          const curIdx = LOCALES.indexOf(locale);
          onChangeLocale(LOCALES[(curIdx + 1) % LOCALES.length]);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [focusIdx, locale, onChangeLocale, onChangeSettings, onClose, settings]);

  return (
    <div className="dmc-modal-backdrop" data-testid="options-panel">
      <div className="dmc-options-shell">
        <header className="dmc-options-header">
          <div>
            <span className="dmc-kicker">SYSTEM CONFIGURATION</span>
            <h2>{pickText(UI_TEXT.optionsTitle, locale)}</h2>
          </div>
          <button
            type="button"
            className="reb-btn reb-btn-ghost"
            onClick={onClose}
            data-testid="options-close-btn"
          >
            ESC · {pickText(UI_TEXT.btnBack, locale)}
          </button>
        </header>

        <div className="dmc-options-grid">
          {/* LEFT COLUMN: Toggles, Sliders & Language */}
          <div className="dmc-options-col">
            <div
              className={`dmc-opt-row ${focusIdx === 0 ? 'kbd-focus' : ''}`}
              onMouseEnter={() => setFocusIdx(0)}
            >
              <span>{pickText(UI_TEXT.optShowTutorials, locale)}</span>
              <button
                type="button"
                className={`dmc-toggle-btn ${settings.showTutorials ? 'on' : ''}`}
                onClick={() => onChangeSettings({ showTutorials: !settings.showTutorials })}
                data-testid="opt-toggle-tutorials"
              >
                {settings.showTutorials
                  ? pickText(UI_TEXT.optOn, locale)
                  : pickText(UI_TEXT.optOff, locale)}
              </button>
            </div>

            <div
              className={`dmc-opt-row ${focusIdx === 1 ? 'kbd-focus' : ''}`}
              onMouseEnter={() => setFocusIdx(1)}
            >
              <span>{pickText(UI_TEXT.optInvertCamX, locale)}</span>
              <button
                type="button"
                className={`dmc-toggle-btn ${settings.invertCameraX ? 'on' : ''}`}
                onClick={() => onChangeSettings({ invertCameraX: !settings.invertCameraX })}
                data-testid="opt-toggle-invert-x"
              >
                {settings.invertCameraX
                  ? pickText(UI_TEXT.optOn, locale)
                  : pickText(UI_TEXT.optOff, locale)}
              </button>
            </div>

            <div
              className={`dmc-opt-row ${focusIdx === 2 ? 'kbd-focus' : ''}`}
              onMouseEnter={() => setFocusIdx(2)}
            >
              <span>{pickText(UI_TEXT.optInvertCamY, locale)}</span>
              <button
                type="button"
                className={`dmc-toggle-btn ${settings.invertCameraY ? 'on' : ''}`}
                onClick={() => onChangeSettings({ invertCameraY: !settings.invertCameraY })}
                data-testid="opt-toggle-invert-y"
              >
                {settings.invertCameraY
                  ? pickText(UI_TEXT.optOn, locale)
                  : pickText(UI_TEXT.optOff, locale)}
              </button>
            </div>

            <label
              className={`dmc-opt-slider ${focusIdx === 3 ? 'kbd-focus' : ''}`}
              onMouseEnter={() => setFocusIdx(3)}
            >
              <div className="dmc-opt-slider-head">
                <span>{pickText(UI_TEXT.optGamma, locale)}</span>
                <strong>{Math.round(settings.gamma * 100)}%</strong>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.45}
                step={0.05}
                value={settings.gamma}
                onChange={(e) => onChangeSettings({ gamma: parseFloat(e.target.value) })}
                data-testid="opt-slider-gamma"
              />
            </label>

            <label
              className={`dmc-opt-slider ${focusIdx === 4 ? 'kbd-focus' : ''}`}
              onMouseEnter={() => setFocusIdx(4)}
            >
              <div className="dmc-opt-slider-head">
                <span>{pickText(UI_TEXT.optBgmVol, locale)}</span>
                <strong>{Math.round(settings.bgmVolume * 100)}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.bgmVolume}
                onChange={(e) => onChangeSettings({ bgmVolume: parseFloat(e.target.value) })}
                data-testid="opt-slider-bgm"
              />
            </label>

            <label
              className={`dmc-opt-slider ${focusIdx === 5 ? 'kbd-focus' : ''}`}
              onMouseEnter={() => setFocusIdx(5)}
            >
              <div className="dmc-opt-slider-head">
                <span>{pickText(UI_TEXT.optSfxVol, locale)}</span>
                <strong>{Math.round(settings.sfxVolume * 100)}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.sfxVolume}
                onChange={(e) => onChangeSettings({ sfxVolume: parseFloat(e.target.value) })}
                data-testid="opt-slider-sfx"
              />
            </label>

            <div
              className={`dmc-opt-row ${focusIdx === 6 ? 'kbd-focus' : ''}`}
              onMouseEnter={() => setFocusIdx(6)}
            >
              <span>{pickText(UI_TEXT.optQuality, locale)}</span>
              <div className="locale-group">
                {QUALITIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className={`loc-btn ${(settings.quality ?? 'medium') === q ? 'active' : ''}`}
                    onClick={() => onChangeSettings({ quality: q })}
                    data-testid={`opt-quality-${q}`}
                  >
                    {q.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div
              className={`dmc-opt-row ${focusIdx === 7 ? 'kbd-focus' : ''}`}
              onMouseEnter={() => setFocusIdx(7)}
            >
              <span>{pickText(UI_TEXT.optLanguage, locale)}</span>
              <div className="locale-group">
                {LOCALES.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    className={`loc-btn ${locale === loc ? 'active' : ''}`}
                    onClick={() => onChangeLocale(loc)}
                    data-testid={`opt-locale-${loc}`}
                  >
                    {loc === 'zh-TW' ? '繁體中文' : loc === 'en' ? 'English' : '日本語'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Controls Cheat-Sheet */}
          <div className="dmc-options-col controls-card">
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
  );
};
