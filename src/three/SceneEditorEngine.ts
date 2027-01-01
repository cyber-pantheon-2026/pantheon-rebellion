import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getAssetById, getPrefabById, HERO_ANIMATION_STRATEGIES } from '../ecs/registry';
import type {
  EcsTransform,
  EditorGizmoMode,
  EditorInteractionMode,
  EditorLayerFlags,
  EditorPivotMode,
  EditorSubView,
  SceneDocument,
  SceneEntityDef,
  SceneHierarchyNode,
} from '../ecs/types';
import { getCachedAssetUrl } from '../engine/assetCache';
import type { HeroId, MaterialDebugMode } from '../types/game';
import { UnityDebugVisualizer } from './debugVisualizer';
import { loadHeroModel, type HeroAnimName, type HeroModelHandle } from './heroModels';
import { QuarksVfxRig } from './quarksVfx';
import {
  configureEditorCameraLayers,
  configureEditorRaycasterLayers,
  RENDER_LAYERS,
  setObjectLayerRecursive,
} from './renderLayers';
import {
  createSafePostPipeline,
  createSkyStudioEnvironment,
  isSoftwareRenderer,
  setSharedPrimoSunDirection,
  upgradeMaterialVisuals,
} from './visualPipeline';
import { VolumetricLightRig } from './volumetricLighting';
import { createSafeWebGLRenderer } from './webglFactory';

export interface EditorTelemetry {
  fps: number;
  drawCalls: number;
  triangles: number;
  cameraPos: [number, number, number];
  loadedEntities: number;
  colliderCount: number;
  boundaryCount: number;
  hardwareLayers: number;
  snapActive: boolean;
  pivotMode: EditorPivotMode;
  activeClip: string;
  activeClipTime: number;
  activeClipDuration: number;
  availableClips: string[];
  loadingLabel: string | null;
  postPipelineLabel: string;
}

export interface SceneEditorCallbacks {
  onSelectEntity: (entityId: string | null, transform?: EcsTransform | null) => void;
  onEntityTransformChanged: (entityId: string, transform: EcsTransform) => void;
  onHierarchyChanged?: (tree: SceneHierarchyNode[]) => void;
  onToolStateChanged?: (state: {
    space: 'world' | 'local';
    pivotMode: EditorPivotMode;
    snapEnabled: boolean;
    snapActive: boolean;
  }) => void;
  onTelemetry: (telemetry: EditorTelemetry) => void;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export class SceneEditorEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: SceneEditorCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly post: ReturnType<typeof createSafePostPipeline>;
  private readonly gltfLoader = new GLTFLoader();
  private readonly debugViz = new UnityDebugVisualizer();
  private readonly transformControls: TransformControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  // Scene mode containers
  private readonly sceneRoot = new THREE.Group();
  private readonly gridHelper = new THREE.GridHelper(120, 60, 0x38bdf8, 0x1e293b);
  private readonly axesHelper = new THREE.AxesHelper(6);
  private readonly entityObjects = new Map<string, THREE.Object3D>();
  private readonly selectableObjects = new Map<string, THREE.Object3D>();
  private readonly entityDefs = new Map<string, SceneEntityDef>();
  private hierarchyTree: SceneHierarchyNode[] = [];
  private gizmoWasDragging = false;
  private transformSpace: 'world' | 'local' = 'world';
  private pivotMode: EditorPivotMode = 'pivot';
  private snapEnabled = false;
  private ctrlSnapHeld = false;
  private readonly centerProxy = new THREE.Group();
  private centerDragState: {
    proxyStartPos: THREE.Vector3;
    proxyStartQuat: THREE.Quaternion;
    proxyStartScale: THREE.Vector3;
    objStartPos: THREE.Vector3;
    objStartQuat: THREE.Quaternion;
    objStartScale: THREE.Vector3;
  } | null = null;
  private selectionBox: THREE.BoxHelper | null = null;
  private volumetricRig: VolumetricLightRig | null = null;
  private quarksVfx: QuarksVfxRig | null = null;
  private envTex: THREE.Texture | null = null;

  // Dedicated Model / Character Turntable stage
  private readonly viewerRoot = new THREE.Group();
  private readonly turntableGroup = new THREE.Group();
  private viewerModelObj: THREE.Object3D | null = null;
  private viewerHeroRig: HeroModelHandle | null = null;
  private viewerAutoRotate = true;
  private viewerAnimPaused = false;
  private viewerAnimSpeed = 1.0;
  private viewerActiveClip: HeroAnimName = 'Idle';
  private viewerAvailableClips: string[] = [];

  // Lighting
  private readonly hemiLight = new THREE.HemisphereLight(0xc7d2fe, 0x1e1b4b, 0.72);
  private readonly dirLight = new THREE.DirectionalLight(0xffcf99, 2.7);

  // State
  private currentDoc: SceneDocument | null = null;
  private subView: EditorSubView = 'scene';
  private interactionMode: EditorInteractionMode = 'view';
  private gizmoMode: EditorGizmoMode = 'translate';
  private selectedEntityId: string | null = null;
  private materialMode: MaterialDebugMode = 'lit';
  private loadingLabel: string | null = null;
  private loadGeneration = 0;

  private layers: EditorLayerFlags = {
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
  };

  // Free Camera state (WASD + Q/E + Drag Look)
  private camYaw = 0.25;
  private camPitch = -0.34;
  private readonly keys = new Set<string>();
  private draggingLook = false;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointer = { x: 0, y: 0 };

  // Loop & Telemetry
  private rafId = 0;
  private disposed = false;
  private lastTs = performance.now();
  private elapsed = 0;
  private telemetryAccum = 0;
  private fpsWindowMs = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: SceneEditorCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    const w = Math.max(2, container.clientWidth || window.innerWidth);
    const h = Math.max(2, container.clientHeight || window.innerHeight);

