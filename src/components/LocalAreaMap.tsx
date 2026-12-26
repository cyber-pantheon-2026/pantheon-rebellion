import React from 'react';
import { getStageDef, pickText } from '../data/gameData';
import plazaCollidersData from '../data/plazaColliders.json';
import type { CombatHudSnapshot, Locale } from '../types/game';

interface LocalAreaMapProps {
  open: boolean;
  hud: CombatHudSnapshot;
  locale: Locale;
  onClose: () => void;
}

// World bounds mapped cleanly into SVG viewBox (X: -22..+22 -> 0..320, Z: -94..+30 -> 0..600)
const WORLD_MIN_X = -22;
const WORLD_MAX_X = 22;
const WORLD_MIN_Z = -94;
const WORLD_MAX_Z = 30;
const SVG_W = 320;
const SVG_H = 560;

function wx(x: number): number {
  return ((x - WORLD_MIN_X) / (WORLD_MAX_X - WORLD_MIN_X)) * SVG_W;
}

function wz(z: number): number {
  return ((z - WORLD_MIN_Z) / (WORLD_MAX_Z - WORLD_MIN_Z)) * SVG_H;
}

function wr(r: number): number {
  return (r / (WORLD_MAX_X - WORLD_MIN_X)) * SVG_W;
}

