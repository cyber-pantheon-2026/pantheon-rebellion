/**
 * Animation-First Combat Timeline Engine (Fine-Grained OOP Module).
 *
 * Enforces true Action-RPG / DMC5 / Genshin combat authority:
 *  - Every attack is driven by the active `THREE.AnimationAction.time` (clip-space seconds)
 *    through 3 phases: Wind-Up -> Active Impact (fires ONCE) -> Follow-Through / Cancel Window.
 *  - ZERO damage, ZERO slash/shockwave VFX, and ZERO projectiles fire at t = 0 on keypress!
 *  - Dodge-cancel (`Shift`), Tag-Swap (`C`), or Player Stagger (`Hit`) before `impactTime`
 *    cleanly aborts all unfired impact events (ZERO ghost hits!).
 *  - Late-windup / active-frame keypresses are captured by an expiring Input Buffer and
 *    dispatched seamlessly at `cancelTime` so combos feel ultra-responsive, never sluggish.
 */

export type CombatActionPhase = 'idle' | 'windup' | 'active' | 'followthrough';

export type BufferedCombatInput = 'light' | 'heavy' | 'ultimate';

export type CombatCancelReason = 'dodge' | 'tag_swap' | 'stagger' | 'override' | 'reset';

export interface CombatMoveTiming {
  readonly animName: string;
  readonly timeScale: number;
  /** Clip-space seconds when the weapon swing / cast apex lands (fires VFX + damage ONCE) */
  readonly impactTime: number;
  /** Clip-space seconds when follow-through cancel & buffered combo chaining opens */
  readonly cancelTime: number;
  /** Clip-space seconds until movement lock releases */
  readonly moveLockUntilTime: number;
  /** Clip-space seconds when the action finishes cleanly */
  readonly endTime: number;
}

/**
 * Authoritative clip-space keyframe timings calibrated to actual Mixamo clip durations
 * (`Attack_Combo_1=1.50s`, `Attack_Combo_2=1.57s`, `Attack_Combo_3=2.30s`, `Ultimate=3.53s`,
 * `Cast_1=2.30s`, `Cast_2=2.67s`, `Area_Lightning=3.13s`).
 */
export const HERO_COMBAT_TIMINGS = {
  blade: {
    combo1: {
      animName: 'Attack_Combo_1',
      timeScale: 1.58,
      impactTime: 0.34, // ~215ms real wind-up
      cancelTime: 0.62, // ~392ms real cancel window
      moveLockUntilTime: 0.48,
      endTime: 1.18,
    },
    combo2: {
      animName: 'Attack_Combo_2',
      timeScale: 1.58,
      impactTime: 0.36, // ~228ms real wind-up
      cancelTime: 0.66, // ~418ms real cancel window
      moveLockUntilTime: 0.5,
      endTime: 1.24,
    },
    combo3: {
      animName: 'Attack_Combo_3',
      timeScale: 1.48,
      impactTime: 0.46, // ~310ms real heavy wind-up
      cancelTime: 0.88, // ~595ms real cancel window
      moveLockUntilTime: 0.68,
      endTime: 1.65,
    },
    heavy: {
      animName: 'Attack_Combo_3',
      timeScale: 1.45,
      impactTime: 0.44, // ~303ms real heavy wind-up
      cancelTime: 0.84, // ~579ms real cancel window
      moveLockUntilTime: 0.66,
      endTime: 1.6,
    },
    airLight: {
      animName: 'Attack_Combo_1',
      timeScale: 1.65,
      impactTime: 0.24, // ~145ms crisp aerial startup
      cancelTime: 0.46,
      moveLockUntilTime: 0.32,
      endTime: 0.72,
    },
    airHeavy: {
      animName: 'Attack_Combo_2',
      timeScale: 1.55,
      impactTime: 0.28, // ~180ms aerial cleave startup
      cancelTime: 0.54,
      moveLockUntilTime: 0.38,
      endTime: 0.84,
    },
    ultimate: {
      animName: 'Ultimate',
      timeScale: 1.25,
      impactTime: 0.52, // ~416ms dramatic spin charge
      cancelTime: 1.25,
      moveLockUntilTime: 0.85,
      endTime: 1.85,
    },
  },
  gemini: {
    cast1: {
      animName: 'Cast_1',
      timeScale: 1.45,
      impactTime: 0.34, // ~234ms wand draw-back -> starlight release
      cancelTime: 0.64,
      moveLockUntilTime: 0.44,
      endTime: 1.15,
    },
    cast2: {
      animName: 'Cast_2',
      timeScale: 1.45,
      impactTime: 0.38, // ~262ms dual-star release
      cancelTime: 0.7,
      moveLockUntilTime: 0.48,
      endTime: 1.25,
    },
    combo3Lightning: {
      animName: 'Area_Lightning',
      timeScale: 1.35,
      impactTime: 0.48, // ~355ms staff summon -> sky thunder
      cancelTime: 0.92,
      moveLockUntilTime: 0.64,
      endTime: 1.52,
    },
    heavyLightning: {
      animName: 'Area_Lightning',
      timeScale: 1.35,
      impactTime: 0.48, // ~355ms staff charge -> sky thunder
      cancelTime: 0.92,
      moveLockUntilTime: 0.64,
      endTime: 1.52,
    },
    ultimate: {
      animName: 'Area_Lightning',
      timeScale: 1.25,
      impactTime: 0.56, // ~448ms supernova summon -> 5-pillar detonation
      cancelTime: 1.25,
      moveLockUntilTime: 0.85,
      endTime: 1.82,
    },
  },
} as const satisfies Record<'blade' | 'gemini', Record<string, CombatMoveTiming>>;

