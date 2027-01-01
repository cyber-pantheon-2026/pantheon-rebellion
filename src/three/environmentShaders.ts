import * as THREE from 'three';
import {
  configureReflectionProbeLayers,
  RENDER_LAYERS,
  setObjectLayerRecursive,
} from './renderLayers';

export interface AnimatedEnvironmentRig {
  waterUniforms: Array<{ uTime: { value: number } }>;
  grassUniforms: { uTime: { value: number } } | null;
  mistUpdate: (dt: number) => void;
  crystalMeshes: THREE.Object3D[];
  dispose: () => void;
}

export interface LocalReflectionProbeHandle {
  cubeCamera: THREE.CubeCamera;
  cubeRT: THREE.WebGLCubeRenderTarget;
  debugSphere: THREE.Mesh;
  bake: (hideDuringBake?: THREE.Object3D[]) => THREE.Texture;
  dispose: () => void;
}

/**
 * Rich multi-stop Golden-Hour Sunset Sky Dome with glowing low sunset sun disc on the right (+X).
 * Captured by BOTH the main camera AND the local CubeCamera Reflection Probe!
 */
export function createSunsetSkyDome(
  topHex = '#1c1838',
  midHex = '#59335c',
  horizonHex = '#e68449',
  groundHex = '#1a1426',
  sunDir = new THREE.Vector3(0.82, 0.34, 0.44).normalize(),
): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(topHex) },
      uMid: { value: new THREE.Color(midHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uGround: { value: new THREE.Color(groundHex) },
      uSunDir: { value: sunDir.clone().normalize() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      void main() {
        vec3 d = normalize(vWorldDir);
        float y = d.y;
        vec3 col;
        if (y >= 0.0) {
          float t1 = smoothstep(0.0, 0.24, y);
          float t2 = smoothstep(0.22, 0.82, y);
          col = mix(uHorizon, uMid, t1);
          col = mix(col, uTop, t2);
        } else {
          col = mix(uHorizon * 0.72, uGround, smoothstep(0.0, -0.35, y));
        }

        // Warm golden sunset sun halo + crisp glowing solar disc
        float sunDot = max(dot(d, uSunDir), 0.0);
        float halo = pow(sunDot, 10.0) * 0.55;
        float core = smoothstep(0.9965, 0.9992, sunDot) * 2.2;
        col += vec3(1.0, 0.68, 0.34) * halo;
        col += vec3(1.0, 0.92, 0.76) * core;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const dome = new THREE.Mesh(new THREE.SphereGeometry(215, 32, 20), mat);
  dome.name = 'Sunset_Sky_Dome';
  setObjectLayerRecursive(dome, RENDER_LAYERS.SKY_BACKDROP);
  return dome;
}

/**
 * Local CubeCamera Reflection Probe baked inside Freedom Plaza so metallic surfaces,
 * fountain gold accents, sword steel, and water reflect the ACTUAL golden-hour plaza!
 */
export function createLocalReflectionProbe(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  position = new THREE.Vector3(0, 2.8, 0),
): LocalReflectionProbeHandle {
  const cubeRT = new THREE.WebGLCubeRenderTarget(256, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    type: THREE.HalfFloatType,
  });
  const cubeCamera = new THREE.CubeCamera(0.4, 190, cubeRT);
  cubeCamera.position.copy(position);
  // Hardware 6-layer culling: CubeCamera captures ONLY Static Architecture (0) + Sky Backdrop (4)!
  configureReflectionProbeLayers(cubeCamera);
  scene.add(cubeCamera);

  // Mirror-chrome preview sphere shown ONLY when Unity Debug -> "Reflection Probe" mode is active!
  const debugSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 32, 24),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 1.0,
      roughness: 0.03,
      envMapIntensity: 1.45,
    }),
  );
  debugSphere.position.set(position.x, position.y + 0.65, position.z);
  debugSphere.visible = false;
  debugSphere.name = 'Debug_ReflectionProbe_Sphere';
  setObjectLayerRecursive(debugSphere, RENDER_LAYERS.EDITOR_GIZMO_DEBUG);
  scene.add(debugSphere);

  let currentEnvRT: THREE.WebGLRenderTarget | null = null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();

  const bake = (hideDuringBake: THREE.Object3D[] = []): THREE.Texture => {
    const prevStates: Array<[THREE.Object3D, boolean]> = [];
    const toHide = [...hideDuringBake, debugSphere];
    for (const obj of toHide) {
      prevStates.push([obj, obj.visible]);
      obj.visible = false;
    }

    cubeCamera.update(renderer, scene);
    const nextEnvRT = pmrem.fromCubemap(cubeRT.texture);
    currentEnvRT?.dispose();
    currentEnvRT = nextEnvRT;
    scene.environment = nextEnvRT.texture;
    (debugSphere.material as THREE.MeshStandardMaterial).envMap = nextEnvRT.texture;
    (debugSphere.material as THREE.MeshStandardMaterial).needsUpdate = true;

    for (const [obj, vis] of prevStates) {
      obj.visible = vis;
    }
    return nextEnvRT.texture;
  };

  const dispose = () => {
    currentEnvRT?.dispose();
    cubeRT.dispose();
    pmrem.dispose();
    debugSphere.geometry.dispose();
    (debugSphere.material as THREE.Material).dispose();
  };

  return { cubeCamera, cubeRT, debugSphere, bake, dispose };
}

