import * as THREE from 'three';

/**
 * Unity 6-inspired 6-layer 32-bit Hardware Culling Mask standard for Cyber Pantheon 3D.
 * Drives Main Camera, Local CubeCamera Reflection Probe, and Editor Raycaster natively in hardware
 * without per-frame JS visibility loops.
 */
export const RENDER_LAYERS = {
  /** Static buildings, terrain, plaza architecture (Main Cam + Reflection Probe + Raycast) */
  DEFAULT_STATIC: 0,
  /** Dynamic heroes, enemies, bosses (Main Cam + Shadow + Raycast; excluded from Reflection Probe) */
  CHARACTERS_DYNAMIC: 1,
  /** Destructible crates, barrels, generators (Main Cam + Shadow + Raycast; excluded from Reflection Probe) */
  PROPS_DESTRUCTIBLE: 2,
  /** Transparent particles, SDF slash trails, shockwaves, volumetric shafts (Main Cam ONLY) */
  VFX_TRANSPARENT: 3,
  /** Sky dome, distant vista backdrops (Main Cam + Reflection Probe; excluded from Raycast) */
  SKY_BACKDROP: 4,
  /** Editor grid, axes, colliders, spawn/light/trigger gizmos, probe debug sphere (Editor ONLY) */
  EDITOR_GIZMO_DEBUG: 5,
} as const;

export type RenderLayerBit = (typeof RENDER_LAYERS)[keyof typeof RENDER_LAYERS];

export function setObjectLayerRecursive(obj: THREE.Object3D, layer: RenderLayerBit): void {
  obj.layers.set(layer);
  obj.traverse((child) => {
    child.layers.set(layer);
  });
}

export function configureMainGameplayCameraLayers(camera: THREE.Camera): void {
  camera.layers.disableAll();
  camera.layers.enable(RENDER_LAYERS.DEFAULT_STATIC);
  camera.layers.enable(RENDER_LAYERS.CHARACTERS_DYNAMIC);
  camera.layers.enable(RENDER_LAYERS.PROPS_DESTRUCTIBLE);
  camera.layers.enable(RENDER_LAYERS.VFX_TRANSPARENT);
  camera.layers.enable(RENDER_LAYERS.SKY_BACKDROP);
}

export function configureEditorCameraLayers(camera: THREE.Camera): void {
  camera.layers.disableAll();
  camera.layers.enable(RENDER_LAYERS.DEFAULT_STATIC);
  camera.layers.enable(RENDER_LAYERS.CHARACTERS_DYNAMIC);
  camera.layers.enable(RENDER_LAYERS.PROPS_DESTRUCTIBLE);
  camera.layers.enable(RENDER_LAYERS.VFX_TRANSPARENT);
  camera.layers.enable(RENDER_LAYERS.SKY_BACKDROP);
  camera.layers.enable(RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
}

export function configureReflectionProbeLayers(cubeCamera: THREE.CubeCamera): void {
  cubeCamera.layers.disableAll();
  cubeCamera.layers.enable(RENDER_LAYERS.DEFAULT_STATIC);
  cubeCamera.layers.enable(RENDER_LAYERS.SKY_BACKDROP);
  for (const child of cubeCamera.children) {
    child.layers.disableAll();
    child.layers.enable(RENDER_LAYERS.DEFAULT_STATIC);
    child.layers.enable(RENDER_LAYERS.SKY_BACKDROP);
  }
}

export function configureEditorRaycasterLayers(raycaster: THREE.Raycaster): void {
  raycaster.layers.disableAll();
  raycaster.layers.enable(RENDER_LAYERS.DEFAULT_STATIC);
  raycaster.layers.enable(RENDER_LAYERS.CHARACTERS_DYNAMIC);
  raycaster.layers.enable(RENDER_LAYERS.PROPS_DESTRUCTIBLE);
  raycaster.layers.enable(RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
}