export interface CombatActionSpec {
  id: string;
  timing: CombatMoveTiming;
  comboStep?: number;
  /** Fired ONCE when animation clip time reaches `timing.impactTime` */
  onImpact: () => void;
  /** Optional hook fired if aborted via dodge/swap/stagger before completion */
  onCancel?: (reason: CombatCancelReason, hadImpacted: boolean) => void;
}

export interface CombatTimelineTickResult {
  impactedThisTick: boolean;
  finishedThisTick: boolean;
  /** Non-null when an early buffered input should chain immediately at the cancel window */
  readyBufferedInput: BufferedCombatInput | null;
}

export interface CombatTimelineSnapshot {
  activeMoveId: string | null;
  animName: string | null;
  phase: CombatActionPhase;
  clipTime: number;
  impactTime: number;
  cancelTime: number;
  endTime: number;
  impactFired: boolean;
  movementLocked: boolean;
  bufferedInput: BufferedCombatInput | null;
}

interface ActiveActionState {
  spec: CombatActionSpec;
  clipTime: number;
  impactFired: boolean;
}

export class CombatTimelineEngine {
  private active: ActiveActionState | null = null;
  private bufferedInput: BufferedCombatInput | null = null;
  private bufferRemainingSec = 0;
  private readonly bufferTtlSec: number;

  constructor(bufferTtlSec = 0.45) {
    this.bufferTtlSec = bufferTtlSec;
  }

  public isActive(): boolean {
    return this.active !== null;
  }

  public getActiveAnimName(): string | null {
    return this.active ? this.active.spec.timing.animName : null;
  }

  public isMovementLocked(): boolean {
    if (!this.active) return false;
    return this.active.clipTime < this.active.spec.timing.moveLockUntilTime;
  }

  public isInCancelWindow(): boolean {
    if (!this.active) return true;
    return this.active.clipTime >= this.active.spec.timing.cancelTime;
  }

  public getPhase(): CombatActionPhase {
    if (!this.active) return 'idle';
    const { clipTime, impactFired, spec } = this.active;
    if (clipTime < spec.timing.impactTime && !impactFired) return 'windup';
    if (clipTime < spec.timing.cancelTime) return 'active';
    return 'followthrough';
  }

  /**
   * Starts a new animation-driven combat action at clipTime = 0 (Wind-Up).
   * Guaranteed NOT to invoke `spec.onImpact` during `start()`.
   */
  public start(spec: CombatActionSpec): void {
    if (this.active) {
      this.active.spec.onCancel?.('override', this.active.impactFired);
    }
    this.active = {
      spec,
      clipTime: 0,
      impactFired: false,
    };
    this.bufferedInput = null;
    this.bufferRemainingSec = 0;
  }

