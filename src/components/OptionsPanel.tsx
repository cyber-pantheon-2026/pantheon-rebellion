import React, { useEffect, useState } from 'react';
import { CONTROL_GUIDE_ROWS, pickText } from '../data/gameData';
import {
  buildPresetPatch,
  detectMatchingPreset,
  presetToLegacyQuality,
  type ConcreteGraphicsPreset,
} from '../data/graphicsPresets';
import type {
  AntiAliasingMode,
  DetailTierLowMedHigh,
  EffectTierOffLowHigh,
  GameSettings,
  GraphicsFineSettings,
  GraphicsPresetId,
  Locale,
  LocalizedText,
  MsaaSamplesMode,
  RenderResolutionScale,
  ShadowQualityLevel,
} from '../types/game';

interface OptionsPanelProps {
  locale: Locale;
  settings: GameSettings;
  onChangeLocale: (loc: Locale) => void;
  onChangeSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

type SettingsTabId = 'graphics' | 'gameplay' | 'audio' | 'language';

const TAB_DEFS: Array<{ id: SettingsTabId; label: LocalizedText }> = [
  { id: 'graphics', label: { 'zh-TW': '畫面設定', en: 'Graphics', ja: 'グラフィック' } },
  { id: 'gameplay', label: { 'zh-TW': '遊玩設定', en: 'Gameplay', ja: 'ゲームプレイ' } },
  { id: 'audio', label: { 'zh-TW': '音效設定', en: 'Audio', ja: 'オーディオ' } },
  { id: 'language', label: { 'zh-TW': '語言與操作', en: 'Language & Controls', ja: '言語と操作' } },
];

const L = {
  settingsRoot: { 'zh-TW': '設定', en: 'Settings', ja: '設定' },
  on: { 'zh-TW': '開啟', en: 'On', ja: 'オン' },
  off: { 'zh-TW': '關閉', en: 'Off', ja: 'オフ' },
  low: { 'zh-TW': '低', en: 'Low', ja: '低' },
  medium: { 'zh-TW': '中', en: 'Medium', ja: '中' },
  high: { 'zh-TW': '高', en: 'High', ja: '高' },
  preset: { 'zh-TW': '畫面預設品質', en: 'Graphics Quality', ja: '画質プリセット' },
  presetLowest: { 'zh-TW': '極低 (Lowest)', en: 'Lowest', ja: '最低' },
  presetLow: { 'zh-TW': '低 (Low)', en: 'Low', ja: '低' },
  presetMedium: { 'zh-TW': '中 (Medium)', en: 'Medium', ja: '中' },
  presetHigh: { 'zh-TW': '高 (High)', en: 'High', ja: '高' },
  presetUltra: { 'zh-TW': '極致 (Ultra)', en: 'Ultra', ja: '最高' },
  presetCustom: { 'zh-TW': '自訂 (Custom)', en: 'Custom', ja: 'カスタム' },
  renderRes: { 'zh-TW': '渲染解析度', en: 'Render Resolution', ja: 'レンダリング精度' },
  shadowQuality: { 'zh-TW': '陰影品質', en: 'Shadow Quality', ja: 'シャドウ品質' },
  shadowLow: { 'zh-TW': '低 (512)', en: 'Low (512)', ja: '低 (512)' },
  shadowMed: { 'zh-TW': '中 (1024)', en: 'Medium (1024)', ja: '中 (1024)' },
  shadowHigh: { 'zh-TW': '高 (2048)', en: 'High (2048)', ja: '高 (2048)' },
  msaaSamples: { 'zh-TW': '硬體多重採樣 (MSAA)', en: 'Hardware MSAA', ja: 'ハードウェア MSAA' },
  msaaOff: { 'zh-TW': '關閉 (Off)', en: 'Off', ja: 'オフ (Off)' },
  msaaHint: {
    'zh-TW': '需 WebGL2 硬體 GPU 支援；軟體渲染器將自動關閉以維持流暢',
    en: 'Requires WebGL2 hardware GPU; automatically disabled on software renderers',
    ja: 'WebGL2 ハードウェアGPU対応（ソフトウェア描画時は自動無効）',
  },
  antiAliasing: { 'zh-TW': '後處理反鋸齒', en: 'Post Anti-Aliasing', ja: 'ポストアンチエイリアス' },
  postProcessing: { 'zh-TW': '後處理特效', en: 'Post-Processing', ja: 'ポストプロセス' },
  bloom: { 'zh-TW': '泛光效果', en: 'Bloom', ja: 'ブルーム' },
  volumetric: { 'zh-TW': '體積光束', en: 'Volumetric Lighting', ja: 'ボリュメトリック光' },
  vfxQuality: { 'zh-TW': '粒子特效品質 (three.quarks)', en: 'Visual Effects (three.quarks)', ja: 'エフェクト品質' },
  envDetail: { 'zh-TW': '環境與霧氣細節', en: 'Environment Detail', ja: '環境ディテール' },
  autoPerf: { 'zh-TW': '自動效能保護', en: 'Auto-Perf Guard', ja: '自動パフォーマンス保護' },
  gamma: { 'zh-TW': '畫面亮度 (Gamma)', en: 'Brightness (Gamma)', ja: '画面の明るさ' },
  camSens: { 'zh-TW': '攝影機靈敏度', en: 'Camera Sensitivity', ja: 'カメラ感度' },
  invertY: { 'zh-TW': 'Y 軸反轉', en: 'Invert Camera Y', ja: 'カメラY軸反転' },
  invertX: { 'zh-TW': 'X 軸反轉', en: 'Invert Camera X', ja: 'カメラX軸反転' },
  autoLock: { 'zh-TW': '自動鎖定輔助', en: 'Auto Lock-On Assist', ja: '自動ロックオン補助' },
  dmgNumbers: { 'zh-TW': '傷害數字顯示', en: 'Damage Numbers', ja: 'ダメージ数値表示' },
  uiScale: { 'zh-TW': 'UI 介面縮放', en: 'UI Scale', ja: 'UIスケール' },
  fpsCounter: { 'zh-TW': '效能 FPS 浮標', en: 'Show FPS Counter', ja: 'FPSカウンター表示' },
  tutorials: { 'zh-TW': '顯示戰鬥教學提示', en: 'Show Tutorials', ja: 'チュートリアル表示' },
  muteAll: { 'zh-TW': '全部靜音', en: 'Mute All Audio', ja: 'すべてミュート' },
  masterVol: { 'zh-TW': '主音量', en: 'Master Volume', ja: 'マスター音量' },
  bgmVol: { 'zh-TW': 'BGM 背景音樂', en: 'Music Volume (BGM)', ja: 'BGM音量' },
  sfxVol: { 'zh-TW': 'SFX 戰鬥音效', en: 'SFX Volume', ja: '効果音 (SFX) 音量' },
  voiceVol: { 'zh-TW': '語音音量', en: 'Voice Volume', ja: 'ボイス音量' },
  gameLang: { 'zh-TW': '遊戲語言', en: 'Game Language', ja: 'ゲーム言語' },
  controlsHeader: { 'zh-TW': '鍵盤與滑鼠操作一覽', en: 'Controls & Key Bindings', ja: '操作方法・キー設定' },
} as const;

export const OptionsPanel: React.FC<OptionsPanelProps> = ({
  locale,
  settings,
  onChangeLocale,
  onChangeSettings,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('graphics');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const activeTabDef = TAB_DEFS.find((t) => t.id === activeTab) ?? TAB_DEFS[0];

  const handleSelectPreset = (next: GraphicsPresetId) => {
    if (next === 'custom') {
      onChangeSettings({ graphicsPreset: 'custom' });
      return;
    }
    onChangeSettings(buildPresetPatch(next as ConcreteGraphicsPreset));
  };

  const handleFineGraphicsChange = <K extends keyof GraphicsFineSettings>(
    key: K,
    value: GraphicsFineSettings[K],
  ) => {
    const nextFine: GraphicsFineSettings = {
      renderResolution: settings.renderResolution ?? 1.0,
      shadowQuality: settings.shadowQuality ?? 'medium',
      msaaSamples: settings.msaaSamples ?? 2,
      antiAliasing: settings.antiAliasing ?? 'smaa',
      postProcessing: settings.postProcessing ?? true,
      bloomQuality: settings.bloomQuality ?? 'low',
      volumetricQuality: settings.volumetricQuality ?? 'low',
      vfxQuality: settings.vfxQuality ?? 'medium',
      environmentDetail: settings.environmentDetail ?? 'medium',
      autoPerfGuard: settings.autoPerfGuard ?? true,
      [key]: value,
    };
    const matchedPreset = detectMatchingPreset(nextFine);
    onChangeSettings({
      [key]: value,
      graphicsPreset: matchedPreset,
      quality: presetToLegacyQuality(matchedPreset),
    });
  };

  const curPreset = settings.graphicsPreset ?? 'medium';

  return (
    <div className="genshin-settings-root" data-testid="options-panel" role="dialog" aria-modal="true">
      {/* FULLSCREEN SOFT-BLURRED SCENIC BACKDROP (ZERO BLOCKY MODAL FRAME!) */}
      <div className="gs-backdrop" aria-hidden="true">
        <img
          src="./assets/loading/loading_01_plaza_dusk.webp"
          alt=""
          className="gs-backdrop-img"
        />
        <div className="gs-backdrop-veil" />
      </div>

      {/* TOP BAR: GEAR + BREADCRUMB LEFT, CIRCULAR CLOSE BUTTON RIGHT */}
      <header className="gs-topbar">
        <div className="gs-breadcrumb">
          <span className="gs-gear-icon" aria-hidden="true">
            ⚙
          </span>
          <span className="gs-breadcrumb-text">
            {pickText(L.settingsRoot, locale)}
            <span className="gs-breadcrumb-slash"> / </span>
            <strong data-testid="options-active-tab-title">
              {pickText(activeTabDef.label, locale)}
            </strong>
          </span>
        </div>

        <button
          type="button"
          className="gs-close-circle"
          onClick={onClose}
          aria-label="Close Settings"
          data-testid="options-close-btn"
        >
          ✕
        </button>
      </header>

      {/* MAIN 2-COLUMN FRAMELESS BODY */}
      <div className="gs-layout">
        {/* LEFT FRAMELESS NAVIGATION RAIL (PURE WHITE GLOWING DIAMOND + TEXT GLOW!) */}
        <nav className="gs-nav-rail" role="tablist" aria-label="Settings Categories">
          {TAB_DEFS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`gs-nav-item ${isActive ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
                data-testid={`opt-tab-${tab.id}`}
              >
                <span className="gs-nav-diamond" aria-hidden="true">
                  {isActive ? '◈' : '◆'}
                </span>
                <span className="gs-nav-label">{pickText(tab.label, locale)}</span>
              </button>
            );
          })}
        </nav>

        {/* RIGHT RIBBON SETTINGS STREAM */}
        <main className="gs-ribbon-stream" data-testid={`opt-pane-${activeTab}`}>
          {/* ================= TAB 1: GRAPHICS (PRESET + 9 REAL 3D ENGINE KNOBS) ================= */}
          {activeTab === 'graphics' && (
            <>
              <div className="gs-ribbon gs-ribbon--featured">
                <span className="gs-ribbon-label">{pickText(L.preset, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={curPreset}
                  onChange={(e) => handleSelectPreset(e.target.value as GraphicsPresetId)}
                  data-testid="opt-select-preset"
                >
                  <option value="lowest">{pickText(L.presetLowest, locale)}</option>
                  <option value="low">{pickText(L.presetLow, locale)}</option>
                  <option value="medium">{pickText(L.presetMedium, locale)}</option>
                  <option value="high">{pickText(L.presetHigh, locale)}</option>
                  <option value="ultra">{pickText(L.presetUltra, locale)}</option>
                  <option value="custom">{pickText(L.presetCustom, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.renderRes, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={String(settings.renderResolution ?? 1.0)}
                  onChange={(e) =>
                    handleFineGraphicsChange(
                      'renderResolution',
                      parseFloat(e.target.value) as RenderResolutionScale,
                    )
                  }
                  data-testid="opt-select-resolution"
                >
                  <option value="0.6">0.6x</option>
                  <option value="0.8">0.8x</option>
                  <option value="1">1.0x</option>
                  <option value="1.25">1.25x</option>
                  <option value="1.5">1.5x</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.shadowQuality, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.shadowQuality ?? 'medium'}
                  onChange={(e) =>
                    handleFineGraphicsChange('shadowQuality', e.target.value as ShadowQualityLevel)
                  }
                  data-testid="opt-select-shadow"
                >
                  <option value="off">{pickText(L.off, locale)}</option>
                  <option value="low">{pickText(L.shadowLow, locale)}</option>
                  <option value="medium">{pickText(L.shadowMed, locale)}</option>
                  <option value="high">{pickText(L.shadowHigh, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon" title={pickText(L.msaaHint, locale)}>
                <span className="gs-ribbon-label">{pickText(L.msaaSamples, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={String(settings.msaaSamples ?? 2)}
                  onChange={(e) =>
                    handleFineGraphicsChange(
                      'msaaSamples',
                      Number(e.target.value) as MsaaSamplesMode,
                    )
                  }
                  data-testid="opt-select-msaa"
                >
                  <option value="0">{pickText(L.msaaOff, locale)}</option>
                  <option value="2">2× MSAA</option>
                  <option value="4">4× MSAA</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.antiAliasing, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.antiAliasing ?? 'smaa'}
                  onChange={(e) =>
                    handleFineGraphicsChange('antiAliasing', e.target.value as AntiAliasingMode)
                  }
                  data-testid="opt-select-aa"
                >
                  <option value="off">{pickText(L.off, locale)}</option>
                  <option value="fxaa">FXAA</option>
                  <option value="smaa">SMAA</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.postProcessing, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={(settings.postProcessing ?? true) ? 'on' : 'off'}
                  onChange={(e) =>
                    handleFineGraphicsChange('postProcessing', e.target.value === 'on')
                  }
                  data-testid="opt-select-post"
                >
                  <option value="on">{pickText(L.on, locale)}</option>
                  <option value="off">{pickText(L.off, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.bloom, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.bloomQuality ?? 'low'}
                  onChange={(e) =>
                    handleFineGraphicsChange('bloomQuality', e.target.value as EffectTierOffLowHigh)
                  }
                  data-testid="opt-select-bloom"
                >
                  <option value="off">{pickText(L.off, locale)}</option>
                  <option value="low">{pickText(L.low, locale)}</option>
                  <option value="high">{pickText(L.high, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.volumetric, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.volumetricQuality ?? 'low'}
                  onChange={(e) =>
                    handleFineGraphicsChange(
                      'volumetricQuality',
                      e.target.value as EffectTierOffLowHigh,
                    )
                  }
                  data-testid="opt-select-volumetric"
                >
                  <option value="off">{pickText(L.off, locale)}</option>
                  <option value="low">{pickText(L.low, locale)}</option>
                  <option value="high">{pickText(L.high, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.vfxQuality, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.vfxQuality ?? 'medium'}
                  onChange={(e) =>
                    handleFineGraphicsChange('vfxQuality', e.target.value as DetailTierLowMedHigh)
                  }
                  data-testid="opt-select-vfx"
                >
                  <option value="low">{pickText(L.low, locale)}</option>
                  <option value="medium">{pickText(L.medium, locale)}</option>
                  <option value="high">{pickText(L.high, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.envDetail, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.environmentDetail ?? 'medium'}
                  onChange={(e) =>
                    handleFineGraphicsChange(
                      'environmentDetail',
                      e.target.value as DetailTierLowMedHigh,
                    )
                  }
                  data-testid="opt-select-env"
                >
                  <option value="low">{pickText(L.low, locale)}</option>
                  <option value="medium">{pickText(L.medium, locale)}</option>
                  <option value="high">{pickText(L.high, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.autoPerf, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={(settings.autoPerfGuard ?? true) ? 'on' : 'off'}
                  onChange={(e) =>
                    handleFineGraphicsChange('autoPerfGuard', e.target.value === 'on')
                  }
                  data-testid="opt-select-autoperf"
                >
                  <option value="on">{pickText(L.on, locale)}</option>
                  <option value="off">{pickText(L.off, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.gamma, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <div className="gs-slider-wrap">
                  <input
                    type="range"
                    className="gs-slider"
                    min={0.7}
                    max={1.45}
                    step={0.05}
                    value={settings.gamma}
                    onChange={(e) => onChangeSettings({ gamma: parseFloat(e.target.value) })}
                    data-testid="opt-slider-gamma"
                  />
                  <span className="gs-slider-val">{Math.round(settings.gamma * 100)}%</span>
                </div>
              </div>
            </>
          )}

          {/* ================= TAB 2: GAMEPLAY ================= */}
          {activeTab === 'gameplay' && (
            <>
              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.camSens, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <div className="gs-slider-wrap">
                  <input
                    type="range"
                    className="gs-slider"
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    value={settings.cameraSensitivity ?? 1.0}
                    onChange={(e) =>
                      onChangeSettings({ cameraSensitivity: parseFloat(e.target.value) })
                    }
                    data-testid="opt-slider-camsens"
                  />
                  <span className="gs-slider-val">
                    {(settings.cameraSensitivity ?? 1.0).toFixed(1)}x
                  </span>
                </div>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.invertY, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.invertCameraY ? 'on' : 'off'}
                  onChange={(e) => onChangeSettings({ invertCameraY: e.target.value === 'on' })}
                  data-testid="opt-toggle-invert-y"
                >
                  <option value="off">{pickText(L.off, locale)}</option>
                  <option value="on">{pickText(L.on, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.invertX, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.invertCameraX ? 'on' : 'off'}
                  onChange={(e) => onChangeSettings({ invertCameraX: e.target.value === 'on' })}
                  data-testid="opt-toggle-invert-x"
                >
                  <option value="off">{pickText(L.off, locale)}</option>
                  <option value="on">{pickText(L.on, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.autoLock, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={(settings.autoLockAssist ?? true) ? 'on' : 'off'}
                  onChange={(e) => onChangeSettings({ autoLockAssist: e.target.value === 'on' })}
                  data-testid="opt-select-autolock"
                >
                  <option value="on">{pickText(L.on, locale)}</option>
                  <option value="off">{pickText(L.off, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.dmgNumbers, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={(settings.showDamageNumbers ?? true) ? 'on' : 'off'}
                  onChange={(e) => onChangeSettings({ showDamageNumbers: e.target.value === 'on' })}
                  data-testid="opt-select-dmg"
                >
                  <option value="on">{pickText(L.on, locale)}</option>
                  <option value="off">{pickText(L.off, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.uiScale, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={String(settings.uiScale ?? 1.0)}
                  onChange={(e) => onChangeSettings({ uiScale: parseFloat(e.target.value) })}
                  data-testid="opt-select-uiscale"
                >
                  <option value="0.85">85%</option>
                  <option value="0.95">95%</option>
                  <option value="1">100%</option>
                  <option value="1.1">110%</option>
                  <option value="1.15">115%</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.fpsCounter, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.showFpsCounter ? 'on' : 'off'}
                  onChange={(e) => onChangeSettings({ showFpsCounter: e.target.value === 'on' })}
                  data-testid="opt-select-fps"
                >
                  <option value="off">{pickText(L.off, locale)}</option>
                  <option value="on">{pickText(L.on, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.tutorials, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.showTutorials ? 'on' : 'off'}
                  onChange={(e) => onChangeSettings({ showTutorials: e.target.value === 'on' })}
                  data-testid="opt-toggle-tutorials"
                >
                  <option value="on">{pickText(L.on, locale)}</option>
                  <option value="off">{pickText(L.off, locale)}</option>
                </select>
              </div>
            </>
          )}

          {/* ================= TAB 3: AUDIO ================= */}
          {activeTab === 'audio' && (
            <>
              <div className="gs-ribbon gs-ribbon--featured">
                <span className="gs-ribbon-label">{pickText(L.muteAll, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={settings.audioMuted ? 'on' : 'off'}
                  onChange={(e) => onChangeSettings({ audioMuted: e.target.value === 'on' })}
                  data-testid="opt-select-mute"
                >
                  <option value="off">{pickText(L.off, locale)}</option>
                  <option value="on">{pickText(L.on, locale)}</option>
                </select>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.masterVol, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <div className="gs-slider-wrap">
                  <input
                    type="range"
                    className="gs-slider"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.masterVolume ?? 1.0}
                    onChange={(e) => onChangeSettings({ masterVolume: parseFloat(e.target.value) })}
                    data-testid="opt-slider-master"
                  />
                  <span className="gs-slider-val">
                    {Math.round((settings.masterVolume ?? 1.0) * 100)}%
                  </span>
                </div>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.bgmVol, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <div className="gs-slider-wrap">
                  <input
                    type="range"
                    className="gs-slider"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.bgmVolume}
                    onChange={(e) => onChangeSettings({ bgmVolume: parseFloat(e.target.value) })}
                    data-testid="opt-slider-bgm"
                  />
                  <span className="gs-slider-val">{Math.round(settings.bgmVolume * 100)}%</span>
                </div>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.sfxVol, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <div className="gs-slider-wrap">
                  <input
                    type="range"
                    className="gs-slider"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.sfxVolume}
                    onChange={(e) => onChangeSettings({ sfxVolume: parseFloat(e.target.value) })}
                    data-testid="opt-slider-sfx"
                  />
                  <span className="gs-slider-val">{Math.round(settings.sfxVolume * 100)}%</span>
                </div>
              </div>

              <div className="gs-ribbon">
                <span className="gs-ribbon-label">{pickText(L.voiceVol, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <div className="gs-slider-wrap">
                  <input
                    type="range"
                    className="gs-slider"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.voiceVolume ?? 0.85}
                    onChange={(e) => onChangeSettings({ voiceVolume: parseFloat(e.target.value) })}
                    data-testid="opt-slider-voice"
                  />
                  <span className="gs-slider-val">
                    {Math.round((settings.voiceVolume ?? 0.85) * 100)}%
                  </span>
                </div>
              </div>
            </>
          )}

          {/* ================= TAB 4: LANGUAGE & CONTROLS ================= */}
          {activeTab === 'language' && (
            <>
              <div className="gs-ribbon gs-ribbon--featured">
                <span className="gs-ribbon-label">{pickText(L.gameLang, locale)}</span>
                <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                <select
                  className="gs-select"
                  value={locale}
                  onChange={(e) => onChangeLocale(e.target.value as Locale)}
                  data-testid="opt-select-locale"
                >
                  <option value="zh-TW">繁體中文</option>
                  <option value="en">English</option>
                  <option value="ja">日本語</option>
                </select>
              </div>

              <div className="gs-section-divider">{pickText(L.controlsHeader, locale)}</div>

              {CONTROL_GUIDE_ROWS.map((row) => (
                <div key={row.keyLabel} className="gs-ribbon gs-ribbon--control">
                  <span className="gs-ribbon-label">{pickText(row.action, locale)}</span>
                  <span className="gs-ribbon-star" aria-hidden="true">✦</span>
                  <kbd className="gs-key-pill">{row.keyLabel}</kbd>
                </div>
              ))}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
