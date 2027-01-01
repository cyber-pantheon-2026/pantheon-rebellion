import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyEntityOverridesToPrefab,
  ASSET_MANIFEST,
  evaluatePrefabOverrides,
  getAllAssets,
  getAllPrefabIds,
  getAssetById,
  getPrefabById,
  HERO_ANIMATION_STRATEGIES,
  revertEntityToPrefab,
} from '../ecs/registry';
import { cloneSceneDocument, SCENE_CATALOG } from '../ecs/scenes';
import type {
  EcsTransform,
  EditorGizmoMode,
  EditorInteractionMode,
  EditorLayerFlags,
  EditorPivotMode,
  EditorSubView,
  SceneDocument,
  SceneEntityCategory,
  SceneEntityDef,
  SceneHierarchyNode,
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

type RightDockTab = 'hierarchy' | 'code';

export const SceneEditorView: React.FC<SceneEditorViewProps> = ({ onBackTitle }) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SceneEditorEngine | null>(null);

  const [sceneId, setSceneId] = useState<string>('plaza');
  const [sceneDoc, setSceneDoc] = useState<SceneDocument>(() => cloneSceneDocument('plaza'));
  const [hierarchyTree, setHierarchyTree] = useState<SceneHierarchyNode[]>([]);
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});
  const [rightTab, setRightTab] = useState<RightDockTab>('hierarchy');

  const [subView, setSubView] = useState<EditorSubView>('scene');
  const [interactionMode, setInteractionMode] = useState<EditorInteractionMode>('edit');
  const [gizmoMode, setGizmoMode] = useState<EditorGizmoMode>('translate');
  const [transformSpace, setTransformSpace] = useState<'world' | 'local'>('world');
  const [pivotMode, setPivotMode] = useState<EditorPivotMode>('pivot');
  const [snapEnabled, setSnapEnabled] = useState<boolean>(false);
  const [snapActive, setSnapActive] = useState<boolean>(false);
  const [prefabVersion, setPrefabVersion] = useState<number>(0);
  const [prefabToast, setPrefabToast] = useState<string | null>(null);
  const [layersDropdownOpen, setLayersDropdownOpen] = useState<boolean>(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedTransform, setSelectedTransform] = useState<EcsTransform | null>(null);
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
  const [copyToast, setCopyToast] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<EditorTelemetry>({
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    cameraPos: [0, 9.6, 19.6],
    loadedEntities: 0,
    colliderCount: 0,
    boundaryCount: 0,
    hardwareLayers: 6,
    snapActive: false,
    pivotMode: 'pivot',
    activeClip: 'Idle',
    activeClipTime: 0,
    activeClipDuration: 1,
    availableClips: [],
    loadingLabel: 'Booting 3D Scene Editor...',
    postPipelineLabel: 'pmndrs/postprocessing (MSAA 4× + SMAA HIGH)',
  });

  const allAssets = useMemo(() => getAllAssets(), []);
  const allPrefabIds = useMemo(() => getAllPrefabIds(), []);

  // Mount SceneEditorEngine ONCE (starts in Edit Mode so users can click & move ANY object immediately!)
  useEffect(() => {
    const host = viewportRef.current;
    if (!host) return;
    const eng = new SceneEditorEngine(host, {
      onSelectEntity: (nid, transform) => {
        setSelectedNodeId(nid);
        setSelectedTransform(transform ?? null);
        // Auto-expand parent baked node when a sub-mesh is clicked in 3D Viewport!
        if (nid && nid.includes('::')) {
          const parentId = nid.split('::')[0];
          setExpandedNodes((prev) => ({ ...prev, [parentId]: true }));
        }
      },
      onEntityTransformChanged: (nid, transform) => {
        setSelectedTransform(transform);
        setSceneDoc((prev) => {
          const isEntity = prev.entities.some((e) => e.id === nid);
          if (isEntity) {
            return {
              ...prev,
              entities: prev.entities.map((e) => (e.id === nid ? { ...e, transform } : e)),
            };
          }
          return {
            ...prev,
            nodeOverrides: {
              ...(prev.nodeOverrides ?? {}),
              [nid]: transform,
            },
          };
        });
      },
      onHierarchyChanged: (tree) => {
        setHierarchyTree(tree);
        // Expand baked scene root by default so users immediately see sub-objects!
        const bakedRoot = tree.find((n) => n.children.length > 0);
        if (bakedRoot) {
          setExpandedNodes((prev) => ({ ...prev, [bakedRoot.id]: true }));
        }
      },
      onToolStateChanged: (st) => {
        setTransformSpace(st.space);
        setPivotMode(st.pivotMode);
        setSnapEnabled(st.snapEnabled);
        setSnapActive(st.snapActive);
      },
      onTelemetry: (t) => setTelemetry(t),
    });
    engineRef.current = eng;
    eng.setInteractionMode('edit');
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
    setSelectedNodeId(null);
    setSelectedTransform(null);
    engineRef.current?.setSubView('scene');
    void engineRef.current?.loadScene(fresh);
  }, []);

  const handleSubViewChange = useCallback(
    (next: EditorSubView) => {
      setSubView(next);
      setLayersDropdownOpen(false);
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

  const handleSelectTool = useCallback((mode: EditorInteractionMode, gizmo?: EditorGizmoMode) => {
    setInteractionMode(mode);
    engineRef.current?.setInteractionMode(mode);
    if (gizmo) {
      setGizmoMode(gizmo);
      engineRef.current?.setGizmoMode(gizmo);
    }
  }, []);

  const handleToggleSpace = useCallback(() => {
    setTransformSpace((prev) => {
      const next = prev === 'world' ? 'local' : 'world';
      engineRef.current?.setTransformSpace(next);
      return next;
    });
  }, []);

  const handleTogglePivot = useCallback(() => {
    setPivotMode((prev) => {
      const next: EditorPivotMode = prev === 'pivot' ? 'center' : 'pivot';
      engineRef.current?.setPivotMode(next);
      return next;
    });
  }, []);

  const handleToggleSnap = useCallback(() => {
    setSnapEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setSnapEnabled(next);
      setSnapActive(next);
      return next;
    });
  }, []);

  const handleMaterialMode = useCallback((m: MaterialDebugMode) => {
    setMaterialMode(m);
    engineRef.current?.setMaterialMode(m);
  }, []);

  const handleSelectTreeNode = useCallback((nodeId: string, focus = false) => {
    setSelectedNodeId(nodeId);
    engineRef.current?.selectEntity(nodeId);
    if (focus) engineRef.current?.focusEntity(nodeId);
  }, []);

  const handleAddPrefabEntity = useCallback(() => {
    const pref = getPrefabById(addPrefabId);
    if (!pref) return;
    const scaleArr =
      (pref.components.Transform?.scale as [number, number, number] | undefined) ?? [1, 1, 1];
    const cat: SceneEntityCategory =
      addPrefabId.includes('hero') || addPrefabId.includes('enemy') ? 'living' : 'prop';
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
      if (!selectedNodeId || !selectedTransform) return;
      const val = Number(raw);
      if (!Number.isFinite(val)) return;
      const nextT: EcsTransform = {
        position: [...selectedTransform.position] as [number, number, number],
        rotationDeg: [...selectedTransform.rotationDeg] as [number, number, number],
        scale: [...selectedTransform.scale] as [number, number, number],
      };
      nextT[field][axis] = val;
      setSelectedTransform(nextT);
      engineRef.current?.updateEntityTransform(selectedNodeId, nextT);
      setSceneDoc((prev) => {
        const isEntity = prev.entities.some((e) => e.id === selectedNodeId);
        if (isEntity) {
          return {
            ...prev,
            entities: prev.entities.map((e) =>
              e.id === selectedNodeId ? { ...e, transform: nextT } : e,
            ),
          };
        }
        return {
          ...prev,
          nodeOverrides: {
            ...(prev.nodeOverrides ?? {}),
            [selectedNodeId]: nextT,
          },
        };
      });
    },
    [selectedNodeId, selectedTransform],
  );

  const handleCopySceneJson = useCallback(() => {
    const text = JSON.stringify(sceneDoc, null, 2);
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopyToast('Copied!');
    window.setTimeout(() => setCopyToast(null), 1800);
  }, [sceneDoc]);

  const selectedEntity = useMemo(
    () => sceneDoc.entities.find((e) => e.id === selectedNodeId) ?? null,
    [sceneDoc.entities, selectedNodeId],
  );
  const prefabOverrideStatus = useMemo(
    () => evaluatePrefabOverrides(selectedEntity),
    // prefabVersion triggers re-eval after Apply to Prefab mutates prototype defaults
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedEntity, prefabVersion],
  );

  const handleRevertPrefab = useCallback(() => {
    if (!selectedEntity || !selectedEntity.prefabId) return;
    const reverted = revertEntityToPrefab(selectedEntity);
    engineRef.current?.updateEntityTransform(reverted.id, reverted.transform);
    setSelectedTransform(reverted.transform);
    setSceneDoc((prev) => ({
      ...prev,
      entities: prev.entities.map((e) => (e.id === reverted.id ? reverted : e)),
    }));
    setPrefabToast('Reverted to Prefab (Root Pos/Rot kept)');
    window.setTimeout(() => setPrefabToast(null), 2000);
  }, [selectedEntity]);

  const handleApplyToPrefab = useCallback(() => {
    if (!selectedEntity || !selectedEntity.prefabId) return;
    const targetPrefabId = selectedEntity.prefabId;
    if (!applyEntityOverridesToPrefab(selectedEntity)) return;

    // Propagate updated Prefab scale/components to all un-overridden instances (preserving every instance's root Pos/Rot!)
    setSceneDoc((prev) => {
      const nextEntities = prev.entities.map((ent) => {
        if (ent.prefabId !== targetPrefabId) return ent;
        const updated = revertEntityToPrefab(ent);
        engineRef.current?.updateEntityTransform(updated.id, updated.transform);
        return updated;
      });
      return { ...prev, entities: nextEntities };
    });
    setPrefabVersion((v) => v + 1);
    setPrefabToast(`Applied to ${targetPrefabId}`);
    window.setTimeout(() => setPrefabToast(null), 2000);
  }, [selectedEntity]);
  const selectedTreeNode = useMemo(() => {
    for (const root of hierarchyTree) {
      if (root.id === selectedNodeId) return root;
      const sub = root.children.find((c) => c.id === selectedNodeId);
      if (sub) return sub;
    }
    return null;
  }, [hierarchyTree, selectedNodeId]);

  const handleInspectSelectedInModelViewer = useCallback(() => {
    const key = selectedEntity?.prefabId ?? selectedEntity?.assetId;
    if (!key) return;
    setSelectedModelKey(key);
    setSubView('model');
    engineRef.current?.setSubView('model');
    void engineRef.current?.inspectAssetOrPrefab(key);
  }, [selectedEntity]);

  const inspectedPrefab = getPrefabById(selectedModelKey);
  const inspectedAsset = getAssetById(inspectedPrefab?.asset ?? selectedModelKey);
  const activeHeroStrategy = useMemo(
    () =>
      HERO_ANIMATION_STRATEGIES.find((s) => s.heroId === selectedHeroId) ??
      HERO_ANIMATION_STRATEGIES[0],
    [selectedHeroId],
  );

  const activeLayerCount = Object.values(layers).filter(Boolean).length;

  return (
    <div className="rebellion-editor-root" data-testid="scene-editor-screen">
      {/* TOP COMPACT STUDIO RIBBON */}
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
              ['scene', '🗺 Scene'],
              ['model', '📦 Model / Prefab'],
              ['character', '💃 Character'],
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
          <span className="ed-badge">{ASSET_MANIFEST.blend_coverage} .blend</span>
          <span className="ed-telemetry-pill" data-testid="editor-telemetry">
            {telemetry.fps} FPS · {telemetry.drawCalls} DC · {(telemetry.triangles / 1000).toFixed(1)}k △
          </span>
        </div>
      </header>

      {/* UNITY 2-PANE WORKBENCH: MASSIVE GL VIEWPORT (1fr) + RIGHT STUDIO DOCK (348px) */}
      <div className="ed-workbench ed-workbench--unity">
        {/* LEFT/CENTER: FULL-EXPANSE 3D GL VIEWPORT WITH UNITY FLOATING TOOLBARS */}
        <main className="ed-viewport-wrap">
          <div ref={viewportRef} className="ed-viewport-canvas" data-testid="editor-3d-viewport" />

          {/* UNITY FLOATING TOP SCENE OVERLAY BAR (Pivot/Space + Layers ▾ + Prefab Spawn) */}
          {subView === 'scene' && (
            <div className="ed-unity-topbar" data-testid="editor-unity-topbar">
              <div className="ed-unity-group">
                <button
                  type="button"
                  className={`ed-u-btn ${interactionMode === 'view' ? 'active' : ''}`}
                  onClick={() => handleSelectTool('view')}
                  data-testid="editor-mode-view"
                >
                  👁 View
                </button>
                <button
                  type="button"
                  className={`ed-u-btn ${interactionMode === 'edit' ? 'active' : ''}`}
                  onClick={() => handleSelectTool('edit', gizmoMode)}
                  data-testid="editor-mode-edit"
                >
                  ✏ Edit
                </button>
              </div>

              <div className="ed-unity-group">
                <button
                  type="button"
                  className="ed-u-btn"
                  onClick={handleToggleSpace}
                  title="Toggle Global / Local Space (X)"
                  data-testid="editor-space-btn"
                >
                  🌐 {transformSpace === 'world' ? 'Global' : 'Local'}
                </button>

                <button
                  type="button"
                  className={`ed-u-btn ${pivotMode === 'center' ? 'active' : ''}`}
                  onClick={handleTogglePivot}
                  title="Toggle Pivot / Bounds Center (Z)"
                  data-testid="editor-pivot-btn"
                >
                  ⌖ {pivotMode === 'pivot' ? 'Pivot' : 'Center'}
                </button>

                <button
                  type="button"
                  className={`ed-u-btn ${snapActive || snapEnabled ? 'active' : ''}`}
                  onClick={handleToggleSnap}
                  title="Grid / Angle / Scale Snap (0.25m · 15° · 0.1× — Hold Ctrl)"
                  data-testid="editor-snap-btn"
                >
                  🧲 {snapActive || snapEnabled ? 'Snap ON' : 'Snap'}
                </button>

                <div className="ed-layers-anchor">
                  <button
                    type="button"
                    className={`ed-u-btn ${layersDropdownOpen ? 'active' : ''}`}
                    onClick={() => setLayersDropdownOpen((v) => !v)}
                    data-testid="editor-layers-dropdown-btn"
                  >
                    ⊞ Layers ({activeLayerCount}/10 · {telemetry.hardwareLayers}L HW) ▾
                  </button>

                  {layersDropdownOpen && (
                    <div className="ed-layers-popover" data-testid="editor-layers-popover">
                      <div className="ed-layers-popover__head">
                        <strong>SCENE LAYERS</strong>
                        <span>
                          COL {telemetry.colliderCount} + BND {telemetry.boundaryCount}
                        </span>
                      </div>
                      {LAYER_META.map((item) => (
                        <label
                          key={item.key}
                          className="ed-layers-check"
                          data-testid={`editor-layer-${item.key}`}
                        >
                          <input
                            type="checkbox"
                            checked={layers[item.key]}
                            onChange={() => handleToggleLayer(item.key)}
                          />
                          <i style={{ background: item.color }} />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="ed-unity-group ed-unity-spawn">
                <select
                  className="ed-u-select"
                  value={addPrefabId}
                  onChange={(e) => setAddPrefabId(e.target.value)}
                  aria-label="Prefab to spawn"
                >
                  {allPrefabIds.map((pid) => (
                    <option key={pid} value={pid}>
                      {pid}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="ed-u-btn ed-u-btn--accent"
                  onClick={handleAddPrefabEntity}
                  data-testid="editor-spawn-prefab-btn"
                >
                  + Spawn
                </button>
              </div>

              <div className="ed-cam-hint">
                Click Pick · F Focus · Ctrl Snap · Z Pivot · X Space · CAM ({telemetry.cameraPos.join(', ')})
              </div>
            </div>
          )}

          {/* UNITY FLOATING LEFT VERTICAL TOOL DOCK (Hand / Move / Rotate / Scale / Focus) */}
          {subView === 'scene' && (
            <div className="ed-unity-toolstrip" data-testid="editor-unity-toolstrip">
              <div className="ed-unity-toolstrip__grip" aria-hidden="true">═</div>
              <button
                type="button"
                title="View / Hand Orbit"
                className={`ed-tool-icon ${interactionMode === 'view' ? 'active' : ''}`}
                onClick={() => handleSelectTool('view')}
                data-testid="editor-tool-hand"
              >
                ✋
              </button>
              <button
                type="button"
                title="Move Tool (Translate)"
                className={`ed-tool-icon ${interactionMode === 'edit' && gizmoMode === 'translate' ? 'active' : ''}`}
                onClick={() => handleSelectTool('edit', 'translate')}
                data-testid="editor-tool-translate"
              >
                ✥
              </button>
              <button
                type="button"
                title="Rotate Tool"
                className={`ed-tool-icon ${interactionMode === 'edit' && gizmoMode === 'rotate' ? 'active' : ''}`}
                onClick={() => handleSelectTool('edit', 'rotate')}
                data-testid="editor-tool-rotate"
              >
                ⟳
              </button>
              <button
                type="button"
                title="Scale Tool"
                className={`ed-tool-icon ${interactionMode === 'edit' && gizmoMode === 'scale' ? 'active' : ''}`}
                onClick={() => handleSelectTool('edit', 'scale')}
                data-testid="editor-tool-scale"
              >
                ⤢
              </button>
              <button
                type="button"
                title="Focus Selected Object"
                className="ed-tool-icon"
                disabled={!selectedNodeId}
                onClick={() => selectedNodeId && engineRef.current?.focusEntity(selectedNodeId)}
                data-testid="editor-tool-focus"
              >
                🎯
              </button>
            </div>
          )}

          {/* Collision Legend Overlay when Colliders Layer is ON */}
          {subView === 'scene' && layers.colliders && (
            <div className="ed-collision-legend" data-testid="editor-collision-legend">
              <span><i style={{ background: '#ef4444' }} /> Wall / OBB</span>
              <span><i style={{ background: '#f97316' }} /> Jump Platform</span>
              <span><i style={{ background: '#a855f7' }} /> Ceiling</span>
              <span><i style={{ background: '#ec4899' }} /> Boundary Clamp</span>
              <span><i style={{ background: '#22d3ee' }} /> Trigger</span>
            </div>
          )}

          {telemetry.loadingLabel && (
            <div className="ed-loading-pill">{telemetry.loadingLabel}</div>
          )}
        </main>

        {/* RIGHT STUDIO DOCK: [🌳 Hierarchy | { } Code] + TRANSFORM INSPECTOR */}
        <aside className="ed-sidebar ed-sidebar--right ed-sidebar--unity-right">
          {subView === 'scene' && (
            <>
              {/* DUAL TAB BAR: HIERARCHY TREE vs CODE (scene.json) */}
              <div className="ed-right-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'hierarchy'}
                  className={`ed-right-tab ${rightTab === 'hierarchy' ? 'active' : ''}`}
                  onClick={() => setRightTab('hierarchy')}
                  data-testid="editor-right-tab-hierarchy"
                >
                  🌳 Hierarchy ({hierarchyTree.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'code'}
                  className={`ed-right-tab ${rightTab === 'code' ? 'active' : ''}`}
                  onClick={() => setRightTab('code')}
                  data-testid="editor-right-tab-code"
                >
                  {'{ }'} Code (scene.json)
                </button>
              </div>

              {rightTab === 'hierarchy' ? (
                <div className="ed-unity-dock-body">
                  {/* EXPANDABLE UNITY TREE VIEW (ECS ENTITIES + INDIVIDUAL .GLB SUB-OBJECTS!) */}
                  <div className="ed-tree-wrap" data-testid="editor-hierarchy-tree">
                    {hierarchyTree.map((node) => {
                      const hasKids = node.children.length > 0;
                      const isExpanded = Boolean(expandedNodes[node.id]);
                      const isSel = selectedNodeId === node.id;
                      return (
                        <div key={node.id} className="ed-tree-group">
                          <div className={`ed-tree-row ${isSel ? 'selected' : ''}`}>
                            {hasKids ? (
                              <button
                                type="button"
                                className="ed-tree-caret"
                                onClick={() =>
                                  setExpandedNodes((prev) => ({
                                    ...prev,
                                    [node.id]: !prev[node.id],
                                  }))
                                }
                                data-testid={`editor-tree-toggle-${node.id}`}
                              >
                                {isExpanded ? '▾' : '▸'}
                              </button>
                            ) : (
                              <span className="ed-tree-caret ed-tree-caret--empty" />
                            )}
                            <button
                              type="button"
                              className="ed-tree-btn"
                              onClick={() => handleSelectTreeNode(node.id, false)}
                              onDoubleClick={() => handleSelectTreeNode(node.id, true)}
                              data-testid={`editor-entity-${node.id}`}
                            >
                              <span className={`ed-cat-tag ed-cat--${node.category}`}>
                                {node.category}
                              </span>
                              <span className="ed-entity-name">{node.name}</span>
                              {hasKids && (
                                <span className="ed-tree-count">{node.children.length}</span>
                              )}
                            </button>
                          </div>

                          {hasKids && isExpanded && (
                            <div className="ed-tree-children">
                              {node.children.map((sub) => {
                                const subSel = selectedNodeId === sub.id;
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    className={`ed-tree-subrow ${subSel ? 'selected' : ''}`}
                                    onClick={() => handleSelectTreeNode(sub.id, false)}
                                    onDoubleClick={() => handleSelectTreeNode(sub.id, true)}
                                    data-testid={`editor-subnode-${sub.name}`}
                                  >
                                    <span className="ed-sub-dot">◇</span>
                                    <span className="ed-entity-name">{sub.name}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* LIVE TRANSFORM INSPECTOR */}
                  <div className="ed-inspector-pane" data-testid="editor-entity-inspector">
                    <div className="ed-panel-head">
                      <strong>INSPECTOR</strong>
                      <span className="ed-badge">
                        {selectedTreeNode?.isSubObject ? 'SUB-MESH' : interactionMode.toUpperCase()}
                      </span>
                    </div>

                    {selectedNodeId && selectedTransform ? (
                      <div className="ed-inspector-body">
                        <div className="ed-prop-title" data-testid="editor-selected-name">
                          {selectedTreeNode?.name ?? selectedNodeId}
                        </div>
                        <div className="ed-prop-meta">
                          Node: <code>{selectedNodeId}</code>
                        </div>

                        {selectedEntity && (selectedEntity.prefabId || selectedEntity.assetId) && (
                          <button
                            type="button"
                            className="ed-btn ed-btn--cyan ed-btn--full"
                            onClick={handleInspectSelectedInModelViewer}
                            data-testid="editor-open-model-viewer-btn"
                          >
                            📦 Open in Model / Prefab Viewer
                          </button>
                        )}

                        {(['position', 'rotationDeg', 'scale'] as const).map((field) => {
                          const isOverridden =
                            field === 'scale' && prefabOverrideStatus.scaleOverridden;
                          return (
                            <div
                              key={field}
                              className={`ed-vec-group ${isOverridden ? 'ed-vec-group--override' : ''}`}
                            >
                              <label className="ed-vec-label">
                                {field === 'position'
                                  ? 'POSITION (X / Y / Z)'
                                  : field === 'rotationDeg'
                                    ? 'ROTATION (°)'
                                    : 'SCALE'}
                                {isOverridden && (
                                  <span className="ed-override-pill" data-testid="editor-scale-override-pill">
                                    ● OVERRIDE
                                  </span>
                                )}
                              </label>
                              <div className="ed-vec-inputs">
                                {([0, 1, 2] as const).map((axis) => (
                                  <input
                                    key={axis}
                                    type="number"
                                    step={field === 'rotationDeg' ? 5 : 0.25}
                                    value={selectedTransform[field][axis]}
                                    onChange={(e) =>
                                      handleNumericTransform(field, axis, e.target.value)
                                    }
                                    className="ed-num-input"
                                    data-testid={`editor-input-${field}-${axis}`}
                                  />
                                ))}
                              </div>
                            </div>
                          );
                        })}

                        {prefabOverrideStatus.isPrefabInstance && selectedEntity && (
                          <div className="ed-prefab-bar" data-testid="editor-prefab-bar">
                            <div className="ed-prefab-bar__meta">
                              <span>
                                🧩 Prefab: <code>{selectedEntity.prefabId}</code>
                              </span>
                              <span className="ed-prefab-bar__rule">
                                {prefabOverrideStatus.hasOverrides
                                  ? `Overrides: ${[
                                      prefabOverrideStatus.scaleOverridden ? 'Scale' : null,
                                      ...prefabOverrideStatus.overriddenComponents,
                                    ]
                                      .filter(Boolean)
                                      .join(', ')}`
                                  : 'Synced (Root Pos/Rot = Local)'}
                              </span>
                            </div>
                            <div className="ed-prefab-bar__actions">
                              <button
                                type="button"
                                className="ed-btn ed-btn--sm ed-btn--ghost"
                                disabled={!prefabOverrideStatus.hasOverrides}
                                onClick={handleRevertPrefab}
                                data-testid="editor-prefab-revert"
                              >
                                ↺ Revert
                              </button>
                              <button
                                type="button"
                                className="ed-btn ed-btn--sm ed-btn--cyan"
                                disabled={!prefabOverrideStatus.hasOverrides}
                                onClick={handleApplyToPrefab}
                                data-testid="editor-prefab-apply"
                              >
                                ⬆ Apply to Prefab
                              </button>
                            </div>
                            {prefabToast && (
                              <div className="ed-prefab-toast" data-testid="editor-prefab-toast">
                                ✓ {prefabToast}
                              </div>
                            )}
                          </div>
                        )}

                        {selectedEntity && (
                          <>
                            <div className="ed-subhead">ECS COMPONENTS</div>
                            <pre className="ed-mini-json">
                              {JSON.stringify(selectedEntity.components, null, 2)}
                            </pre>
                          </>
                        )}

                        {selectedEntity && selectedEntity.category !== 'baked' && (
                          <button
                            type="button"
                            className="ed-btn ed-btn--danger ed-btn--full"
                            onClick={() => {
                              engineRef.current?.removeEntity(selectedEntity.id);
                              setSceneDoc((prev) => ({
                                ...prev,
                                entities: prev.entities.filter((e) => e.id !== selectedEntity.id),
                              }));
                              setSelectedNodeId(null);
                              setSelectedTransform(null);
                            }}
                          >
                            🗑 Delete Entity
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="ed-empty-hint">
                        Click <strong>any individual 3D object</strong> in the viewport (buildings,
                        fountain, benches, heroes, crates) or pick a node in{' '}
                        <strong>🌳 Hierarchy</strong> to attach the Move / Rotate / Scale Gizmo!
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* CODE TAB: LIVE scene.json */
                <div className="ed-code-pane" data-testid="editor-code-pane">
                  <div className="ed-code-head">
                    <strong>scene.json ({sceneDoc.sceneId})</strong>
                    <button type="button" className="ed-btn ed-btn--sm ed-btn--cyan" onClick={handleCopySceneJson}>
                      {copyToast ?? '📋 Copy JSON'}
                    </button>
                  </div>
                  <pre className="ed-json-pre">{JSON.stringify(sceneDoc, null, 2)}</pre>
                </div>
              )}
            </>
          )}

          {subView === 'model' && (
            <div className="ed-inspector-body" data-testid="editor-model-viewer-panel">
              <div className="ed-panel-head">
                <strong>MODEL / PREFAB VIEWER</strong>
                <span className="ed-badge">
                  {allAssets.length} GLB · {allPrefabIds.length} PREFAB
                </span>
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
                      <span>
                        {a.file_size_mb} MB · {(a.stats.triangles / 1000).toFixed(1)}k △
                      </span>
                    </button>
                  ))}
              </div>

              {inspectedAsset && (
                <div className="ed-asset-card">
                  <div className="ed-prop-title">{inspectedAsset.label}</div>
                  <div className="ed-kv-grid">
                    <span>Format</span>
                    <strong>{inspectedAsset.format.toUpperCase()}</strong>
                    <span>Triangles</span>
                    <strong>{inspectedAsset.stats.triangles.toLocaleString()}</strong>
                    <span>Meshes / Mats</span>
                    <strong>
                      {inspectedAsset.stats.meshes} / {inspectedAsset.stats.materials}
                    </strong>
                    <span>.blend Mode</span>
                    <strong>{inspectedAsset.blend_mode}</strong>
                  </div>
                  <div className="ed-blend-path">{inspectedAsset.blend_source}</div>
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
              <div className="ed-strategy-table">
                {activeHeroStrategy.stateTransitions.map((row) => (
                  <div
                    key={row.state}
                    className={`ed-strategy-row ${selectedClip === row.clip ? 'active' : ''}`}
                  >
                    <strong>{row.state}</strong>
                    <code>{row.clip}</code>
                    <span>
                      {row.blendSec}s · {row.rule}
                    </span>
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
                  <span>Post-FX</span>
                  <strong>{telemetry.postPipelineLabel}</strong>
                  <span>VFX Engine</span>
                  <strong>three.quarks BatchedRenderer</strong>
                  <span>Volumetrics</span>
                  <strong>Fresnel God-Ray GLSL</strong>
                  <span>Shadow Map</span>
                  <strong>1024px PCFSoftShadowMap</strong>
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
