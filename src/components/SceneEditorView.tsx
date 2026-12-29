import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ASSET_MANIFEST,
  getAllAssets,
  getAllPrefabIds,
  getAssetById,
  getPrefabById,
  HERO_ANIMATION_STRATEGIES,
} from '../ecs/registry';
import { cloneSceneDocument, SCENE_CATALOG } from '../ecs/scenes';
import type {
  EcsTransform,
  EditorGizmoMode,
  EditorInteractionMode,
  EditorLayerFlags,
  EditorSubView,
  SceneDocument,
  SceneEntityCategory,
  SceneEntityDef,
} from '../ecs/types';
import { SceneEditorEngine, type EditorTelemetry } from '../three/SceneEditorEngine';
import type { Locale, MaterialDebugMode } from '../types/game';

export interface SceneEditorViewProps {
  locale: Locale;
  onBackTitle: () => void;
}

const SCENE_IDS = Object.keys(SCENE_CATALOG);
const SHADER_MODES: Array<{ id: MaterialDebugMode; label: string }> = [
  { id: 'lit', label: 'Lit PBR' },
  { id: 'albedo', label: 'Albedo' },
  { id: 'normal', label: 'Normal' },
  { id: 'wireframe', label: 'Wireframe' },
  { id: 'uv_checker', label: 'UV Checker' },
  { id: 'reflection', label: 'Reflection' },
];

const LAYER_META: Array<{ key: keyof EditorLayerFlags; label: string; color: string }> = [
  { key: 'grid', label: 'Grid & Axes', color: '#38bdf8' },
  { key: 'lights', label: 'Light Positions', color: '#fbbf24' },
  { key: 'baked', label: 'Baked Objects', color: '#94a3b8' },
  { key: 'spawns', label: 'Spawn Points', color: '#22c55e' },
  { key: 'triggers', label: 'Event Triggers', color: '#22d3ee' },
  { key: 'living', label: 'LivingEntities', color: '#fb7185' },
  { key: 'props', label: 'Props', color: '#f97316' },
  { key: 'colliders', label: 'All Colliders & Bounds', color: '#ec4899' },
  { key: 'volumetric', label: 'Volumetric Shafts', color: '#fde68a' },
  { key: 'quarks', label: 'three.quarks VFX', color: '#c084fc' },
];