export const LocalAreaMap: React.FC<LocalAreaMapProps> = ({ open, hud, locale, onClose }) => {
  if (!open) return null;

  const stageDef = getStageDef(hud.stageId);
  const px = wx(hud.playerPos.x);
  const py = wz(hud.playerPos.z);
  // Three.js playerYaw = 0 faces +Z (down on map), PI faces -Z (up on map), +PI/2 faces +X (right)
  const arrowAngleDeg = 180 - hud.playerFacingDeg;

  const mapTitle =
    locale === 'zh-TW' ? '區域戰術地圖' : locale === 'ja' ? 'エリア戦術マップ' : 'LOCAL TACTICAL MAP';
  const closeHint =
    locale === 'zh-TW' ? '按 M 或 ESC 關閉' : locale === 'ja' ? 'M または ESC で閉じる' : 'PRESS M OR ESC TO CLOSE';

  return (
    <div
      className="local-map-backdrop"
      data-testid="local-area-map"
      onClick={onClose}
    >
      <div className="local-map-panel" onClick={(e) => e.stopPropagation()}>
        <header className="local-map-header">
          <div>
            <div className="local-map-kicker">
              {mapTitle} · ZONE {hud.zone}/3
            </div>
            <h3 className="local-map-title">{pickText(stageDef.name, locale)}</h3>
            <div className="local-map-zone-sub">
              {pickText(stageDef.zoneNames[hud.zone - 1], locale)} — {pickText(hud.objectiveHint, locale)}
            </div>
          </div>
          <button
            type="button"
            className="local-map-close"
            onClick={onClose}
            data-testid="local-map-close-btn"
          >
            ✕
          </button>
        </header>

        <div className="local-map-body">
          <svg
            className="local-map-svg"
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            role="img"
            aria-label={mapTitle}
          >
            <defs>
              <radialGradient id="mapBossGrad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(244, 63, 94, 0.28)" />
                <stop offset="100%" stopColor="rgba(30, 27, 65, 0.72)" />
              </radialGradient>
              <linearGradient id="mapRoadGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="rgba(51, 65, 95, 0.55)" />
                <stop offset="50%" stopColor="rgba(68, 56, 86, 0.62)" />
                <stop offset="100%" stopColor="rgba(56, 48, 76, 0.68)" />
              </linearGradient>
            </defs>

            {/* Zone 3 Circular Boss Forecourt */}
            <circle
              cx={wx(0)}
              cy={wz(-72)}
              r={wr(18.5)}
              fill="url(#mapBossGrad)"
              stroke="rgba(244, 63, 94, 0.65)"
              strokeWidth="1.6"
            />
            <text x={wx(0)} y={wz(-84)} textAnchor="middle" className="map-zone-label">
              ZONE 3 · CAPITOL FORECOURT
            </text>

            {/* Zone 2 Fiber-Optic Boulevard */}
            <rect
              x={wx(-11.4)}
              y={wz(-55)}
              width={wx(11.4) - wx(-11.4)}
              height={wz(-15) - wz(-55)}
              fill="url(#mapRoadGrad)"
              stroke="rgba(148, 163, 184, 0.35)"
              strokeWidth="1"
            />
            <text x={wx(0)} y={wz(-35)} textAnchor="middle" className="map-zone-label">
              ZONE 2 · BOULEVARD
            </text>

            {/* Zone 1 Freedom Plaza Floor */}
            <rect
              x={wx(-15.5)}
              y={wz(-15.5)}
              width={wx(15.5) - wx(-15.5)}
              height={wz(27.2) - wz(-15.5)}
              rx="4"
              fill="url(#mapRoadGrad)"
              stroke="rgba(251, 191, 36, 0.38)"
              strokeWidth="1.2"
            />
            <text x={wx(0)} y={wz(20.5)} textAnchor="middle" className="map-zone-label">
              ZONE 1 · FREEDOM PLAZA
            </text>

            {/* Exact Buildings from plazaColliders.json */}
            {plazaCollidersData.buildings.map((b) => (
              <rect
                key={b.name}
                x={wx(b.minX)}
                y={wz(b.minZ)}
                width={Math.max(2, wx(b.maxX) - wx(b.minX))}
                height={Math.max(2, wz(b.maxZ) - wz(b.minZ))}
                fill="rgba(30, 24, 52, 0.92)"
                stroke="rgba(148, 163, 184, 0.45)"
                strokeWidth="0.9"
                rx="1.5"
              />
            ))}

            {/* Market Stalls */}
            {plazaCollidersData.stalls.map((st) => (
              <rect
                key={st.name}
                x={wx(st.awning.minX)}
                y={wz(st.awning.minZ)}
                width={Math.max(2, wx(st.awning.maxX) - wx(st.awning.minX))}
                height={Math.max(2, wz(st.awning.maxZ) - wz(st.awning.minZ))}
                fill="rgba(168, 85, 247, 0.35)"
                stroke="rgba(192, 132, 252, 0.7)"
                strokeWidth="0.9"
              />
            ))}

            {/* Central Fountain */}
            <circle
              cx={wx(0)}
              cy={wz(0)}
              r={wr(3.5)}
              fill="rgba(56, 189, 248, 0.34)"
              stroke="#38bdf8"
              strokeWidth="1.4"
            />
            <circle cx={wx(0)} cy={wz(0)} r={wr(1.1)} fill="#7dd3fc" />

            {/* Energy Gates (Red = Locked, Cyan Dashed = Open) */}
            <line
              x1={wx(-5.4)}
              y1={wz(-15.2)}
              x2={wx(5.4)}
              y2={wz(-15.2)}
              stroke={hud.zone >= 2 || hud.gateOpen ? '#22d3ee' : '#f43f5e'}
              strokeWidth="3"
              strokeDasharray={hud.zone >= 2 || hud.gateOpen ? '5 4' : undefined}
            />
            <line
              x1={wx(-5.7)}
              y1={wz(-54.5)}
              x2={wx(5.7)}
              y2={wz(-54.5)}
              stroke={hud.zone === 3 || (hud.zone === 2 && hud.gateOpen) ? '#22d3ee' : '#f43f5e'}
              strokeWidth="3"
              strokeDasharray={hud.zone === 3 || (hud.zone === 2 && hud.gateOpen) ? '5 4' : undefined}
            />

            {/* Destructible Crates / Barrels */}
            {hud.mapEntities.crates.map((c, idx) => (
              <rect
                key={`crate-${idx}`}
                x={wx(c.x) - 3}
                y={wz(c.z) - 3}
                width="6"
                height="6"
                rx="1"
                fill={c.heals ? '#34d399' : '#f59e0b'}
                opacity="0.9"
              />
            ))}

            {/* Zone 2 Destructible Gate Generator */}
            {hud.mapEntities.generator && (
              <g
                transform={`translate(${wx(hud.mapEntities.generator.x)}, ${wz(hud.mapEntities.generator.z)})`}
              >
                <circle r="7" fill="rgba(244, 63, 94, 0.3)" stroke="#fb7185" strokeWidth="1.5" />
                <polygon points="0,-5 4.5,0 0,5 -4.5,0" fill="#fde047" />
              </g>
            )}

            {/* Active Objective / Waypoint Star */}
            {hud.mapEntities.objective && (
              <g
                transform={`translate(${wx(hud.mapEntities.objective.x)}, ${wz(hud.mapEntities.objective.z)})`}
              >
                <circle r="9" fill="rgba(34, 211, 238, 0.22)" stroke="#22d3ee" strokeWidth="1.4" />
                <polygon
                  points="0,-6 1.8,-1.8 6,-1.8 2.6,1 3.8,5.4 0,2.8 -3.8,5.4 -2.6,1 -6,-1.8 -1.8,-1.8"
                  fill="#67e8f9"
                />
              </g>
            )}

            {/* Live Enemies (Red Dots / Large Boss Star) */}
            {hud.mapEntities.enemies.map((e, idx) =>
              e.isBoss ? (
                <g key={`en-${idx}`} transform={`translate(${wx(e.x)}, ${wz(e.z)})`}>
                  <circle r="9" fill="rgba(239, 68, 68, 0.35)" stroke="#f87171" strokeWidth="1.5" />
                  <polygon points="0,-6.5 5.5,0 0,6.5 -5.5,0" fill="#ef4444" stroke="#fef08a" strokeWidth="1" />
                </g>
              ) : (
                <circle
                  key={`en-${idx}`}
                  cx={wx(e.x)}
                  cy={wz(e.z)}
                  r="4.2"
                  fill="#ef4444"
                  stroke="#fecaca"
                  strokeWidth="1"
                />
              ),
            )}

            {/* Player Live Position + Directional Chevron */}
            <g transform={`translate(${px}, ${py}) rotate(${arrowAngleDeg})`}>
              <circle r="9.5" fill="rgba(251, 191, 36, 0.24)" />
              <polygon
                points="0,-8.5 6.2,6.5 0,3.2 -6.2,6.5"
                fill="#fde047"
                stroke="#0f172a"
                strokeWidth="1.4"
              />
            </g>
          </svg>

          <div className="local-map-sidebar">
            <div className="local-map-legend-title">LEGEND</div>
            <div className="local-map-legend-item">
              <span className="lm-dot" style={{ background: '#fde047' }} />
              <span>{locale === 'zh-TW' ? '玩家位置與朝向' : 'Player & Facing'}</span>
            </div>
            <div className="local-map-legend-item">
              <span className="lm-dot" style={{ background: '#ef4444' }} />
              <span>{locale === 'zh-TW' ? '敵軍 / Boss 位置' : 'Enemies / Boss'}</span>
            </div>
            <div className="local-map-legend-item">
              <span className="lm-dot" style={{ background: '#22d3ee' }} />
              <span>{locale === 'zh-TW' ? '目標星標 / 觸發點' : 'Objective / Trigger'}</span>
            </div>
            <div className="local-map-legend-item">
              <span className="lm-dot" style={{ background: '#f59e0b' }} />
              <span>{locale === 'zh-TW' ? '可破壞木桶／木箱' : 'Breakable Crates'}</span>
            </div>
            <div className="local-map-legend-item">
              <span className="lm-dot" style={{ background: '#fb7185' }} />
              <span>{locale === 'zh-TW' ? '能源閘門發電機' : 'Gate Generator'}</span>
            </div>

            <div className="local-map-coords">
              <span>POS ({hud.playerPos.x}, {hud.playerPos.z})</span>
              <span>ENEMIES: {hud.enemiesLeft}</span>
            </div>

            <div className="local-map-hint">{closeHint}</div>
          </div>
        </div>
      </div>
    </div>
  );
};