    const { renderer, tier } = createSafeWebGLRenderer(true);
    this.renderer = renderer;
    const softwareGpu = isSoftwareRenderer(this.renderer);
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, softwareGpu ? 1.0 : 2.0));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.info.autoReset = false;
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(54, w / h, 0.1, 450);
    configureEditorCameraLayers(this.camera);
    configureEditorRaycasterLayers(this.raycaster);
    this.camera.position.set(16, 14, 28);
    this.applyCameraEuler();

    this.scene.background = new THREE.Color('#0b1020');
    this.envTex = createSkyStudioEnvironment(this.renderer, '#1a2342', '#e08e68', '#141226');
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.6;

    this.dirLight.position.set(22, 24, 16);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.bias = -0.0002;
    this.dirLight.shadow.normalBias = 0.04;
    this.scene.add(this.hemiLight, this.dirLight, this.dirLight.target);

    this.gridHelper.position.y = 0.01;
    this.gridHelper.userData.__skipMaterialDebug = true;
    this.axesHelper.userData.__skipMaterialDebug = true;
    setObjectLayerRecursive(this.gridHelper, RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
    setObjectLayerRecursive(this.axesHelper, RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
    this.scene.add(this.gridHelper, this.axesHelper);

    this.centerProxy.name = 'Editor_Center_Pivot_Proxy';
    this.centerProxy.userData.__skipMaterialDebug = true;
    setObjectLayerRecursive(this.centerProxy, RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
    this.scene.add(this.centerProxy);

    this.sceneRoot.name = 'Editor_Scene_Root';
    this.scene.add(this.sceneRoot);
    this.debugViz.root.userData.__skipMaterialDebug = true;
    setObjectLayerRecursive(this.debugViz.root, RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
    this.scene.add(this.debugViz.root);
    this.debugViz.setShowColliders(true);

    // Studio Turntable Viewer root (hidden while in 'scene' subView)
    this.viewerRoot.name = 'Editor_Viewer_Root';
    this.viewerRoot.visible = false;
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 2.35, 0.18, 48),
      new THREE.MeshStandardMaterial({
        color: 0x161f33,
        metalness: 0.72,
        roughness: 0.28,
      }),
    );
    pedestal.position.y = -0.09;
    pedestal.receiveShadow = true;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.05, 2.15, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.01;
    this.viewerRoot.add(pedestal, ring, this.turntableGroup);
    this.scene.add(this.viewerRoot);

    // TransformControls for Edit Mode (with Unity 6 Grid/Angle/Scale Snap + Pivot/Center Proxy!)
    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setMode('translate');
    this.transformControls.setSize(0.85);
    const tcHelper = this.transformControls.getHelper();
    tcHelper.visible = false;
    tcHelper.userData.__skipMaterialDebug = true;
    tcHelper.traverse((ch) => {
      ch.userData.__skipMaterialDebug = true;
    });
    setObjectLayerRecursive(tcHelper, RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
    // CRITICAL: Enable EDITOR_GIZMO_DEBUG layer on TransformControls' internal raycaster
    // so pointer hover & drag hit every X/Y/Z axis handle!
    this.transformControls.getRaycaster().layers.enable(RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
    this.transformControls.enabled = false;
    this.transformControls.addEventListener('dragging-changed', (ev) => {
      if (ev.value) {
        this.draggingLook = false;
        this.gizmoWasDragging = true;
        if (this.pivotMode === 'center' && this.selectedEntityId) {
          const obj = this.selectableObjects.get(this.selectedEntityId);
          if (obj) {
            this.centerDragState = {
              proxyStartPos: this.centerProxy.position.clone(),
              proxyStartQuat: this.centerProxy.quaternion.clone(),
              proxyStartScale: this.centerProxy.scale.clone(),
              objStartPos: obj.position.clone(),
              objStartQuat: obj.quaternion.clone(),
              objStartScale: obj.scale.clone(),
            };
          }
        }
      } else {
        this.centerDragState = null;
        if (this.pivotMode === 'center' && this.selectedEntityId) {
          const obj = this.selectableObjects.get(this.selectedEntityId);
          if (obj) this.syncCenterProxyToObject(obj);
        }
      }
    });
    this.transformControls.addEventListener('objectChange', () => {
      if (!this.selectedEntityId) return;
      const obj = this.selectableObjects.get(this.selectedEntityId);
      if (!obj) return;

      if (this.pivotMode === 'center' && this.centerDragState) {
        const st = this.centerDragState;
        const deltaPos = this.centerProxy.position.clone().sub(st.proxyStartPos);
        const deltaQuat = this.centerProxy.quaternion
          .clone()
          .multiply(st.proxyStartQuat.clone().invert());
        const scaleRatio = new THREE.Vector3(
          st.proxyStartScale.x !== 0 ? this.centerProxy.scale.x / st.proxyStartScale.x : 1,
          st.proxyStartScale.y !== 0 ? this.centerProxy.scale.y / st.proxyStartScale.y : 1,
          st.proxyStartScale.z !== 0 ? this.centerProxy.scale.z / st.proxyStartScale.z : 1,
        );
        const relOffset = st.objStartPos.clone().sub(st.proxyStartPos);
        relOffset.multiply(scaleRatio).applyQuaternion(deltaQuat);
        obj.position.copy(st.proxyStartPos).add(deltaPos).add(relOffset);
        obj.quaternion.copy(deltaQuat).multiply(st.objStartQuat);
        obj.scale.set(
          st.objStartScale.x * scaleRatio.x,
          st.objStartScale.y * scaleRatio.y,
          st.objStartScale.z * scaleRatio.z,
        );
        obj.updateMatrixWorld();
      }

      this.selectionBox?.update();
      const nextTransform = this.readObjectTransform(obj);
      const def = this.entityDefs.get(this.selectedEntityId);
      if (def) {
        def.transform = nextTransform;
      } else if (this.currentDoc) {
        this.currentDoc.nodeOverrides = {
          ...(this.currentDoc.nodeOverrides ?? {}),
          [this.selectedEntityId]: nextTransform,
        };
      }
      this.callbacks.onEntityTransformChanged(this.selectedEntityId, nextTransform);
    });
    this.scene.add(this.transformControls.getHelper());

    // AAA Multi-Layer AA + Linear HDR Post-Processing Pipeline (MSAA 4x hw + AgX + SMAA HIGH)
    this.post = createSafePostPipeline(this.renderer, this.scene, this.camera, tier, 1.06, true, 'smaa', 4);
    this.post.setSize(w, h);

    this.quarksVfx = new QuarksVfxRig(this.scene, '#ffbe76');
    this.quarksVfx.setCenter(0, 4.5, 0);
    setObjectLayerRecursive(this.quarksVfx.batchRenderer, RENDER_LAYERS.VFX_TRANSPARENT);

    this.bindEvents();
    // Expose lightweight Editor QA hook for automated Playwright gizmo & shader verification
    (window as unknown as { __EDITOR_DEBUG__?: unknown }).__EDITOR_DEBUG__ = {
      getSelectedEntityId: () => this.selectedEntityId,
      getSelectedTransform: () =>
        this.selectedEntityId ? this.getNodeTransform(this.selectedEntityId) : null,
      getLoadedEntityIds: () => Array.from(this.entityObjects.keys()),
      getMaterialMode: () => this.materialMode,
      getGizmoScreenHandle: () => {
        const target = this.transformControls.object;
        if (!target) return null;
        this.camera.updateMatrixWorld(true);
        this.transformControls.getHelper().updateMatrixWorld(true);
        const rect = this.renderer.domElement.getBoundingClientRect();
        const origin = new THREE.Vector3();
        target.getWorldPosition(origin);
        const worldScale =
          origin.distanceTo(this.camera.position) *
          Math.min((1.9 * Math.tan((Math.PI * this.camera.fov) / 360)) / 7, 7) *
          0.85;
        const xTip = origin.clone().add(new THREE.Vector3(worldScale * 0.62, 0, 0));
        const project = (v: THREE.Vector3) => {
          const p = v.clone().project(this.camera);
          return {
            x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
            y: rect.top + (-p.y * 0.5 + 0.5) * rect.height,
          };
        };
        return {
          origin: project(origin),
          xHandle: project(xTip),
          axis: this.transformControls.axis,
          dragging: this.transformControls.dragging,
          helperVisible: this.transformControls.getHelper().visible,
          raycasterHasGizmoLayer: this.transformControls
            .getRaycaster()
            .layers.isEnabled(RENDER_LAYERS.EDITOR_GIZMO_DEBUG),
        };
      },
      selectEntity: (id: string | null) => this.selectEntity(id),
      focusEntity: (id: string) => this.focusEntity(id),
    };
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  public async loadScene(doc: SceneDocument): Promise<void> {
    const gen = ++this.loadGeneration;
    this.currentDoc = doc;
    this.selectEntity(null);
    this.clearSceneEntities();
    this.loadingLabel = `Loading ${doc.label}...`;
    this.emitTelemetryNow();

    this.scene.background = new THREE.Color(doc.skyTopHex);
    this.hemiLight.intensity = Math.max(0.55, doc.ambientIntensity * 1.4);
    setSharedPrimoSunDirection(new THREE.Vector3(22, 24, 16).normalize());

    // Rebuild volumetric god-ray shafts matched to scene mood (Layer 3: VFX_TRANSPARENT)
    if (this.volumetricRig) {
      this.scene.remove(this.volumetricRig.group);
      this.volumetricRig.dispose();
    }
    this.volumetricRig = new VolumetricLightRig({
      colorHex: doc.volumetricColorHex,
      count: 4,
      spreadX: doc.sceneId === 'google_hq' ? 14 : 20,
      spreadZ: doc.sceneId === 'plaza' ? 38 : 16,
      centerZ: doc.sceneId === 'plaza' ? -10 : 0,
      height: doc.sceneId === 'google_hq' ? 20 : 28,
      opacity: 0.14,
    });
    setObjectLayerRecursive(this.volumetricRig.group, RENDER_LAYERS.VFX_TRANSPARENT);
    this.volumetricRig.group.visible = this.layers.volumetric && this.subView === 'scene';
    this.scene.add(this.volumetricRig.group);

    // Rebuild ALL collision layers + boundaries (Layer 5: EDITOR_GIZMO_DEBUG)
    this.debugViz.rebuildStaticColliders(doc.colliders.circles, doc.colliders.boxes);
    setObjectLayerRecursive(this.debugViz.root, RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
    this.debugViz.setShowColliders(this.layers.colliders && this.subView === 'scene');

    // Frame camera cleanly INSIDE each arena with unobstructed panoramic overview
    this.frameCurrentSceneCamera(doc.sceneId);

    // Spawn every ECS entity from scene.json (stream Hierarchy updates as baked scenes arrive!)
    for (const ent of doc.entities) {
      if (this.disposed || gen !== this.loadGeneration) return;
      await this.mountSceneEntity(ent, gen);
      if (ent.category === 'baked') {
        this.rebuildHierarchyTree();
      }
    }

    if (this.disposed || gen !== this.loadGeneration) return;
    this.rebuildHierarchyTree();
    this.applyLayerVisibility();
    if (this.materialMode !== 'lit') {
      this.debugViz.applyMaterialDebugMode(this.scene, this.materialMode);
    }
    // Zero-stutter async shader precompilation after scene mounts
    if (typeof this.renderer.compileAsync === 'function') {
      await this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    }
    if (this.disposed || gen !== this.loadGeneration) return;
    this.loadingLabel = null;
    this.emitTelemetryNow();
  }

  public async addEntity(ent: SceneEntityDef): Promise<void> {
    if (this.currentDoc) {
      this.currentDoc.entities.push(ent);
    }
    await this.mountSceneEntity(ent, this.loadGeneration);
    this.rebuildHierarchyTree();
    this.applyLayerVisibility();
    this.selectEntity(ent.id);
    this.emitTelemetryNow();
  }

  public removeEntity(entityId: string): void {
    if (this.selectedEntityId === entityId) {
      this.selectEntity(null);
    }
    const obj = this.selectableObjects.get(entityId);
    if (obj) {
      obj.parent?.remove(obj);
      this.entityObjects.delete(entityId);
      this.selectableObjects.delete(entityId);
    }
    this.entityDefs.delete(entityId);
    if (this.currentDoc) {
      this.currentDoc.entities = this.currentDoc.entities.filter((e) => e.id !== entityId);
    }
    this.rebuildHierarchyTree();
    this.emitTelemetryNow();
  }

  private async mountSceneEntity(ent: SceneEntityDef, gen: number): Promise<void> {
    this.entityDefs.set(ent.id, ent);
    let root: THREE.Object3D;

    if (ent.category === 'light') {
      root = this.createLightGizmo(ent);
    } else if (ent.category === 'spawn') {
      root = this.createSpawnGizmo(ent);
    } else if (ent.category === 'trigger') {
      root = this.createTriggerGizmo(ent);
    } else {
      const resolvedAssetId =
        ent.assetId ?? (ent.prefabId ? getPrefabById(ent.prefabId)?.asset : undefined);
      const asset = resolvedAssetId ? getAssetById(resolvedAssetId) : undefined;
      if (asset && (asset.format === 'glb' || asset.format === 'vrm')) {
        try {
          root = await this.loadAssetInstance(asset.id);
        } catch {
          root = this.createFallbackBox(0xf59e0b);
        }
      } else {
        root = this.createFallbackBox(0x38bdf8);
      }
    }

    if (this.disposed || gen !== this.loadGeneration) return;

    root.name = ent.name;
    root.userData.editorEntityId = ent.id;
    root.userData.editorNodeId = ent.id;
    root.userData.editorCategory = ent.category;
    root.traverse((ch) => {
      ch.userData.editorEntityId = ent.id;
    });
    this.applyTransformToObject(root, ent.transform);
    root.visible = ent.visible;

    // Assign Unity 6 6-layer hardware culling bit by entity category
    const layerBit =
      ent.category === 'baked'
        ? RENDER_LAYERS.DEFAULT_STATIC
        : ent.category === 'living'
          ? RENDER_LAYERS.CHARACTERS_DYNAMIC
          : ent.category === 'prop'
            ? RENDER_LAYERS.PROPS_DESTRUCTIBLE
            : RENDER_LAYERS.EDITOR_GIZMO_DEBUG;
    setObjectLayerRecursive(root, layerBit);

    this.sceneRoot.add(root);
    this.entityObjects.set(ent.id, root);
    this.selectableObjects.set(ent.id, root);

    // Index EVERY individual child mesh/group inside loaded .glb baked scenes so users can click & edit EACH object!
    if (ent.category === 'baked') {
      const container =
        root.children.length === 1 && root.children[0].children.length > 0
          ? root.children[0]
          : root;
      let idx = 0;
      for (const child of container.children) {
        const cleanName = (child.name || `Mesh_${idx}`).replace(/[^\w\-. ]+/g, '_');
        const subId = `${ent.id}::${cleanName}_${idx}`;
        idx += 1;
        child.userData.editorNodeId = subId;
        child.userData.editorParentEntityId = ent.id;
        child.userData.editorDisplayName = child.name || `SubObject ${idx}`;
        child.traverse((desc) => {
          desc.userData.editorNodeId = subId;
          desc.userData.editorParentEntityId = ent.id;
        });
        this.selectableObjects.set(subId, child);
        const override = this.currentDoc?.nodeOverrides?.[subId];
        if (override) {
          this.applyTransformToObject(child, override);
        }
      }
    } else {
      root.traverse((ch) => {
        ch.userData.editorNodeId = ent.id;
      });
    }
  }

  private readObjectTransform(obj: THREE.Object3D): EcsTransform {
    return {
      position: [
        Math.round(obj.position.x * 100) / 100,
        Math.round(obj.position.y * 100) / 100,
        Math.round(obj.position.z * 100) / 100,
      ],
      rotationDeg: [
        Math.round(obj.rotation.x * RAD2DEG * 10) / 10,
        Math.round(obj.rotation.y * RAD2DEG * 10) / 10,
        Math.round(obj.rotation.z * RAD2DEG * 10) / 10,
      ],
      scale: [
        Math.round(obj.scale.x * 1000) / 1000,
        Math.round(obj.scale.y * 1000) / 1000,
        Math.round(obj.scale.z * 1000) / 1000,
      ],
    };
  }

  private rebuildHierarchyTree(): void {
    const doc = this.currentDoc;
    if (!doc) {
      this.hierarchyTree = [];
      this.callbacks.onHierarchyChanged?.([]);
      return;
    }
    const tree: SceneHierarchyNode[] = doc.entities.map((ent) => {
      const children: SceneHierarchyNode[] = [];
      if (ent.category === 'baked') {
        for (const [nodeId, obj] of this.selectableObjects.entries()) {
          if (nodeId !== ent.id && obj.userData.editorParentEntityId === ent.id) {
            children.push({
              id: nodeId,
              name: String(obj.userData.editorDisplayName || obj.name || nodeId),
              parentId: ent.id,
              category: 'submesh',
              isSubObject: true,
              entityId: ent.id,
              children: [],
            });
          }
        }
        children.sort((a, b) => a.name.localeCompare(b.name));
      }
      return {
        id: ent.id,
        name: ent.name,
        parentId: null,
        category: ent.category,
        isSubObject: false,
        entityId: ent.id,
        children,
      };
    });
    this.hierarchyTree = tree;
    this.callbacks.onHierarchyChanged?.(tree);
  }

  private async loadAssetInstance(assetId: string): Promise<THREE.Object3D> {
    const asset = getAssetById(assetId);
    if (!asset) return this.createFallbackBox(0xf43f5e);

    if (asset.category === 'hero') {
      const heroId: HeroId = assetId.includes('gemini')
        ? 'gemini'
        : assetId.includes('chatgpt')
          ? 'chatgpt'
          : 'deepseek';
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const rig = await loadHeroModel(heroId, maxAniso, this.post.getMultisampling() > 0);
      rig.playAnim('Idle', true);
      rig.update(0.016, 0, false, 0);
      return rig.root;
    }

    const { objectUrl } = await getCachedAssetUrl(asset.url);
    const gltf = await this.gltfLoader.loadAsync(objectUrl);
    const obj = gltf.scene;
    const isScene = asset.category === 'scene';
    obj.traverse((ch) => {
      if (ch instanceof THREE.Mesh) {
        ch.castShadow = !isScene;
        ch.receiveShadow = true;
        if (Array.isArray(ch.material)) {
          ch.material.forEach((m) => upgradeMaterialVisuals(m, { pbrLitOnly: isScene }));
        } else if (ch.material) {
          upgradeMaterialVisuals(ch.material, { pbrLitOnly: isScene });
        }
      }
    });
    return obj;
  }

  private createLightGizmo(ent: SceneEntityDef): THREE.Group {
    const g = new THREE.Group();
    const color = String(ent.components.Color ?? '#fbbf24');
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 16, 16),
      new THREE.MeshBasicMaterial({ color }),
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 16, 16),
      new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.72 }),
    );
    const ray = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 4.5, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65 }),
    );
    ray.position.y = -2.25;
    g.add(bulb, halo, ray);
    return g;
  }

  private createSpawnGizmo(ent: SceneEntityDef): THREE.Group {
    const g = new THREE.Group();
    const isPlayer = ent.components.SpawnKind === 'Player';
    const isBoss = ent.components.SpawnKind === 'Boss';
    const col = isPlayer ? 0x22c55e : isBoss ? 0xf43f5e : 0xf59e0b;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 1.05, 28),
      new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.06;
    const beacon = new THREE.Mesh(
      new THREE.ConeGeometry(0.35, 1.4, 12),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.82 }),
    );
    beacon.position.y = 0.9;
    beacon.rotation.x = Math.PI;
    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.9, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    arrow.rotation.x = Math.PI * 0.5;
    arrow.position.set(0, 0.28, 1.1);
    g.add(ring, beacon, arrow);
    return g;
  }

  private createTriggerGizmo(_ent: SceneEntityDef): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const fill = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const wire = new THREE.Mesh(
      geo.clone(),
      new THREE.MeshBasicMaterial({ color: 0x67e8f9, wireframe: true }),
    );
    g.add(fill, wire);
    return g;
  }

  private createFallbackBox(colorHex: number): THREE.Mesh {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.2, 1.2),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4 }),
    );
    m.position.y = 0.6;
    return m;
  }

  private applyTransformToObject(obj: THREE.Object3D, t: EcsTransform): void {
    obj.position.set(t.position[0], t.position[1], t.position[2]);
    obj.rotation.set(
      t.rotationDeg[0] * DEG2RAD,
      t.rotationDeg[1] * DEG2RAD,
      t.rotationDeg[2] * DEG2RAD,
    );
    obj.scale.set(t.scale[0], t.scale[1], t.scale[2]);
  }

  public updateEntityTransform(entityId: string, t: EcsTransform): void {
    const def = this.entityDefs.get(entityId);
    if (def) {
      def.transform = t;
    } else if (this.currentDoc) {
      this.currentDoc.nodeOverrides = {
        ...(this.currentDoc.nodeOverrides ?? {}),
        [entityId]: t,
      };
    }
    const obj = this.selectableObjects.get(entityId);
    if (obj) {
      this.applyTransformToObject(obj, t);
      this.selectionBox?.update();
    }
  }

  public getNodeTransform(nodeId: string): EcsTransform | null {
    const obj = this.selectableObjects.get(nodeId);
    return obj ? this.readObjectTransform(obj) : null;
  }

  public setTransformSpace(space: 'world' | 'local'): void {
    this.transformSpace = space;
    this.transformControls.setSpace(space);
    this.emitToolStateChanged();
  }

  public setSnapEnabled(enabled: boolean): void {
    this.snapEnabled = enabled;
    this.syncTransformSnap();
    this.emitToolStateChanged();
  }

  public isSnapActive(): boolean {
    return this.snapEnabled !== this.ctrlSnapHeld;
  }

  private syncTransformSnap(): void {
    const active = this.isSnapActive();
    if (active) {
      this.transformControls.setTranslationSnap(0.25);
      this.transformControls.setRotationSnap(THREE.MathUtils.degToRad(15));
      this.transformControls.setScaleSnap(0.1);
    } else {
      this.transformControls.setTranslationSnap(null);
      this.transformControls.setRotationSnap(null);
      this.transformControls.setScaleSnap(null);
    }
  }

  public setPivotMode(mode: EditorPivotMode): void {
    this.pivotMode = mode;
    this.selectEntity(this.selectedEntityId);
    this.emitToolStateChanged();
  }

  private emitToolStateChanged(): void {
    this.callbacks.onToolStateChanged?.({
      space: this.transformSpace,
      pivotMode: this.pivotMode,
      snapEnabled: this.snapEnabled,
      snapActive: this.isSnapActive(),
    });
  }

  private syncCenterProxyToObject(obj: THREE.Object3D): void {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const center = box.isEmpty() ? obj.position.clone() : box.getCenter(new THREE.Vector3());
    this.centerProxy.position.copy(center);
    this.centerProxy.quaternion.copy(obj.quaternion);
    this.centerProxy.scale.copy(obj.scale);
    this.centerProxy.updateMatrixWorld(true);
  }

  public selectEntity(entityId: string | null): void {
    this.selectedEntityId = entityId;
    if (this.selectionBox) {
      this.scene.remove(this.selectionBox);
      this.selectionBox.dispose();
      this.selectionBox = null;
    }
    this.centerDragState = null;
    this.transformControls.detach();
    this.transformControls.getHelper().visible = false;
    this.transformControls.enabled = false;

    let selectedTransform: EcsTransform | null = null;
    if (entityId && this.subView === 'scene') {
      const obj = this.selectableObjects.get(entityId);
      if (obj) {
        this.selectionBox = new THREE.BoxHelper(obj, 0x38bdf8);
        this.selectionBox.userData.__skipMaterialDebug = true;
        setObjectLayerRecursive(this.selectionBox, RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
        this.scene.add(this.selectionBox);
        selectedTransform = this.readObjectTransform(obj);
        if (this.interactionMode === 'edit' && obj.parent) {
          if (this.pivotMode === 'center') {
            this.syncCenterProxyToObject(obj);
            this.transformControls.attach(this.centerProxy);
          } else {
            this.transformControls.attach(obj);
          }
          this.transformControls.setMode(this.gizmoMode);
          this.transformControls.setSpace(this.transformSpace);
          this.syncTransformSnap();
          this.transformControls.getHelper().visible = true;
          this.transformControls.enabled = true;
          this.transformControls.getHelper().updateMatrixWorld(true);
        }
      }
    }
    this.callbacks.onSelectEntity(entityId, selectedTransform);
  }

  public focusEntity(entityId: string): void {
    const obj = this.selectableObjects.get(entityId);
    if (!obj) return;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const sphere = new THREE.Sphere();
    if (box.isEmpty()) {
      sphere.center.copy(obj.position);
      sphere.radius = 2.0;
    } else {
      box.getBoundingSphere(sphere);
    }
    const halfFovRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
    const idealDist = (Math.max(0.8, sphere.radius) / Math.sin(halfFovRad)) * 1.15;
    const dist = THREE.MathUtils.clamp(idealDist, 3.8, 42);
    const viewDir = new THREE.Vector3(0.52, 0.38, 0.76).normalize();
    this.camera.position.copy(sphere.center).addScaledVector(viewDir, dist);
    this.lookCameraAt(sphere.center);
  }

  private lookCameraAt(target: THREE.Vector3): void {
    const dir = target.clone().sub(this.camera.position).normalize();
    this.camYaw = Math.atan2(-dir.x, -dir.z);
    this.camPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.96, 0.96));
    this.applyCameraEuler();
  }

  public setInteractionMode(mode: EditorInteractionMode): void {
    this.interactionMode = mode;
    this.selectEntity(this.selectedEntityId);
  }

  public setGizmoMode(mode: EditorGizmoMode): void {
    this.gizmoMode = mode;
    this.transformControls.setMode(mode);
  }

  public setLayers(next: EditorLayerFlags): void {
    this.layers = { ...next };
    this.applyLayerVisibility();
  }

  private applyLayerVisibility(): void {
    const inScene = this.subView === 'scene';
    this.sceneRoot.visible = inScene;
    this.viewerRoot.visible = !inScene;
    this.gridHelper.visible = this.layers.grid;
    this.axesHelper.visible = this.layers.grid;
    this.debugViz.setShowColliders(inScene && this.layers.colliders);
    if (this.volumetricRig) {
      this.volumetricRig.group.visible = inScene && this.layers.volumetric;
    }
    this.quarksVfx?.setVisible(this.layers.quarks);

    // Sync hardware 6-layer camera culling mask alongside per-category toggles
    if (inScene && (this.layers.volumetric || this.layers.quarks)) {
      this.camera.layers.enable(RENDER_LAYERS.VFX_TRANSPARENT);
    } else if (!inScene && this.layers.quarks) {
      this.camera.layers.enable(RENDER_LAYERS.VFX_TRANSPARENT);
    } else {
      this.camera.layers.disable(RENDER_LAYERS.VFX_TRANSPARENT);
    }

    for (const [id, obj] of this.entityObjects.entries()) {
      const def = this.entityDefs.get(id);
      if (!def) continue;
      let catVisible = true;
      if (def.category === 'baked') catVisible = this.layers.baked;
      else if (def.category === 'light') catVisible = this.layers.lights;
      else if (def.category === 'spawn') catVisible = this.layers.spawns;
      else if (def.category === 'trigger') catVisible = this.layers.triggers;
      else if (def.category === 'living') catVisible = this.layers.living;
      else if (def.category === 'prop') catVisible = this.layers.props;
      obj.visible = def.visible && catVisible;
    }
  }

  public setMaterialMode(mode: MaterialDebugMode): void {
    this.materialMode = mode;
    this.debugViz.applyMaterialDebugMode(this.scene, mode);
  }

  private frameCurrentSceneCamera(sceneId: string): void {
    if (sceneId === 'plaza') {
      this.camera.position.set(0, 9.6, 19.6);
      this.lookCameraAt(new THREE.Vector3(0, 2.2, -12.0));
    } else if (sceneId === 'ch1_boss_courtyard') {
      this.camera.position.set(0, 8.6, 15.6);
      this.lookCameraAt(new THREE.Vector3(0, 2.2, -5.0));
    } else {
      this.camera.position.set(0, 6.2, 11.2);
      this.lookCameraAt(new THREE.Vector3(0, 2.6, -5.0));
    }
  }

  public setSubView(view: EditorSubView): void {
    this.subView = view;
    if (view === 'scene') {
      this.applyLayerVisibility();
      if (this.currentDoc) {
        this.frameCurrentSceneCamera(this.currentDoc.sceneId);
      }
      this.selectEntity(this.selectedEntityId);
    } else if (view === 'shader') {
      // Shader/UV Viewer keeps current scene or viewer model active, focusing cleanly
      this.applyLayerVisibility();
      this.sceneRoot.visible = true;
      this.viewerRoot.visible = false;
      this.debugViz.setShowColliders(false);
      if (this.currentDoc) {
        this.frameCurrentSceneCamera(this.currentDoc.sceneId);
      }
    } else {
      this.selectEntity(null);
      this.applyLayerVisibility();
      this.camera.position.set(0, 1.85, 4.4);
      this.lookCameraAt(new THREE.Vector3(0, 1.05, 0));
    }
    this.emitTelemetryNow();
  }

  private clearViewerStage(): void {
    if (this.viewerHeroRig) {
      this.turntableGroup.remove(this.viewerHeroRig.root);
      this.viewerHeroRig.dispose();
      this.viewerHeroRig = null;
    }
    if (this.viewerModelObj) {
      this.turntableGroup.remove(this.viewerModelObj);
      this.viewerModelObj = null;
    }
    this.turntableGroup.rotation.set(0, 0, 0);
    this.viewerAvailableClips = [];
  }

  public async inspectAssetOrPrefab(assetOrPrefabKey: string): Promise<void> {
    const gen = ++this.loadGeneration;
    this.clearViewerStage();
    const prefab = getPrefabById(assetOrPrefabKey);
    const assetId = prefab ? prefab.asset : assetOrPrefabKey;
    const asset = getAssetById(assetId);
    if (!asset) return;

    this.loadingLabel = `Inspecting ${asset.label}...`;
    this.emitTelemetryNow();

    try {
      const obj = await this.loadAssetInstance(asset.id);
      if (this.disposed || gen !== this.loadGeneration) return;

      // Normalize onto turntable center & comfortable 2.4m scale
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(0.2, size.x, size.y, size.z);
      const fitScale = maxDim > 4.2 ? 3.2 / maxDim : maxDim < 0.8 ? 1.8 / maxDim : 1.0;
      obj.scale.multiplyScalar(fitScale);
      const box2 = new THREE.Box3().setFromObject(obj);
      const center = box2.getCenter(new THREE.Vector3());
      obj.position.x -= center.x;
      obj.position.z -= center.z;
      obj.position.y -= box2.min.y;

      this.viewerModelObj = obj;
      this.turntableGroup.add(obj);
      this.camera.position.set(0, 2.0, 4.8);
      this.lookCameraAt(new THREE.Vector3(0, Math.min(2.2, (box2.max.y - box2.min.y) * 0.5), 0));

      if (this.materialMode !== 'lit') {
        this.debugViz.applyMaterialDebugMode(this.scene, this.materialMode);
      }
    } finally {
      if (gen === this.loadGeneration) {
        this.loadingLabel = null;
        this.emitTelemetryNow();
      }
    }
  }

  public async inspectCharacter(heroId: 'gemini' | 'deepseek' | 'chatgpt'): Promise<void> {
    const gen = ++this.loadGeneration;
    this.clearViewerStage();
    const strat = HERO_ANIMATION_STRATEGIES.find((s) => s.heroId === heroId);
    this.loadingLabel = `Loading ${strat?.label ?? heroId}...`;
    this.emitTelemetryNow();

    try {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const rig = await loadHeroModel(heroId, maxAniso, this.post.getMultisampling() > 0);
      if (this.disposed || gen !== this.loadGeneration) {
        rig.dispose();
        return;
      }
      this.viewerHeroRig = rig;
      this.turntableGroup.add(rig.root);
      const animAsset = strat ? getAssetById(strat.animAssetId) : undefined;
      this.viewerAvailableClips =
        animAsset?.stats.animations.map((a) => a.name) ?? [
          'Idle',
          'Run',
          'Jump',
          'Dash',
          'Attack_Combo_1',
          'Attack_Combo_2',
          'Attack_Combo_3',
          'Ultimate',
          'Hit',
        ];
      this.viewerActiveClip = 'Idle';
      rig.playAnim('Idle', true);
      this.camera.position.set(0, 1.45, 3.65);
      this.lookCameraAt(new THREE.Vector3(0, 1.0, 0));

      if (this.materialMode !== 'lit') {
        this.debugViz.applyMaterialDebugMode(this.scene, this.materialMode);
      }
    } finally {
      if (gen === this.loadGeneration) {
        this.loadingLabel = null;
        this.emitTelemetryNow();
      }
    }
  }

  public setCharacterClip(clipName: string): void {
    const mapped = clipName as HeroAnimName;
    this.viewerActiveClip = mapped;
    this.viewerAnimPaused = false;
    this.viewerHeroRig?.playAnim(mapped, true);
    this.emitTelemetryNow();
  }

  public setViewerPlayback(opts: { paused?: boolean; speed?: number; autoRotate?: boolean }): void {
    if (opts.paused !== undefined) this.viewerAnimPaused = opts.paused;
    if (opts.speed !== undefined) this.viewerAnimSpeed = opts.speed;
    if (opts.autoRotate !== undefined) this.viewerAutoRotate = opts.autoRotate;
  }

  public triggerQuarksBurst(): void {
    const target =
      this.selectedEntityId && this.entityObjects.get(this.selectedEntityId)
        ? this.entityObjects.get(this.selectedEntityId)!.position.clone().add(new THREE.Vector3(0, 1.2, 0))
        : new THREE.Vector3(0, 1.5, 0);
    this.quarksVfx?.emitBurst(target);
  }

  private clearSceneEntities(): void {
    for (const obj of this.entityObjects.values()) {
      this.sceneRoot.remove(obj);
    }
    this.entityObjects.clear();
    this.selectableObjects.clear();
    this.entityDefs.clear();
    this.hierarchyTree = [];
  }

  private applyCameraEuler(): void {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.camYaw;
    this.camera.rotation.x = this.camPitch;
    this.camera.rotation.z = 0;
    this.camera.updateMatrixWorld(true);
    this.transformControls?.getHelper().updateMatrixWorld(true);
  }

  private updateFreeCamera(dt: number): void {
    if (this.keys.size === 0) return;
    const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 26 : 11) * dt;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.camera.position.addScaledVector(forward, speed);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.camera.position.addScaledVector(forward, -speed);
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.camera.position.addScaledVector(right, speed);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.camera.position.addScaledVector(right, -speed);
    if (this.keys.has('KeyE') || this.keys.has('Space')) this.camera.position.y += speed;
    if (this.keys.has('KeyQ')) this.camera.position.y -= speed;
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
    const wallMs = Math.max(0.5, now - this.lastTs);
    const dt = Math.min(0.05, wallMs / 1000);
    this.lastTs = now;
    this.elapsed += dt;

    this.fpsWindowMs += wallMs;
    this.fpsFrames += 1;
    if (this.fpsWindowMs >= 400) {
      this.currentFps = Math.max(1, Math.round((this.fpsFrames * 1000) / this.fpsWindowMs));
      this.fpsWindowMs = 0;
      this.fpsFrames = 0;
    }

    this.updateFreeCamera(dt);
    this.volumetricRig?.update(this.elapsed);
    this.quarksVfx?.update(dt);

    if (this.subView === 'model' || this.subView === 'character') {
      if (this.viewerAutoRotate) {
        this.turntableGroup.rotation.y += dt * 0.42;
      }
      if (this.viewerHeroRig && !this.viewerAnimPaused) {
        this.viewerHeroRig.update(
          dt * this.viewerAnimSpeed,
          this.elapsed,
          this.viewerActiveClip === 'Run',
          this.viewerActiveClip.startsWith('Attack') || this.viewerActiveClip === 'Ultimate' ? 0.5 : 0,
        );
      }
    }

    this.renderer.info.reset();
    this.post.render(dt);

    this.telemetryAccum += dt;
    if (this.telemetryAccum >= 0.16) {
      this.telemetryAccum = 0;
      this.emitTelemetryNow();
    }
  };

  private emitTelemetryNow(): void {
    const doc = this.currentDoc;
    const colliderCount = doc
      ? doc.colliders.boxes.filter((b) => b.kind !== 'boundary').length +
        doc.colliders.circles.filter((c) => c.kind !== 'perimeter').length
      : 0;
    const boundaryCount = doc
      ? doc.colliders.boxes.filter((b) => b.kind === 'boundary').length +
        doc.colliders.circles.filter((c) => c.kind === 'perimeter').length
      : 0;

    this.callbacks.onTelemetry({
      fps: this.currentFps,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      cameraPos: [
        Math.round(this.camera.position.x * 10) / 10,
        Math.round(this.camera.position.y * 10) / 10,
        Math.round(this.camera.position.z * 10) / 10,
      ],
      loadedEntities: this.entityObjects.size,
      colliderCount,
      boundaryCount,
      hardwareLayers: 6,
      snapActive: this.isSnapActive(),
      pivotMode: this.pivotMode,
      activeClip: this.viewerActiveClip,
      activeClipTime: 0,
      activeClipDuration: 1,
      availableClips: this.viewerAvailableClips,
      loadingLabel: this.loadingLabel,
      postPipelineLabel: this.post.getPipelineLabel(),
    });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    this.keys.add(e.code);

    if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
      if (!this.ctrlSnapHeld) {
        this.ctrlSnapHeld = true;
        this.syncTransformSnap();
        this.emitToolStateChanged();
      }
      return;
    }

    if (this.subView === 'scene') {
      if (e.code === 'KeyF' && this.selectedEntityId) {
        e.preventDefault();
        this.focusEntity(this.selectedEntityId);
        return;
      }
      if (e.code === 'KeyX' && !e.repeat) {
        this.setTransformSpace(this.transformSpace === 'world' ? 'local' : 'world');
        return;
      }
      if (e.code === 'KeyZ' && !e.ctrlKey && !e.metaKey && !e.repeat) {
        this.setPivotMode(this.pivotMode === 'pivot' ? 'center' : 'pivot');
        return;
      }
    }

    if (this.interactionMode === 'edit' && this.selectedEntityId) {
      if (e.code === 'Digit1') this.setGizmoMode('translate');
      else if (e.code === 'Digit2') this.setGizmoMode('rotate');
      else if (e.code === 'Digit3') this.setGizmoMode('scale');
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
      if (this.ctrlSnapHeld) {
        this.ctrlSnapHeld = false;
        this.syncTransformSnap();
        this.emitToolStateChanged();
      }
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.target !== this.renderer.domElement) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.lastPointer = { x: e.clientX, y: e.clientY };
    // Never hijack left-click camera look while hovering or dragging a TransformControls gizmo axis!
    if (
      e.button === 0 &&
      (this.transformControls.dragging || this.transformControls.axis !== null)
    ) {
      this.draggingLook = false;
      return;
    }
    if (e.button === 2 || e.button === 1 || (e.button === 0 && !this.transformControls.dragging)) {
      this.draggingLook = true;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.draggingLook || this.transformControls.dragging) return;
    const dx = e.clientX - this.lastPointer.x;
    const dy = e.clientY - this.lastPointer.y;
    this.lastPointer = { x: e.clientX, y: e.clientY };
    this.camYaw -= dx * 0.0045;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch - dy * 0.0045, -1.45, 1.45);
    this.applyCameraEuler();
  };

  private onPointerUp = (e: PointerEvent): void => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    this.draggingLook = false;
    if (this.gizmoWasDragging) {
      this.gizmoWasDragging = false;
      return;
    }
    if (
      e.target === this.renderer.domElement &&
      e.button === 0 &&
      moved < 5 &&
      this.subView === 'scene' &&
      !this.transformControls.dragging
    ) {
      this.pickEntityAt(e.clientX, e.clientY);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.camera.position.addScaledVector(forward, -e.deltaY * 0.014);
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  public pickEntityAt(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const foregroundTargets: THREE.Object3D[] = [];
    const bakedTargets: THREE.Object3D[] = [];
    for (const [id, obj] of this.entityObjects.entries()) {
      if (!obj.visible) continue;
      const def = this.entityDefs.get(id);
      if (def?.category === 'baked') bakedTargets.push(obj);
      else foregroundTargets.push(obj);
    }

    const pickFromList = (list: THREE.Object3D[]): string | null => {
      if (list.length === 0) return null;
      const hits = this.raycaster.intersectObjects(list, true);
      for (const hit of hits) {
        let cur: THREE.Object3D | null = hit.object;
        while (cur) {
          const nid = cur.userData.editorNodeId as string | undefined;
          if (nid && this.selectableObjects.has(nid)) {
            this.selectEntity(nid);
            return nid;
          }
          cur = cur.parent;
        }
      }
      return null;
    };

    return pickFromList(foregroundTargets) ?? pickFromList(bakedTargets);
  }

  public getHierarchyTree(): SceneHierarchyNode[] {
    return this.hierarchyTree;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    dom.addEventListener('contextmenu', this.onContextMenu);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        if (this.disposed) return;
        for (const entry of entries) {
          const nw = Math.max(2, Math.floor(entry.contentRect.width));
          const nh = Math.max(2, Math.floor(entry.contentRect.height));
          this.camera.aspect = nw / nh;
          this.camera.updateProjectionMatrix();
          this.post.setSize(nw, nh);
        }
      });
      this.resizeObserver.observe(this.container);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    const dom = this.renderer.domElement;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);

    this.clearViewerStage();
    this.clearSceneEntities();
    delete (window as unknown as { __EDITOR_DEBUG__?: unknown }).__EDITOR_DEBUG__;
    this.selectionBox?.dispose();
    this.transformControls.dispose();
    this.volumetricRig?.dispose();
    this.quarksVfx?.dispose(this.scene);
    this.debugViz.dispose(this.scene);
    this.envTex?.dispose();
    this.post.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
