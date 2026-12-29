import * as THREE from 'three';
import {
  BatchedRenderer,
  Bezier,
  ColorOverLife,
  ColorRange,
  ConeEmitter,
  ConstantValue,
  Gradient,
  IntervalValue,
  ParticleSystem,
  PiecewiseBezier,
  RenderMode,
  SizeOverLife,
  SphereEmitter,
  Vector3 as QVector3,
  Vector4 as QVector4,
} from 'three.quarks';

/**
 * 1-draw-call GPU-instanced VFX engine powered by `three.quarks` (`BatchedRenderer`).
 * Provides:
 *  - Ambient atmospheric glowing dust/starlight motes across 3D stages & Scene Editor
 *  - One-shot combat hit spark / ultimate energy bursts without allocating new materials
 */
export class QuarksVfxRig {
  public readonly batchRenderer: BatchedRenderer;
  private readonly ambientSystem: ParticleSystem;
  private readonly burstSystem: ParticleSystem;
  private readonly softSpriteTex: THREE.CanvasTexture;
  private disposed = false;

  constructor(scene: THREE.Scene, accentHex = '#ffbe76') {
    this.batchRenderer = new BatchedRenderer();
    this.batchRenderer.name = 'ThreeQuarks_BatchedRenderer';
    scene.add(this.batchRenderer);

    this.softSpriteTex = this.createSoftParticleTexture();
    const accent = new THREE.Color(accentHex);

    // 1) Ambient floating volumetric dust/starlight motes (ultra-light 60FPS budget)
    const ambientMat = new THREE.MeshBasicMaterial({
      map: this.softSpriteTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.ambientSystem = new ParticleSystem({
      duration: 6,
      looping: true,
      startLife: new IntervalValue(2.6, 5.2),
      startSpeed: new IntervalValue(0.18, 0.55),
      startSize: new IntervalValue(0.14, 0.34),
      startColor: new ColorRange(
        new QVector4(accent.r, accent.g, accent.b, 0.72),
        new QVector4(1.0, 0.96, 0.88, 0.52),
      ),
      worldSpace: true,
      emissionOverTime: new ConstantValue(14),
      shape: new SphereEmitter({
        radius: 16,
        thickness: 0.85,
      }),
      material: ambientMat,
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new SizeOverLife(new PiecewiseBezier([[new Bezier(0.2, 1.0, 0.9, 0.0), 0]])),
        new ColorOverLife(
          new Gradient(
            [
              [new QVector3(1, 1, 1), 0],
              [new QVector3(accent.r, accent.g, accent.b), 1],
            ],
            [
              [0.85, 0],
              [0.0, 1],
            ],
          ),
        ),
      ],
    });
    this.ambientSystem.emitter.name = 'Quarks_Ambient_Motes';
    this.ambientSystem.emitter.position.set(0, 4.5, 0);
    this.batchRenderer.addSystem(this.ambientSystem);
    scene.add(this.ambientSystem.emitter);

    // 2) Reusable combat / ultimate burst emitter (triggered on demand via emitBurst)
    const burstMat = new THREE.MeshBasicMaterial({
      map: this.softSpriteTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.burstSystem = new ParticleSystem({
      duration: 0.45,
      looping: false,
      autoDestroy: false,
      startLife: new IntervalValue(0.24, 0.56),
      startSpeed: new IntervalValue(3.4, 8.2),
      startSize: new IntervalValue(0.18, 0.46),
      startColor: new ColorRange(
        new QVector4(1.0, 0.88, 0.45, 0.96),
        new QVector4(0.98, 0.45, 0.65, 0.92),
      ),
      worldSpace: true,
      emissionOverTime: new ConstantValue(0),
      emissionBursts: [
        {
          time: 0,
          count: new ConstantValue(22),
          cycle: 1,
          interval: 0.01,
          probability: 1,
        },
      ],
      shape: new ConeEmitter({
        radius: 0.25,
        angle: Math.PI * 0.45,
      }),
      material: burstMat,
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new SizeOverLife(new PiecewiseBezier([[new Bezier(1.0, 0.8, 0.35, 0.0), 0]])),
        new ColorOverLife(
          new Gradient(
            [
              [new QVector3(1, 1, 1), 0],
              [new QVector3(1, 0.5, 0.75), 1],
            ],
            [
              [1.0, 0],
              [0.0, 1],
            ],
          ),
        ),
      ],
    });
    this.burstSystem.emitter.name = 'Quarks_Combat_Burst';
    this.burstSystem.stop();
    this.batchRenderer.addSystem(this.burstSystem);
    scene.add(this.burstSystem.emitter);
  }

  private createSoftParticleTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.32, 'rgba(255, 248, 224, 0.85)');
    grad.addColorStop(0.68, 'rgba(255, 224, 160, 0.28)');
    grad.addColorStop(1, 'rgba(255, 224, 160, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  public setVisible(visible: boolean): void {
    this.batchRenderer.visible = visible;
  }

  public setCenter(x: number, y: number, z: number): void {
    this.ambientSystem.emitter.position.set(x, y, z);
  }

  public emitBurst(pos: THREE.Vector3): void {
    if (this.disposed) return;
    this.burstSystem.emitter.position.copy(pos);
    this.burstSystem.restart();
  }

  public update(dt: number): void {
    if (this.disposed || !this.batchRenderer.visible) return;
    this.batchRenderer.update(Math.min(0.05, Math.max(0.001, dt)));
  }

  public dispose(scene?: THREE.Scene): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ambientSystem.dispose();
    this.burstSystem.dispose();
    if (scene) {
      scene.remove(this.ambientSystem.emitter);
      scene.remove(this.burstSystem.emitter);
      scene.remove(this.batchRenderer);
    }
    this.softSpriteTex.dispose();
  }
}
