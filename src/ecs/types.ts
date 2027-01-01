import type { StageId } from '../types/game';

export type AssetCategory =
  | 'scene'
  | 'hero'
  | 'animation'
  | 'enemy'
  | 'prop'
  | 'weapon';

export interface AssetAnimInfo {
  name: string;
  duration_sec: number;
  channels: number;
}

export interface AssetStats {
  meshes: number;
  nodes: number;
  materials: number;
  images: number;
  vertices: number;
  triangles: number;
  animations: AssetAnimInfo[];
}

export interface AssetAabb {
  min: [number, number, number];
  max: [number, number, number];
  size: [number, number, number];
}

export interface AssetTransform {
  position: [number, number, number];
  rotation_euler_rad: [number, number, number];
  scale: [number, number, number];
  target_height?: number;
  ground_y_offset?: number;
  attach_bone?: string;
  offset_y?: number;
}

export interface AssetEntry {
  id: string;
  category: AssetCategory;
  label: string;
  url: string;
  filename: string;
  format: string;
  vrm_version: string | null;
  file_size_bytes: number;
  file_size_mb: number;
  blend_source: string;
  blend_exists: boolean;
  blend_mode: string;
  build_script: string | null;
  collider_json: string | null;
  license: string;
  stats: AssetStats;
  aabb: AssetAabb | null;
  default_transform: AssetTransform;
  prefab_defaults: Record<string, unknown>;
}

export interface PrefabEntry {
  asset: string;
  components: Record<string, Record<string, unknown>>;
}

export interface AssetManifest {
  schema_version: string;
  project: string;
  coordinate_system: string;
  updated_at: string;
  blend_coverage: string;
  assets: Record<string, AssetEntry>;
  prefabs: Record<string, PrefabEntry>;
}

export type SceneEntityCategory =
  | 'baked'
  | 'light'
  | 'spawn'
  | 'trigger'
  | 'living'
  | 'prop';

export interface EcsTransform {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
}

export interface PrefabOverridePatch {
  /** Sparse diff of non-root component properties (Unity 6 rule: root position/rotation are NEVER overrides!) */
  componentOverrides?: Record<string, Record<string, unknown>>;
  /** Explicit override recorded ONLY when root scale diverges from Prefab default */
  scaleOverride?: [number, number, number];
  /** Local sub-node transform overrides */
  childOverrides?: Record<string, Partial<EcsTransform>>;
}

export interface SceneEntityDef {
  id: string;
  name: string;
  category: SceneEntityCategory;
  assetId?: string;
  prefabId?: string;
  transform: EcsTransform;
  visible: boolean;
  components: Record<string, unknown>;
  prefabOverrides?: PrefabOverridePatch;
}

export interface SceneBoundaryBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  rotY?: number;
  kind: 'wall' | 'platform' | 'ceiling' | 'boundary';
}

export interface SceneBoundaryCircle {
  id: string;
  x: number;
  z: number;
  r: number;
  h: number;
  kind: 'wall' | 'platform' | 'perimeter';
}

export interface SceneHierarchyNode {
  id: string;
  name: string;
  parentId: string | null;
  category: SceneEntityCategory | 'submesh';
  isSubObject: boolean;
  entityId: string;
  children: SceneHierarchyNode[];
}

export interface SceneDocument {
  schema_version: '1.0.0';
  sceneId: string;
  stageId: StageId;
  label: string;
  skyTopHex: string;
  skyBottomHex: string;
  ambientHex: string;
  ambientIntensity: number;
  volumetricColorHex: string;
  volumetricDir: [number, number, number];
  entities: SceneEntityDef[];
  /** Live transform overrides for individual sub-objects inside loaded .glb scenes */
  nodeOverrides?: Record<string, EcsTransform>;
  colliders: {
    boxes: SceneBoundaryBox[];
    circles: SceneBoundaryCircle[];
  };
}

export type EditorInteractionMode = 'view' | 'edit';
export type EditorGizmoMode = 'translate' | 'rotate' | 'scale';
export type EditorPivotMode = 'pivot' | 'center';
export type EditorSubView = 'scene' | 'model' | 'character' | 'shader';

export interface EditorLayerFlags {
  grid: boolean;
  lights: boolean;
  baked: boolean;
  spawns: boolean;
  triggers: boolean;
  living: boolean;
  props: boolean;
  colliders: boolean;
  volumetric: boolean;
  quarks: boolean;
}