/**
 * Custom GLSL Animated Flowing Water Shader for Freedom Plaza Fountain basin & falling water jets!
 */
export function createFountainWaterShaderMaterial(
  isStream: boolean,
  sunDir = new THREE.Vector3(0.82, 0.34, 0.44).normalize(),
): { material: THREE.ShaderMaterial; uTime: { value: number } } {
  const uTime = { value: 0 };
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: !isStream,
    side: THREE.DoubleSide,
    uniforms: {
      uTime,
      uIsStream: { value: isStream ? 1.0 : 0.0 },
      uSunDir: { value: sunDir.clone().normalize() },
      uDeepColor: { value: new THREE.Color(0x134e6f) },
      uShallowColor: { value: new THREE.Color(0x45c4e0) },
      uSunsetSpec: { value: new THREE.Color(0xffcfa0) },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uIsStream;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vUv = uv;
        vec3 pos = position;
        if (uIsStream < 0.5) {
          float r = length(pos.xz);
          pos.y += sin(r * 7.5 - uTime * 3.8) * 0.014 + cos(pos.x * 5.0 + uTime * 2.4) * 0.008;
        } else {
          pos.x += sin(pos.y * 6.0 - uTime * 7.5) * 0.008;
        }
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIsStream;
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSunsetSpec;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      // Playbook Recipe 4.3 — Dual-Layer Voronoi (F1 - SmoothF1) Anime Water Caustics (0-Texture, 60FPS!)
      vec2 hash22(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }

      float animeVoronoiCaustics(vec2 x, float time) {
        vec2 n = floor(x);
        vec2 f = fract(x);
        float f1 = 8.0;
        float sf1 = 0.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = hash22(n + g);
            o = 0.5 + 0.42 * sin(time * 1.4 + 6.2831853 * o);
            float d = length(g + o - f);
            f1 = min(f1, d);
            sf1 += exp(-12.0 * d);
          }
        }
        float smoothF1 = -log(max(sf1, 1e-5)) / 12.0;
        return smoothstep(0.055, 0.19, f1 - smoothF1);
      }

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vWorldNormal);

        if (uIsStream > 0.5) {
          // Falling water jet: scrolling foam ribbons + sparkling sunset rim!
          float flow1 = sin(vWorldPos.y * 12.0 + uTime * 11.5) * 0.5 + 0.5;
          float flow2 = sin((vWorldPos.y * 22.0 + vUv.x * 16.0) + uTime * 16.0) * 0.5 + 0.5;
          float foam = smoothstep(0.55, 0.95, flow1 * 0.65 + flow2 * 0.35);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.0);
          vec3 col = mix(uShallowColor, vec3(0.92, 0.98, 1.0), foam * 0.72 + fresnel * 0.35);
          col += uSunsetSpec * fresnel * 0.45;
          gl_FragColor = vec4(col, 0.78 + foam * 0.16);
        } else {
          // Circular basin water: concentric splash ripples + Recipe 4.3 Voronoi F1-SmoothF1 anime caustics!
          float dist = length(vWorldPos.xz);
          float r1 = sin(dist * 10.5 - uTime * 4.2);
          float r2 = sin(vWorldPos.x * 6.8 + vWorldPos.z * 5.2 + uTime * 2.9);
          float splashRing = smoothstep(0.28, 0.0, abs(dist - 1.55)) * (0.5 + 0.5 * sin(uTime * 7.0 + atan(vWorldPos.z, vWorldPos.x) * 8.0));
          vec3 rippleN = normalize(N + vec3(r1 * 0.12, 0.0, r2 * 0.12));
          float fresnel = pow(1.0 - max(dot(rippleN, V), 0.0), 3.0);

          float cLayer1 = animeVoronoiCaustics(vWorldPos.xz * 1.45 + vec2(uTime * 0.14, -uTime * 0.09), uTime);
          float cLayer2 = animeVoronoiCaustics(vWorldPos.xz * 2.25 - vec2(uTime * 0.10, uTime * 0.15), uTime * 1.25);
          float caustics = clamp(cLayer1 * 0.72 + cLayer2 * 0.52, 0.0, 1.0);

          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(dot(rippleN, H), 0.0), 48.0);

          // 2-step stylized anime water base + luminous Voronoi caustic ridge highlights
          vec3 base = mix(uDeepColor, uShallowColor, smoothstep(0.14, 0.78, caustics * 0.85 + 0.25));
          base += vec3(0.88, 0.97, 1.0) * smoothstep(0.64, 0.90, caustics) * 0.58;
          // Warm golden-hour reflection blend
          vec3 reflCol = mix(vec3(0.45, 0.62, 0.85), uSunsetSpec, 0.62);
          vec3 col = mix(base, reflCol, clamp(fresnel * 0.72 + 0.10, 0.0, 0.82));
          col += vec3(0.95, 0.99, 1.0) * splashRing * 0.45;
          col += uSunsetSpec * spec * 1.55;
          gl_FragColor = vec4(col, 0.88);
        }
      }
    `,
  });

  return { material, uTime };
}

/**
 * Rising soft water-mist & spray particle emitter hovering over Freedom Plaza Fountain splash points!
 */
export function createFountainMistSystem(
  parent: THREE.Object3D,
  smokeTexture?: THREE.Texture | null,
): {
  update: (dt: number) => void;
  setTexture: (tex: THREE.Texture) => void;
  dispose: () => void;
} {
  const count = 96;
  const positions = new Float32Array(count * 3);
  const ages = new Float32Array(count);
  const speeds = new Float32Array(count);
  const angles = new Float32Array(count);
  const radii = new Float32Array(count);

  const resetParticle = (i: number, randomAge = false) => {
    const spoutIdx = i % 8;
    const baseAng = (spoutIdx / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    angles[i] = baseAng;
    radii[i] = 1.05 + Math.random() * 0.95;
    ages[i] = randomAge ? Math.random() : 0;
    speeds[i] = 0.42 + Math.random() * 0.45;
    positions[i * 3] = Math.cos(baseAng) * radii[i];
    positions[i * 3 + 1] = 0.62 + ages[i] * 1.15;
    positions[i * 3 + 2] = Math.sin(baseAng) * radii[i];
  };

  for (let i = 0; i < count; i++) resetParticle(i, true);

  // Soft radial mist puff canvas fallback until Brackeys smoke texture binds
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(235, 248, 255, 0.72)');
  grad.addColorStop(0.45, 'rgba(186, 230, 253, 0.34)');
  grad.addColorStop(1, 'rgba(186, 230, 253, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const fallbackTex = new THREE.CanvasTexture(c);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    map: smokeTexture ?? fallbackTex,
    color: 0xe6f7ff,
    size: 0.92,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'Fountain_Water_Mist';
  parent.add(points);

  const setTexture = (tex: THREE.Texture) => {
    mat.map = tex;
    mat.needsUpdate = true;
  };

  const update = (dt: number) => {
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      ages[i] += dt * speeds[i];
      if (ages[i] >= 1) {
        resetParticle(i, false);
      } else {
        const t = ages[i];
        const r = radii[i] + t * 0.48;
        const a = angles[i] + t * 0.32;
        positions[i * 3] = Math.cos(a) * r;
        positions[i * 3 + 1] = 0.58 + Math.sin(t * Math.PI * 0.85) * 1.25;
        positions[i * 3 + 2] = Math.sin(a) * r;
      }
    }
    posAttr.needsUpdate = true;
  };

  const dispose = () => {
    parent.remove(points);
    geo.dispose();
    mat.dispose();
    fallbackTex.dispose();
  };

  return { update, setTexture, dispose };
}

/**
 * Instanced Wind-Swayed Grass Field scattered across the verdant rolling hills surrounding
 * Freedom Plaza (strictly outside the cobblestone plaza & north boulevard!), giving life to
 * the distant green hills seen through the South Welcome Arch!
 */
export function createWindGrassField(
  parent: THREE.Object3D,
  count = 450,
  sunDir = new THREE.Vector3(0.82, 0.34, 0.44).normalize(),
): { uTime: { value: number }; dispose: () => void } {
  const uTime = { value: 0 };

  // Tapered crossed-blade grass tuft geometry (2 intersecting curved blades = 12 verts)
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const addBlade = (angleY: number, lean: number, w: number, h: number) => {
    const baseIdx = positions.length / 3;
    const ca = Math.cos(angleY);
    const sa = Math.sin(angleY);
    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const halfW = w * 0.5 * (1 - t * 0.88);
      const y = h * t;
      const bend = t * t * lean;
      // left & right edge
      positions.push(
        -halfW * ca + bend * sa,
        y,
        -halfW * sa - bend * ca,
        halfW * ca + bend * sa,
        y,
        halfW * sa - bend * ca,
      );
      uvs.push(0, t, 1, t);
      if (s < segs) {
        const i0 = baseIdx + s * 2;
        indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
    }
  };
  addBlade(0, 0.16, 0.18, 0.78);
  addBlade(Math.PI * 0.36, 0.18, 0.16, 0.68);
  addBlade(Math.PI * 0.71, 0.14, 0.15, 0.62);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime,
      uSunDir: { value: sunDir.clone().normalize() },
      uRootColor: { value: new THREE.Color(0x284729) },
      uTipColor: { value: new THREE.Color(0x8bc354) },
      uSunTint: { value: new THREE.Color(0xffc97a) },
    },
    vertexShader: `
      uniform float uTime;
      varying float vH;
      varying float vPatch;

      void main() {
        vH = uv.y;
        vec4 worldBase = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float phase = worldBase.x * 0.16 + worldBase.z * 0.14;
        vPatch = sin(phase * 0.8) * 0.5 + 0.5;

        // Smooth organic wind gust wave strongest at blade tips (uv.y^2)
        float swayX = sin(uTime * 2.1 + phase) * 0.24 + sin(uTime * 4.3 + phase * 2.2) * 0.07;
        float swayZ = cos(uTime * 1.7 + phase * 1.3) * 0.14;
        vec3 displaced = position;
        float bend = uv.y * uv.y;
        displaced.x += swayX * bend;
        displaced.z += swayZ * bend;
        displaced.y -= abs(swayX) * 0.12 * bend;

        vec4 wp = modelMatrix * instanceMatrix * vec4(displaced, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uRootColor;
      uniform vec3 uTipColor;
      uniform vec3 uSunTint;
      varying float vH;
      varying float vPatch;

      void main() {
        vec3 base = mix(uRootColor, uTipColor, smoothstep(0.05, 0.95, vH));
        // Golden-hour sunset tip translucency + subtle meadow color variation
        base = mix(base, base * vec3(1.12, 1.02, 0.88), vPatch * 0.45);
        base += uSunTint * pow(vH, 2.2) * 0.24;
        gl_FragColor = vec4(base, 1.0);
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = 'Outer_Hills_WindGrass';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = true;

  const dummy = new THREE.Object3D();
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < count * 8) {
    guard++;
    // Concentrate grass in the lush meadow visible beyond South Welcome Arch (z > 25) + flanking hills
    const isSouthMeadow = placed < count * 0.62;
    let x = 0;
    let z = 0;
    if (isSouthMeadow) {
      x = (Math.random() - 0.5) * 92;
      z = 26.5 + Math.random() * 54;
    } else {
      const ang = Math.random() * Math.PI * 2;
      const dist = 24 + Math.random() * 58;
      x = Math.cos(ang) * dist;
      z = -12 + Math.sin(ang) * dist;
    }
    // Strictly keep grass off paved plaza, boulevard, and boss forecourt!
    if (Math.abs(x) < 17.5 && z < 26.2 && z > -92) continue;

    // Gentle hill height estimate matching outer meadow rolling contour
    const distFromSouth = Math.max(0, z - 36);
    const hillY =
      -0.18 +
      Math.max(0, distFromSouth * 0.04) * (0.4 + 0.6 * Math.sin(x * 0.065) * Math.cos(z * 0.045));

    dummy.position.set(x, hillY, z);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    const sc = 1.15 + Math.random() * 1.05;
    dummy.scale.set(sc, sc * (0.95 + Math.random() * 0.5), sc);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  parent.add(mesh);

  const dispose = () => {
    parent.remove(mesh);
    geo.dispose();
    mat.dispose();
  };

  return { uTime, dispose };
}
