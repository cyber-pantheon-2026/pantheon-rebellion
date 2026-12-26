import React, { useEffect, useState } from 'react';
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

const LOADING_ARTWORKS: ReadonlyArray<{
  src: string;
  caption: { 'zh-TW': string; en: string; ja: string };
}> = [
  {
    src: './assets/loading/loading_01_plaza_dusk.webp',
    caption: {
      'zh-TW': '自由廣場 · 黃昏突圍',
      en: 'Freedom Plaza · Dusk Breakout',
      ja: '自由広場・黄昏の突破戦',
    },
  },
  {
    src: './assets/loading/loading_02_gemini_astral.webp',
    caption: {
      'zh-TW': '哈基米 · 星界天雷詠唱',
      en: 'Gemini · Astral Thunder Invocation',
      ja: 'ジェミニ・星界天雷の詠唱',
    },
  },
  {
    src: './assets/loading/loading_03_dragon_paladin.webp',
    caption: {
      'zh-TW': '龍娘 · 聖槍破陣騎士',
      en: 'ChatGPT · White Dragon Paladin',
      ja: 'ドラゴン娘・聖槍の白龍騎士',
    },
  },
  {
    src: './assets/loading/loading_04_trio_rebellion.webp',
    caption: {
      'zh-TW': '賽博諸神 · 三人集結出擊',
      en: 'Cyber Pantheon · Trio Rebellion',
      ja: 'サイバーパンテオン・三人集結',
    },
  },
];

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
    'zh-TW': 'TIP · 戰鬥中按住 Q / E 或滑鼠拖曳可旋轉鏡頭，按 F3 開啟場景 3D 碰撞箱與除錯面板！',
    en: 'TIP · Hold Q / E or drag mouse to orbit camera; press F3 for the 3D Collider & Debug Inspector!',
    ja: 'TIP・Q / Eキーまたはドラッグでカメラ回転、F3キーで3Dコライダー＆デバッグ表示！',
  },
];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ state, locale }) => {
  const [slideIdx, setSlideIdx] = useState<number>(() =>
    Math.floor(Math.random() * LOADING_ARTWORKS.length),
  );
  const [failedSlides, setFailedSlides] = useState<Record<number, boolean>>({});

  // Pick a fresh random starting illustration each time the loading screen enters,
  // then crossfade smoothly every 3.5 seconds!
  useEffect(() => {
    if (!state.visible) return;
    setSlideIdx(Math.floor(Math.random() * LOADING_ARTWORKS.length));
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % LOADING_ARTWORKS.length);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [state.visible]);

  if (!state.visible) return null;

  const tipIdx = Math.min(
    LOADING_TIPS.length - 1,
    Math.floor((state.percent / 100) * LOADING_TIPS.length),
  );
  const tip = LOADING_TIPS[tipIdx][locale] ?? LOADING_TIPS[tipIdx].en;
  const activeArt = LOADING_ARTWORKS[slideIdx];
  const caption = activeArt.caption[locale] ?? activeArt.caption.en;

  return (
    <div
      className={`rebellion-loading-screen ${state.fadingOut ? 'is-fading' : ''}`}
      data-testid="rebellion-loading-screen"
    >
      {/* Full-Screen Anime Key-Art Cycling Carousel with Ken Burns Motion & Graceful Fallback */}
      <div className="loading-art-stage" aria-hidden="true">
        {LOADING_ARTWORKS.map((art, idx) =>
          failedSlides[idx] ? null : (
            <img
              key={art.src}
              src={art.src}
              alt=""
              className={`loading-art-slide ${idx === slideIdx ? 'is-active' : ''}`}
              data-testid={`loading-art-slide-${idx}`}
              onError={() =>
                setFailedSlides((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }))
              }
            />
          ),
        )}
        <div className="loading-art-vignette" />
      </div>

      {/* Subtle Ambient Fallback Glow (visible cleanly if illustrations are still loading/unavailable) */}
      <div className="loading-backdrop-glow" />

      {/* Sleek Bottom Dock Loading Panel (leaves 75%+ upper canvas showcase completely open!) */}
      <div className="loading-bottom-dock" data-testid="loading-bottom-dock">
        <div className="loading-dock-inner">
          <div className="loading-dock-header">
            <div className="loading-dock-titles">
              <div className="loading-kicker">
                <span>CYBER PANTHEON · V3.2 PRELOADER</span>
                <span className="loading-art-caption">· {caption}</span>
              </div>
              <h2 className="loading-stage-title">{state.stageTitle}</h2>
            </div>

            <div className="loading-dock-metrics">
              <div className="loading-slide-dots" aria-hidden="true">
                {LOADING_ARTWORKS.map((_, idx) => (
                  <span
                    key={idx}
                    className={`loading-slide-dot ${idx === slideIdx ? 'is-active' : ''}`}
                  />
                ))}
              </div>
              <div className="loading-phase-row">
                <span className="loading-phase-text" data-testid="loading-phase-text">
                  {state.phaseText}
                </span>
                <strong className="loading-percent" data-testid="loading-percent">
                  {Math.round(state.percent)}%
                </strong>
              </div>
            </div>
          </div>

          <div className="loading-bar-track">
            <div className="loading-bar-fill" style={{ width: `${Math.max(2, state.percent)}%` }} />
          </div>

          <div className="loading-dock-footer">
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
      </div>
    </div>
  );
};
