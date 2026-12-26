import React from 'react';
import type { CombatHudSnapshot, DebugOverlayState, MaterialDebugMode } from '../types/game';

interface DebugInspectorProps {
  hud: CombatHudSnapshot;
  debug: DebugOverlayState;
  onToggleColliders: () => void;
  onChangeMaterialMode: (mode: MaterialDebugMode) => void;
  onRebakeProbe: () => void;
  onFillUltimate: () => void;
  onTeleportZone2: () => void;
  onClose: () => void;
}

const MATERIAL_MODES: Array<{ id: MaterialDebugMode; label: string }> = [
  { id: 'lit', label: 'Lit PBR' },
  { id: 'albedo', label: 'Albedo' },
  { id: 'normal', label: 'Normal' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'reflection', label: 'Reflection Probe' },
];

export const DebugInspector: React.FC<DebugInspectorProps> = ({
  hud,
  debug,
  onToggleColliders,
  onChangeMaterialMode,
  onRebakeProbe,
  onFillUltimate,
  onTeleportZone2,
  onClose,
}) => {
  if (!debug.open) return null;

  return (
    <aside className="unity-debug-panel" data-testid="unity-debug-panel">
      <div className="unity-debug-head">
        <div className="unity-debug-title">
          <span className="unity-debug-dot" />
          <strong>SCENE INSPECTOR · F3</strong>
        </div>
        <button
          type="button"
          className="unity-debug-close"
          onClick={onClose}
          data-testid="debug-close-btn"
        >
          ✕
        </button>
      </div>

      {/* Section 1: Real-Time Telemetry */}
      <div className="unity-debug-section">
        <div className="unity-debug-label">PERFORMANCE & WORLD</div>
        <div className="unity-debug-grid">
          <div className="unity-stat">
            <span>FPS</span>
            <strong>{hud.fps}</strong>
          </div>
          <div className="unity-stat">
            <span>DRAW CALLS</span>
            <strong>{hud.drawCalls}</strong>
          </div>
          <div className="unity-stat">
            <span>TRIANGLES</span>
            <strong>{(hud.triangles / 1000).toFixed(1)}k</strong>
          </div>
          <div className="unity-stat">
            <span>BGM STATE</span>
            <strong>{hud.bgmState.toUpperCase()}</strong>
          </div>
        </div>
        <div className="unity-debug-meta">
          <span>
            POS ({hud.playerPos.x}, {hud.playerPos.y}, {hud.playerPos.z})
          </span>
          <span>
            COL {hud.colliderCount} · TRG {hud.triggerCount}
          </span>
        </div>
      </div>

      {/* Section 2: Alpha Colliders & Triggers Overlay */}
      <div className="unity-debug-section">
        <div className="unity-debug-label">PHYSICS & TRIGGERS</div>
        <button
          type="button"
          className={`unity-toggle-btn ${debug.showColliders ? 'is-on' : ''}`}
          onClick={onToggleColliders}
          data-testid="debug-toggle-colliders"
        >
          <span>Alpha Colliders & Triggers</span>
          <strong>{debug.showColliders ? 'ON' : 'OFF'}</strong>
        </button>
        <div className="unity-legend">
          <span>
            <i style={{ background: '#ef4444' }} /> Wall / Obstacle
          </span>
          <span>
            <i style={{ background: '#22d3ee' }} /> Trigger Box
          </span>
          <span>
            <i style={{ background: '#facc15' }} /> Enemy / Prop
          </span>
        </div>
      </div>

      {/* Section 3: Material Shading Mode */}
      <div className="unity-debug-section">
        <div className="unity-debug-label">MATERIAL SHADING MODE</div>
        <div className="unity-mode-grid">
          {MATERIAL_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`unity-mode-btn ${debug.materialMode === m.id ? 'active' : ''}`}
              onClick={() => onChangeMaterialMode(m.id)}
              data-testid={`debug-mat-${m.id}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Section 4: Quick QA Tools */}
      <div className="unity-debug-section">
        <div className="unity-debug-label">QA SHORTCUTS</div>
        <div className="unity-action-row">
          <button
            type="button"
            className="unity-mini-btn"
            onClick={onFillUltimate}
            data-testid="debug-fill-ult"
          >
            ⚡ +100% [L] Ult
          </button>
          <button
            type="button"
            className="unity-mini-btn"
            onClick={onRebakeProbe}
            data-testid="debug-rebake-probe"
          >
            🔮 Rebake Probe
          </button>
          <button
            type="button"
            className="unity-mini-btn"
            onClick={onTeleportZone2}
            data-testid="debug-tp-z2"
          >
            🚪 Zone 2 Gen
          </button>
        </div>
      </div>
    </aside>
  );
};