export const SceneEditorView: React.FC<SceneEditorViewProps> = ({ onBackTitle }) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SceneEditorEngine | null>(null);

  const [sceneId, setSceneId] = useState<string>('plaza');
  const [sceneDoc, setSceneDoc] = useState<SceneDocument>(() => cloneSceneDocument('plaza'));
  const [subView, setSubView] = useState<EditorSubView>('scene');
  const [interactionMode, setInteractionMode] = useState<EditorInteractionMode>('view');
  const [gizmoMode, setGizmoMode] = useState<EditorGizmoMode>('translate');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [materialMode, setMaterialMode] = useState<MaterialDebugMode>('lit');
  const [layers, setLayers] = useState<EditorLayerFlags>({
    grid: true,
    lights: true,
    baked: true,
    spawns: true,
    triggers: true,
    living: true,
    props: true,
    colliders: true,
    volumetric: true,
    quarks: true,
  });

  // Model / Prefab viewer state
  const [selectedModelKey, setSelectedModelKey] = useState<string>('prefab.hero_gemini');
  // Character Detail Viewer state
  const [selectedHeroId, setSelectedHeroId] = useState<'gemini' | 'deepseek' | 'chatgpt'>('gemini');
  const [selectedClip, setSelectedClip] = useState<string>('Idle');
  const [animPaused, setAnimPaused] = useState<boolean>(false);
  const [animSpeed, setAnimSpeed] = useState<number>(1.0);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [addPrefabId, setAddPrefabId] = useState<string>('prefab.prop_crate');
  const [jsonDrawerOpen, setJsonDrawerOpen] = useState<boolean>(false);
  const [copyToast, setCopyToast] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<EditorTelemetry>({
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    cameraPos: [16, 14, 28],
    loadedEntities: 0,
    colliderCount: 0,
    boundaryCount: 0,
    activeClip: 'Idle',
    activeClipTime: 0,
    activeClipDuration: 1,
    availableClips: [],
    loadingLabel: 'Booting 3D Scene Editor...',
  });

  const allAssets = useMemo(() => getAllAssets(), []);
  const allPrefabIds = useMemo(() => getAllPrefabIds(), []);

  // Mount SceneEditorEngine ONCE
  useEffect(() => {
    const host = viewportRef.current;
    if (!host) return;
    const eng = new SceneEditorEngine(host, {
      onSelectEntity: (eid) => setSelectedEntityId(eid),
      onEntityTransformChanged: (eid, transform) => {
        setSceneDoc((prev) => ({
          ...prev,
          entities: prev.entities.map((e) => (e.id === eid ? { ...e, transform } : e)),
        }));
      },
      onTelemetry: (t) => setTelemetry(t),
    });
    engineRef.current = eng;
    void eng.loadScene(cloneSceneDocument('plaza'));

    return () => {
      eng.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleLoadScene = useCallback((nextId: string) => {
    const fresh = cloneSceneDocument(nextId);
    setSceneId(nextId);
    setSceneDoc(fresh);
    setSubView('scene');
    setSelectedEntityId(null);
    engineRef.current?.setSubView('scene');
    void engineRef.current?.loadScene(fresh);
  }, []);

  const handleSubViewChange = useCallback(
    (next: EditorSubView) => {
      setSubView(next);
      engineRef.current?.setSubView(next);
      if (next === 'model') {
        void engineRef.current?.inspectAssetOrPrefab(selectedModelKey);
      } else if (next === 'character') {
        void engineRef.current?.inspectCharacter(selectedHeroId);
      }
    },
    [selectedHeroId, selectedModelKey],
  );

  const handleToggleLayer = useCallback((key: keyof EditorLayerFlags) => {
    setLayers((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      engineRef.current?.setLayers(next);
      return next;
    });
  }, []);

  const handleInteractionMode = useCallback((m: EditorInteractionMode) => {
    setInteractionMode(m);
    engineRef.current?.setInteractionMode(m);
  }, []);

  const handleGizmoMode = useCallback((g: EditorGizmoMode) => {
    setGizmoMode(g);
    engineRef.current?.setGizmoMode(g);
  }, []);

  const handleMaterialMode = useCallback((m: MaterialDebugMode) => {
    setMaterialMode(m);
    engineRef.current?.setMaterialMode(m);
  }, []);

  const handleSelectEntity = useCallback((eid: string) => {
    setSelectedEntityId(eid);
    engineRef.current?.selectEntity(eid);
    engineRef.current?.focusEntity(eid);
  }, []);

  const handleInspectSelectedInModelViewer = useCallback(() => {
    const ent = sceneDoc.entities.find((e) => e.id === selectedEntityId);
    const key = ent?.prefabId ?? ent?.assetId;
    if (!key) return;
    setSelectedModelKey(key);
    setSubView('model');
    engineRef.current?.setSubView('model');
    void engineRef.current?.inspectAssetOrPrefab(key);
  }, [sceneDoc.entities, selectedEntityId]);

  const handleAddPrefabEntity = useCallback(() => {
    const pref = getPrefabById(addPrefabId);
    if (!pref) return;
    const scaleArr = (pref.components.Transform?.scale as [number, number, number] | undefined) ?? [1, 1, 1];
    const cat: SceneEntityCategory = addPrefabId.includes('hero') || addPrefabId.includes('enemy')
      ? 'living'
      : 'prop';
    const ent: SceneEntityDef = {
      id: `${addPrefabId.replace('.', '_')}_${Date.now().toString(36)}`,
      name: `${addPrefabId} (Instance)`,
      category: cat,
      prefabId: addPrefabId,
      assetId: pref.asset,
      transform: {
        position: [0, 0, 2],
        rotationDeg: [0, 0, 0],
        scale: [...scaleArr],
      },
      visible: true,
      components: { ...pref.components },
    };
    setSceneDoc((prev) => ({ ...prev, entities: [...prev.entities, ent] }));
    void engineRef.current?.addEntity(ent);
  }, [addPrefabId]);

  const handleNumericTransform = useCallback(
    (field: keyof EcsTransform, axis: 0 | 1 | 2, raw: string) => {
      if (!selectedEntityId) return;
      const val = Number(raw);
      if (!Number.isFinite(val)) return;
      setSceneDoc((prev) => {
        const entities = prev.entities.map((e) => {
          if (e.id !== selectedEntityId) return e;
          const nextT: EcsTransform = {
            position: [...e.transform.position] as [number, number, number],
            rotationDeg: [...e.transform.rotationDeg] as [number, number, number],
            scale: [...e.transform.scale] as [number, number, number],
          };
          nextT[field][axis] = val;
          engineRef.current?.updateEntityTransform(selectedEntityId, nextT);
          return { ...e, transform: nextT };
        });
        return { ...prev, entities };
      });
    },
    [selectedEntityId],
  );

  const handleCopySceneJson = useCallback(() => {
    const text = JSON.stringify(sceneDoc, null, 2);
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopyToast('Copied scene.json!');
    window.setTimeout(() => setCopyToast(null), 1800);
  }, [sceneDoc]);

  const selectedEntity = useMemo(
    () => sceneDoc.entities.find((e) => e.id === selectedEntityId) ?? null,
    [sceneDoc.entities, selectedEntityId],
  );
  const inspectedPrefab = getPrefabById(selectedModelKey);
  const inspectedAsset = getAssetById(inspectedPrefab?.asset ?? selectedModelKey);
  const activeHeroStrategy = useMemo(
    () => HERO_ANIMATION_STRATEGIES.find((s) => s.heroId === selectedHeroId) ?? HERO_ANIMATION_STRATEGIES[0],
    [selectedHeroId],
  );

  return (
    <div className="rebellion-editor-root" data-testid="scene-editor-screen">
      {/* TOP BAR */}
      <header className="ed-topbar">
        <div className="ed-topbar__left">
          <button
            type="button"
            className="ed-btn ed-btn--ghost"
            onClick={onBackTitle}
            data-testid="editor-back-title-btn"
          >
            ← TITLE
          </button>
          <span className="ed-brand">⚙ 3D ECS SCENE EDITOR</span>
          <select
            className="ed-select"
            value={sceneId}
            onChange={(e) => handleLoadScene(e.target.value)}
            data-testid="editor-scene-select"
            aria-label="Scene Selector"
          >
            {SCENE_IDS.map((sid) => (
              <option key={sid} value={sid}>
                {SCENE_CATALOG[sid].label}
              </option>
            ))}
          </select>
        </div>

        {/* 4 Dedicated Sub-Viewer Tabs */}
        <nav className="ed-tabs" role="tablist">
          {(
            [
              ['scene', '🗺 Scene ECS'],
              ['model', '📦 Model / Prefab'],
              ['character', '💃 Character Detail'],
              ['shader', '🎨 Shader / UV'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={subView === id}
              className={`ed-tab ${subView === id ? 'active' : ''}`}
              onClick={() => handleSubViewChange(id)}
              data-testid={`editor-tab-${id}`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="ed-topbar__right">
          {subView === 'scene' && (
            <div className="ed-mode-pill" role="group" aria-label="View or Edit Mode">
              <button
                type="button"
                className={`ed-mode-btn ${interactionMode === 'view' ? 'active' : ''}`}
                onClick={() => handleInteractionMode('view')}
                data-testid="editor-mode-view"
              >
                👁 VIEW
              </button>
              <button
                type="button"
                className={`ed-mode-btn ${interactionMode === 'edit' ? 'active' : ''}`}
                onClick={() => handleInteractionMode('edit')}
                data-testid="editor-mode-edit"
              >
                ✏ EDIT
              </button>
            </div>
          )}

          <button
            type="button"
            className="ed-btn ed-btn--cyan"
            onClick={() => setJsonDrawerOpen((v) => !v)}
            data-testid="editor-json-btn"
          >
            {'{ }'} scene.json
          </button>
          <span className="ed-telemetry-pill" data-testid="editor-telemetry">
            {telemetry.fps} FPS · {telemetry.drawCalls} DC · {(telemetry.triangles / 1000).toFixed(1)}k △
          </span>
        </div>
      </header>

      {/* MAIN 3-PANE WORKBENCH */}
      <div className="ed-workbench">
        {/* LEFT PANEL: Layer Toggles + Scene Hierarchy */}
        <aside className="ed-sidebar ed-sidebar--left">
          <div className="ed-panel-head">
            <strong>ENGINE LAYERS</strong>
            <span className="ed-badge">
              COL {telemetry.colliderCount} + BND {telemetry.boundaryCount}
            </span>
          </div>
          <div className="ed-layer-grid">
            {LAYER_META.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`ed-layer-chip ${layers[item.key] ? 'on' : ''}`}
                onClick={() => handleToggleLayer(item.key)}
                data-testid={`editor-layer-${item.key}`}
              >
                <i style={{ background: item.color }} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <div className="ed-panel-head" style={{ marginTop: 10 }}>
            <strong>ECS HIERARCHY ({sceneDoc.entities.length})</strong>
            <span className="ed-badge">{ASSET_MANIFEST.blend_coverage} .blend</span>
          </div>

          <div className="ed-add-row">
            <select
              className="ed-select ed-select--sm"
              value={addPrefabId}
              onChange={(e) => setAddPrefabId(e.target.value)}
            >
              {allPrefabIds.map((pid) => (
                <option key={pid} value={pid}>
                  {pid}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ed-btn ed-btn--sm"
              onClick={handleAddPrefabEntity}
              data-testid="editor-spawn-prefab-btn"
            >
              + Spawn
            </button>
          </div>

          <div className="ed-entity-list">
            {sceneDoc.entities.map((ent) => (
              <button
                key={ent.id}
                type="button"
                className={`ed-entity-row ${selectedEntityId === ent.id ? 'selected' : ''}`}
                onClick={() => handleSelectEntity(ent.id)}
                data-testid={`editor-entity-${ent.id}`}
              >
                <span className={`ed-cat-tag ed-cat--${ent.category}`}>{ent.category}</span>
                <span className="ed-entity-name">{ent.name}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* CENTER: LIVE 3D VIEWPORT */}
        <main className="ed-viewport-wrap">
          <div ref={viewportRef} className="ed-viewport-canvas" data-testid="editor-3d-viewport" />

          {/* Floating Gizmo & Camera Hint Bar */}
          <div className="ed-viewport-overlay-top">
            {subView === 'scene' && interactionMode === 'edit' && (
              <div className="ed-gizmo-bar" data-testid="editor-gizmo-bar">
                {(['translate', 'rotate', 'scale'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={`ed-btn ed-btn--sm ${gizmoMode === g ? 'ed-btn--active' : ''}`}
                    onClick={() => handleGizmoMode(g)}
                    data-testid={`editor-gizmo-${g}`}
                  >
                    {g.toUpperCase()}
                  </button>
                ))}
              </div>
            )}
            <div className="ed-cam-hint">
              WASD Fly · Q/E Up/Down · Drag Look · Click Select · CAM ({telemetry.cameraPos.join(', ')})
            </div>
          </div>

          {/* Collision Legend Overlay when Colliders Layer is ON */}
          {subView === 'scene' && layers.colliders && (
            <div className="ed-collision-legend" data-testid="editor-collision-legend">
              <span><i style={{ background: '#ef4444' }} /> Wall</span>
              <span><i style={{ background: '#f97316' }} /> Jump Platform</span>
              <span><i style={{ background: '#a855f7' }} /> Ceiling</span>
              <span><i style={{ background: '#ec4899' }} /> World/Gate Boundary Clamp</span>
              <span><i style={{ background: '#22d3ee' }} /> Trigger</span>
            </div>
          )}

          {telemetry.loadingLabel && (
            <div className="ed-loading-pill">{telemetry.loadingLabel}</div>
          )}

          {jsonDrawerOpen && (
            <div className="ed-json-drawer" data-testid="editor-json-drawer">
              <div className="ed-json-drawer__head">
                <strong>LIVE scene.json ({sceneDoc.sceneId})</strong>
                <div>
                  <button type="button" className="ed-btn ed-btn--sm" onClick={handleCopySceneJson}>
                    {copyToast ?? 'Copy JSON'}
                  </button>
                  <button
                    type="button"
                    className="ed-btn ed-btn--sm ed-btn--ghost"
                    onClick={() => setJsonDrawerOpen(false)}
                  >
                    ✕
                  </button>
                </div>
              </div>
              <pre className="ed-json-pre">{JSON.stringify(sceneDoc, null, 2)}</pre>
            </div>
          )}
        </main>

        {/* RIGHT PANEL: CONTEXT INSPECTOR (Scene / Model / Character / Shader-UV) */}
        <aside className="ed-sidebar ed-sidebar--right">
          {subView === 'scene' && (
            <>
              <div className="ed-panel-head">
                <strong>ENTITY INSPECTOR</strong>
                <span className="ed-badge">{interactionMode.toUpperCase()}</span>
              </div>
              {selectedEntity ? (
                <div className="ed-inspector-body" data-testid="editor-entity-inspector">
                  <div className="ed-prop-title">{selectedEntity.name}</div>
                  <div className="ed-prop-meta">
                    ID: <code>{selectedEntity.id}</code>
                    {selectedEntity.prefabId && (
                      <>
                        <br />
                        Prefab: <code>{selectedEntity.prefabId}</code>
                      </>
                    )}
                    {selectedEntity.assetId && (
                      <>
                        <br />
                        Asset: <code>{selectedEntity.assetId}</code>
                      </>
                    )}
                  </div>

                  {(selectedEntity.prefabId || selectedEntity.assetId) && (
                    <button
                      type="button"
                      className="ed-btn ed-btn--cyan ed-btn--full"
                      onClick={handleInspectSelectedInModelViewer}
                      data-testid="editor-open-model-viewer-btn"
                    >
                      📦 Open in Model / Prefab Viewer
                    </button>
                  )}

                  {(['position', 'rotationDeg', 'scale'] as const).map((field) => (
                    <div key={field} className="ed-vec-group">
                      <label className="ed-vec-label">
                        {field === 'position'
                          ? 'POSITION (m)'
                          : field === 'rotationDeg'
                            ? 'ROTATION (deg)'
                            : 'SCALE'}
                      </label>
                      <div className="ed-vec-inputs">
                        {([0, 1, 2] as const).map((axis) => (
                          <input
                            key={axis}
                            type="number"
                            step={field === 'rotationDeg' ? 5 : 0.1}
                            disabled={interactionMode !== 'edit'}
                            value={selectedEntity.transform[field][axis]}
                            onChange={(e) => handleNumericTransform(field, axis, e.target.value)}
                            className="ed-num-input"
                          />
                        ))}
                      </div>
                    </div>
                  ))}

                  <div className="ed-subhead">ECS COMPONENTS</div>
                  <pre className="ed-mini-json">
                    {JSON.stringify(selectedEntity.components, null, 2)}
                  </pre>

                  {interactionMode === 'edit' && selectedEntity.category !== 'baked' && (
                    <button
                      type="button"
                      className="ed-btn ed-btn--danger ed-btn--full"
                      onClick={() => {
                        engineRef.current?.removeEntity(selectedEntity.id);
                        setSceneDoc((prev) => ({
                          ...prev,
                          entities: prev.entities.filter((e) => e.id !== selectedEntity.id),
                        }));
                        setSelectedEntityId(null);
                      }}
                    >
                      🗑 Delete Entity
                    </button>
                  )}
                </div>
              ) : (
                <div className="ed-empty-hint">
                  Click any 3D object in the viewport or Hierarchy to inspect its ECS components,
                  open its Model/Prefab Viewer, or switch to <strong>EDIT</strong> mode to move/rotate/scale!
                </div>
              )}
            </>
          )}

          {subView === 'model' && (
            <div className="ed-inspector-body" data-testid="editor-model-viewer-panel">
              <div className="ed-panel-head">
                <strong>MODEL / PREFAB VIEWER</strong>
                <span className="ed-badge">{allAssets.length} GLB · {allPrefabIds.length} PREFAB</span>
              </div>

              <div className="ed-subhead">PREFABS (key-value)</div>
              <div className="ed-chip-list">
                {allPrefabIds.map((pid) => (
                  <button
                    key={pid}
                    type="button"
                    className={`ed-list-btn ${selectedModelKey === pid ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedModelKey(pid);
                      void engineRef.current?.inspectAssetOrPrefab(pid);
                    }}
                  >
                    {pid}
                  </button>
                ))}
              </div>

              <div className="ed-subhead">ALL ASSET.JSON ENTRIES (17/17 .blend)</div>
              <div className="ed-chip-list ed-chip-list--scroll">
                {allAssets
                  .filter((a) => a.category !== 'animation')
                  .map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`ed-list-btn ${selectedModelKey === a.id ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedModelKey(a.id);
                        void engineRef.current?.inspectAssetOrPrefab(a.id);
                      }}
                    >
                      <strong>{a.id}</strong>
                      <span>{a.file_size_mb} MB · {(a.stats.triangles / 1000).toFixed(1)}k △</span>
                    </button>
                  ))}
              </div>

              {inspectedAsset && (
                <div className="ed-asset-card">
                  <div className="ed-prop-title">{inspectedAsset.label}</div>
                  <div className="ed-kv-grid">
                    <span>Format</span><strong>{inspectedAsset.format.toUpperCase()}</strong>
                    <span>Triangles</span><strong>{inspectedAsset.stats.triangles.toLocaleString()}</strong>
                    <span>Meshes / Mats</span>
                    <strong>{inspectedAsset.stats.meshes} / {inspectedAsset.stats.materials}</strong>
                    <span>.blend Mode</span><strong>{inspectedAsset.blend_mode}</strong>
                  </div>
                  <div className="ed-blend-path">{inspectedAsset.blend_source}</div>
                  {inspectedAsset.aabb && (
                    <div className="ed-blend-path">
                      AABB Size: [{inspectedAsset.aabb.size.map((n) => n.toFixed(2)).join(', ')}] m
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {subView === 'character' && (
            <div className="ed-inspector-body" data-testid="editor-character-viewer-panel">
              <div className="ed-panel-head">
                <strong>CHARACTER DETAIL VIEWER</strong>
                <span className="ed-badge">VRM 1.0</span>
              </div>

              <div className="ed-hero-tabs">
                {HERO_ANIMATION_STRATEGIES.map((h) => (
                  <button
                    key={h.heroId}
                    type="button"
                    className={`ed-btn ed-btn--sm ${selectedHeroId === h.heroId ? 'ed-btn--active' : ''}`}
                    onClick={() => {
                      setSelectedHeroId(h.heroId);
                      setSelectedClip('Idle');
                      void engineRef.current?.inspectCharacter(h.heroId);
                    }}
                    data-testid={`editor-hero-${h.heroId}`}
                  >
                    {h.heroId.toUpperCase()}
                  </button>
                ))}
              </div>

              <div className="ed-subhead">MIXAMO ANIMATION CLIPS (9)</div>
              <div className="ed-clip-grid">
                {activeHeroStrategy.stateTransitions.map((st) => (
                  <button
                    key={st.clip}
                    type="button"
                    className={`ed-clip-btn ${selectedClip === st.clip ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedClip(st.clip);
                      setAnimPaused(false);
                      engineRef.current?.setCharacterClip(st.clip);
                    }}
                    data-testid={`editor-clip-${st.clip}`}
                  >
                    {st.clip}
                  </button>
                ))}
              </div>

              <div className="ed-playback-row">
                <button
                  type="button"
                  className="ed-btn ed-btn--sm"
                  onClick={() => {
                    const next = !animPaused;
                    setAnimPaused(next);
                    engineRef.current?.setViewerPlayback({ paused: next });
                  }}
                >
                  {animPaused ? '▶ Play' : '⏸ Pause'}
                </button>
                <button
                  type="button"
                  className="ed-btn ed-btn--sm"
                  onClick={() => {
                    const next = !autoRotate;
                    setAutoRotate(next);
                    engineRef.current?.setViewerPlayback({ autoRotate: next });
                  }}
                >
                  {autoRotate ? '⟳ Spin ON' : '⟳ Spin OFF'}
                </button>
                <label className="ed-speed-label">
                  {animSpeed.toFixed(1)}x
                  <input
                    type="range"
                    min={0.2}
                    max={2.0}
                    step={0.1}
                    value={animSpeed}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setAnimSpeed(v);
                      engineRef.current?.setViewerPlayback({ speed: v });
                    }}
                  />
                </label>
              </div>

              <div className="ed-subhead">ANIMATION STRATEGY MAP</div>
              <div className="ed-strategy-meta">
                Socket: <code>{activeHeroStrategy.weaponBone ?? 'None'}</code> ·
                AutoHumanBones: <code>{String(!activeHeroStrategy.disableAutoHumanBones)}</code>
              </div>
              <div className="ed-strategy-table">
                {activeHeroStrategy.stateTransitions.map((row) => (
                  <div
                    key={row.state}
                    className={`ed-strategy-row ${selectedClip === row.clip ? 'active' : ''}`}
                  >
                    <strong>{row.state}</strong>
                    <code>{row.clip}</code>
                    <span>{row.blendSec}s · {row.rule}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subView === 'shader' && (
            <div className="ed-inspector-body" data-testid="editor-shader-viewer-panel">
              <div className="ed-panel-head">
                <strong>SHADER / UV VIEWER</strong>
                <span className="ed-badge">{materialMode.toUpperCase()}</span>
              </div>

              <div className="ed-subhead">MATERIAL & UV SHADING OVERRIDE</div>
              <div className="ed-shader-grid">
                {SHADER_MODES.map((sm) => (
                  <button
                    key={sm.id}
                    type="button"
                    className={`ed-btn ed-btn--sm ${materialMode === sm.id ? 'ed-btn--active' : ''}`}
                    onClick={() => handleMaterialMode(sm.id)}
                    data-testid={`editor-shader-${sm.id}`}
                  >
                    {sm.label}
                  </button>
                ))}
              </div>

              <div className="ed-subhead">ENGINE VISUAL PIPELINE</div>
              <div className="ed-asset-card">
                <div className="ed-kv-grid">
                  <span>Post-FX</span><strong>pmndrs/postprocessing (MSAA 0)</strong>
                  <span>VFX Engine</span><strong>three.quarks BatchedRenderer</strong>
                  <span>Volumetrics</span><strong>Fresnel God-Ray GLSL</strong>
                  <span>Shadow Map</span><strong>1024px PCFSoftShadowMap</strong>
                </div>
                <button
                  type="button"
                  className="ed-btn ed-btn--cyan ed-btn--full"
                  style={{ marginTop: 8 }}
                  onClick={() => engineRef.current?.triggerQuarksBurst()}
                  data-testid="editor-quarks-burst-btn"
                >
                  ✨ Test three.quarks Particle Burst
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
