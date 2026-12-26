import React from 'react';
import { CONTROL_GUIDE_ROWS, pickText, UI_TEXT } from '../data/gameData';
import type { GameSettings, Locale } from '../types/game';

interface OptionsPanelProps {
  locale: Locale;
  settings: GameSettings;
  onChangeLocale: (loc: Locale) => void;
  onChangeSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

export const OptionsPanel: React.FC<OptionsPanelProps> = ({
  locale,
  settings,
  onChangeLocale,
  onChangeSettings,
  onClose,
}) => {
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
            ✕ {pickText(UI_TEXT.btnBack, locale)}
          </button>
        </header>

        <div className="dmc-options-grid">
          {/* LEFT COLUMN: Toggles, Sliders & Language */}
          <div className="dmc-options-col">
            <div className="dmc-opt-row">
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

            <div className="dmc-opt-row">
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

            <div className="dmc-opt-row">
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

            <label className="dmc-opt-slider">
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

            <label className="dmc-opt-slider">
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

            <label className="dmc-opt-slider">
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

            <div className="dmc-opt-row">
              <span>{pickText(UI_TEXT.optLanguage, locale)}</span>
              <div className="locale-group">
                {(['zh-TW', 'en', 'ja'] as Locale[]).map((loc) => (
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
