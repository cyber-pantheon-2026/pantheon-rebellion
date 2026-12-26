import React from 'react';
import type { Locale } from '../types/game';

export interface LoadingScreenState {
  visible: boolean;
  fadingOut: boolean;
  percent: number;
  currentFile: string;
  currentFromCache: boolean;
  cachedHits: number;
  totalFiles: number;
  phaseText: string;
  stageTitle: string;
}

interface LoadingScreenProps {
  state: LoadingScreenState;
  locale: Locale;
}

const LOADING_TIPS: ReadonlyArray<{ 'zh-TW': string; en: string; ja: string }> = [
  {
    'zh-TW': 'TIP · 3D 模型與天空盒已自動寫入本機瀏覽器快取，下次開啟將秒速載入！',
    en: 'TIP · 3D models & 2K skyboxes are cached locally in your browser for instant reloads.',
    ja: 'TIP・3Dモデルとスカイボックスはローカルキャッシュに保存され、次回から瞬時に起動します。',
  },
  {
    'zh-TW': 'TIP · 連擊與擊碎木桶可累積 [L] 蓄力奧義，滿 100% 施展深海瞬獄多段斬／超新星雷暴！',
    en: 'TIP · Land combos & smash wooden barrels to charge [L] Ultimate to 100%!',
    ja: 'TIP・コンボや木樽破壊で[L]奥義ゲージを貯め、100%で必殺奥義を発動せよ！',
  },
  {
    'zh-TW': 'TIP · 戰鬥中隨時按 F3 開啟 Unity 風格場景除錯面板，檢視碰撞箱與 Reflection Probe！',
    en: 'TIP · Press F3 anytime to open the Unity-style Debug Inspector & Reflection Probe view.',
    ja: 'TIP・戦闘中にF3キーでUnity風デバッグパネルを開き、コライダーや反射プローブを確認できます。',
  },
];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ state, locale }) => {
  if (!state.visible) return null;
  const tipIdx = Math.min(LOADING_TIPS.length - 1, Math.floor((state.percent / 100) * LOADING_TIPS.length));
  const tip = LOADING_TIPS[tipIdx][locale] ?? LOADING_TIPS[tipIdx].en;

  return (
    <div
      className={`rebellion-loading-screen ${state.fadingOut ? 'is-fading' : ''}`}
      data-testid="rebellion-loading-screen"
    >
      <div className="loading-backdrop-glow" />
      <div className="loading-card">
        <div className="loading-kicker">CYBER PANTHEON · V2.4 PRELOADER</div>
        <h2 className="loading-stage-title">{state.stageTitle}</h2>
        <div className="loading-phase-row">
          <span className="loading-phase-text" data-testid="loading-phase-text">
            {state.phaseText}
          </span>
          <strong className="loading-percent" data-testid="loading-percent">
            {Math.round(state.percent)}%
          </strong>
        </div>

        <div className="loading-bar-track">
          <div className="loading-bar-fill" style={{ width: `${Math.max(2, state.percent)}%` }} />
        </div>

        <div className="loading-file-row">
          <span className="loading-file-name" data-testid="loading-current-file">
            {state.currentFile}
          </span>
          {state.currentFromCache && (
            <span className="loading-cache-badge" data-testid="loading-cached-badge">
              ⚡ Cached
            </span>
          )}
          <span className="loading-cache-summary" data-testid="loading-cache-summary">
            {state.cachedHits}/{Math.max(1, state.totalFiles)} Cached
          </span>
        </div>

        <p className="loading-tip">{tip}</p>
      </div>
    </div>
  );
};