  /**
   * Queues a follow-up input during wind-up / active frames so it triggers seamlessly
   * on the exact frame the animation enters its follow-through cancel window.
   */
  public bufferInput(input: BufferedCombatInput): void {
    if (!this.active) return;
    // Ultimate always takes priority over light/heavy in the buffer
    if (this.bufferedInput === 'ultimate' && input !== 'ultimate') return;
    this.bufferedInput = input;
    this.bufferRemainingSec = this.bufferTtlSec;
  }

  /**
   * Immediately cancels any in-progress action (Dodge / Tag-Swap / Player Stagger).
   * If cancelled before `impactTime`, `onImpact` will NEVER fire (zero ghost hits!).
   */
  public cancel(reason: CombatCancelReason): boolean {
    const hadUnfiredImpact = Boolean(this.active && !this.active.impactFired);
    if (this.active) {
      const prev = this.active;
      this.active = null;
      prev.spec.onCancel?.(reason, prev.impactFired);
    }
    this.bufferedInput = null;
    this.bufferRemainingSec = 0;
    return hadUnfiredImpact;
  }

  /**
   * Advances the timeline using the live `AnimationAction.time` (primary authority)
   * or `fallbackDtSec * timeScale` when no AnimationMixer is present.
   */
  public tick(
    liveActionClipTime: number | null,
    fallbackDtSec: number,
  ): CombatTimelineTickResult {
    const res: CombatTimelineTickResult = {
      impactedThisTick: false,
      finishedThisTick: false,
      readyBufferedInput: null,
    };

    if (this.bufferRemainingSec > 0) {
      this.bufferRemainingSec = Math.max(0, this.bufferRemainingSec - Math.max(0, fallbackDtSec));
      if (this.bufferRemainingSec === 0) {
        this.bufferedInput = null;
      }
    }

    if (!this.active) return res;

    const act = this.active;
    const { timing } = act.spec;

    // Animation-first authority: trust live THREE.AnimationAction.time whenever valid & non-negative
    if (liveActionClipTime !== null && Number.isFinite(liveActionClipTime) && liveActionClipTime >= 0) {
      act.clipTime = Math.max(act.clipTime, liveActionClipTime);
    } else {
      act.clipTime += Math.max(0, fallbackDtSec) * timing.timeScale;
    }

    // 1) Active Impact Keyframe (fires ONCE per swing/cast, strictly when clipTime >= impactTime)
    if (!act.impactFired && act.clipTime >= timing.impactTime) {
      act.impactFired = true;
      res.impactedThisTick = true;
      act.spec.onImpact();
      // Guard: onImpact itself could trigger a state reset/cancel
      if (!this.active || this.active !== act) {
        return res;
      }
    }

    // 2) Follow-Through Cancel Window: pop buffered input immediately if queued!
    if (this.bufferedInput && act.clipTime >= timing.cancelTime) {
      res.readyBufferedInput = this.bufferedInput;
      this.bufferedInput = null;
      this.bufferRemainingSec = 0;
      return res;
    }

    // 3) Natural Action Completion
    if (act.clipTime >= timing.endTime) {
      this.active = null;
      res.finishedThisTick = true;
    }

    return res;
  }

  public getSnapshot(): CombatTimelineSnapshot {
    if (!this.active) {
      return {
        activeMoveId: null,
        animName: null,
        phase: 'idle',
        clipTime: 0,
        impactTime: 0,
        cancelTime: 0,
        endTime: 0,
        impactFired: false,
        movementLocked: false,
        bufferedInput: this.bufferedInput,
      };
    }
    const { spec, clipTime, impactFired } = this.active;
    return {
      activeMoveId: spec.id,
      animName: spec.timing.animName,
      phase: this.getPhase(),
      clipTime: Number(clipTime.toFixed(3)),
      impactTime: spec.timing.impactTime,
      cancelTime: spec.timing.cancelTime,
      endTime: spec.timing.endTime,
      impactFired,
      movementLocked: this.isMovementLocked(),
      bufferedInput: this.bufferedInput,
    };
  }
}
