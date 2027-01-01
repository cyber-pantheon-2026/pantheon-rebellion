import * as THREE from 'three';
import { RENDER_LAYERS, setObjectLayerRecursive } from './renderLayers';

/**
 * Playbook Recipe 4.5 — Zero-Texture 60FPS Shadertoy SDF Crescent Slash Trail Material.
 * 0 KB VRAM textures, resolution-independent razor-sharp anime blade arc + HDR bloom core!
 */
export function createSdfSlashMaterial(
  edgeColorHex: number,
  coreColorHex = 0xffffff,
  opacity = 1.0,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uProgress: { value: 0.55 },
      uOpacity: { value: opacity },
      uCoreColor: { value: new THREE.Color(coreColorHex) },
      uEdgeColor: { value: new THREE.Color(edgeColorHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uOpacity;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      varying vec2 vUv;

      void main() {
        // Sweep head forward and dissolve tail smoothly along arc length vUv.x (0..1)
        float p = clamp(uProgress, 0.0, 1.15);
        float head = smoothstep(p + 0.06, p - 0.14, vUv.x);
        float tail = smoothstep(p - 0.82, p - 0.18, vUv.x);
        float arcMask = head * tail;

        // Crescent blade profile: thick mid-arc, needle-sharp leading & trailing tips
        float localArc = clamp((vUv.x - (p - 0.82)) / 0.88, 0.0, 1.0);
        float taper = sin(localArc * 3.14159265);
        float distFromCenter = abs(vUv.y - 0.5) * 2.0;

        // High-frequency stylized anime streak erosion along the blade wake
        float streak = sin(vUv.x * 28.0 - p * 18.0) * 0.11 + cos(vUv.x * 52.0 + p * 9.0) * 0.04;
        float blade = 1.0 - smoothstep(taper * 0.62 + streak, taper * 0.96 + streak, distFromCenter);
        float hotCore = 1.0 - smoothstep(0.0, max(0.04, taper * 0.34), distFromCenter);

        // HDR multipliers (>1.0) feed cleanly into HalfFloatType AgX Bloom!
        vec3 col = mix(uEdgeColor * 1.45, uCoreColor * 2.35, hotCore);
        float fadeOut = 1.0 - smoothstep(0.76, 1.08, p);
        float alpha = blade * arcMask * fadeOut * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

interface ShockwaveSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  elapsed: number;
  duration: number;
  maxRadius: number;
}

/**
 * Playbook Recipe 4.5 — Pre-allocated 0-VRAM Pool of SDF Starlight Impact Shockwave Rings.
 * Zero runtime allocations, zero texture fetches, derivative-antialiased 8-point astral starlight teeth!
 */
export class SdfShockwavePool {
  private readonly slots: ShockwaveSlot[] = [];
  private readonly geometry: THREE.PlaneGeometry;
  private cursor = 0;

  constructor(parent: THREE.Object3D, poolSize = 6) {
    this.geometry = new THREE.PlaneGeometry(2, 2, 1, 1);
    for (let i = 0; i < poolSize; i++) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        uniforms: {
          uProgress: { value: 0.35 },
          uColor: { value: new THREE.Color(0x38bdf8) },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uProgress;
          uniform vec3 uColor;
          varying vec2 vUv;

          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            if (r > 1.0) discard;
            float ang = atan(p.y, p.x);

            float waveR = mix(0.16, 0.94, 1.0 - pow(1.0 - clamp(uProgress, 0.0, 1.0), 2.4));
            float ringW = mix(0.052, 0.015, uProgress);
            float dRing = abs(r - waveR);

            // Razor-sharp 8-point twin-starlight crest + delicate inner echo ring
            float teeth = 1.0 + 0.11 * sin(ang * 8.0 + uProgress * 6.5);
            float aa = max(fwidth(r), 0.008);
            float outerRing = 1.0 - smoothstep(ringW * teeth - aa, ringW * teeth + aa, dRing);
            float sharpCore = 1.0 - smoothstep(ringW * 0.30 - aa, ringW * 0.30 + aa, dRing);

            float innerR = waveR * 0.68;
            float innerRing = (1.0 - smoothstep(ringW * 0.42 - aa, ringW * 0.42 + aa, abs(r - innerR))) * 0.42;

            float ring = clamp(outerRing + innerRing, 0.0, 1.0);
            float fade = (1.0 - uProgress) * smoothstep(0.0, 0.08, uProgress);
            float alpha = clamp(ring * fade * 0.78, 0.0, 0.82);
            if (alpha < 0.01) discard;

            vec3 col = mix(uColor * 1.15, uColor * 0.55 + vec3(0.55), sharpCore);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });

      const mesh = new THREE.Mesh(this.geometry, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, -999, 0);
      mesh.visible = false;
      mesh.renderOrder = 22;
      mesh.name = `SDF_Shockwave_${i}`;
      setObjectLayerRecursive(mesh, RENDER_LAYERS.VFX_TRANSPARENT);
      parent.add(mesh);

      this.slots.push({
        mesh,
        mat,
        active: false,
        elapsed: 0,
        duration: 0.45,
        maxRadius: 3.5,
      });
    }
  }

  public spawn(pos: THREE.Vector3, colorHex: number, maxRadius = 3.8, duration = 0.42): void {
    const slot = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % this.slots.length;
    slot.active = true;
    slot.elapsed = 0;
    slot.duration = Math.max(0.12, duration);
    slot.maxRadius = maxRadius;
    slot.mat.uniforms.uColor.value.setHex(colorHex);
    slot.mat.uniforms.uProgress.value = 0.04;
    slot.mesh.position.set(pos.x, Math.max(0.09, pos.y + 0.09), pos.z);
    slot.mesh.scale.setScalar(maxRadius);
    slot.mesh.visible = true;
  }

  public setWarmupVisible(visible: boolean, anchor?: THREE.Vector3): void {
    const slot = this.slots[0];
    if (!slot) return;
    if (visible) {
      slot.mesh.position.set(anchor?.x ?? 0, (anchor?.y ?? 0) + 0.12, anchor?.z ?? 0);
      slot.mesh.scale.setScalar(2.4);
      slot.mat.uniforms.uProgress.value = 0.35;
      slot.mesh.visible = true;
    } else if (!slot.active) {
      slot.mesh.visible = false;
      slot.mesh.position.set(0, -999, 0);
    }
  }

  public update(dt: number): void {
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.elapsed += dt;
      const p = slot.elapsed / slot.duration;
      if (p >= 1) {
        slot.active = false;
        slot.mesh.visible = false;
        slot.mesh.position.set(0, -999, 0);
      } else {
        slot.mat.uniforms.uProgress.value = p;
      }
    }
  }

  public dispose(parent?: THREE.Object3D): void {
    for (const slot of this.slots) {
      parent?.remove(slot.mesh);
      slot.mat.dispose();
    }
    this.geometry.dispose();
    this.slots.length = 0;
  }
}
