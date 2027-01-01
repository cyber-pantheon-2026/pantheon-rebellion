import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CombatTimelineEngine, HERO_COMBAT_TIMINGS } from '../combatTimeline.ts';

describe('CombatTimelineEngine (Animation-First Combat Priority)', () => {
  it('fires 0 damage & 0 impact VFX at t = 0 and throughout wind-up', () => {
    const timeline = new CombatTimelineEngine();
    let impactCount = 0;

    timeline.start({
      id: 'deepseek_combo_1',
      timing: HERO_COMBAT_TIMINGS.blade.combo1,
      comboStep: 1,
      onImpact: () => {
        impactCount += 1;
      },
    });

    // Immediately after keypress (t = 0)
    assert.equal(impactCount, 0);
    assert.equal(timeline.getPhase(), 'windup');
    assert.equal(timeline.isMovementLocked(), true);

    // Mid wind-up frames (clipTime < 0.34s)
    const r1 = timeline.tick(0.06, 0.04);
    assert.equal(r1.impactedThisTick, false);
    assert.equal(impactCount, 0);
    assert.equal(timeline.getPhase(), 'windup');

    const r2 = timeline.tick(0.30, 0.04);
    assert.equal(r2.impactedThisTick, false);
    assert.equal(impactCount, 0);
    assert.equal(timeline.getPhase(), 'windup');
  });

  it('fires impact VFX & damage EXACTLY ONCE when animation reaches impactTime', () => {
    const timeline = new CombatTimelineEngine();
    let impactCount = 0;

    timeline.start({
      id: 'deepseek_combo_1',
      timing: HERO_COMBAT_TIMINGS.blade.combo1,
      comboStep: 1,
      onImpact: () => {
        impactCount += 1;
      },
    });

    // Reach impact apex (0.34s)
    const hitTick = timeline.tick(0.35, 0.016);
    assert.equal(hitTick.impactedThisTick, true);
    assert.equal(impactCount, 1);
    assert.equal(timeline.getPhase(), 'active');

    // Subsequent frames must NEVER double-fire impact
    const followTick = timeline.tick(0.70, 0.016);
    assert.equal(followTick.impactedThisTick, false);
    assert.equal(impactCount, 1);
    assert.equal(timeline.getPhase(), 'followthrough');

    // Completion returns cleanly to idle
    const endTick = timeline.tick(1.20, 0.016);
    assert.equal(endTick.finishedThisTick, true);
    assert.equal(impactCount, 1);
    assert.equal(timeline.getPhase(), 'idle');
  });

  it('aborts unfired impact cleanly when dodge-cancelled, tag-swapped, or staggered before impactTime (zero ghost hits)', () => {
    for (const reason of ['dodge', 'tag_swap', 'stagger'] as const) {
      const timeline = new CombatTimelineEngine();
      let impactCount = 0;
      let cancelCaptured: { reason: string; hadImpacted: boolean } | null = null;

      timeline.start({
        id: 'gemini_heavy_lightning',
        timing: HERO_COMBAT_TIMINGS.gemini.heavyLightning,
        onImpact: () => {
          impactCount += 1;
        },
        onCancel: (r, hadImpacted) => {
          cancelCaptured = { reason: r, hadImpacted };
        },
      });

      // Advance partway into wind-up (0.20s < 0.48s)
      timeline.tick(0.20, 0.016);
      assert.equal(impactCount, 0);

      // Cancel before impact apex
      const abortedUnfired = timeline.cancel(reason);
      assert.equal(abortedUnfired, true);
      assert.deepEqual(cancelCaptured, { reason, hadImpacted: false });
      assert.equal(timeline.isActive(), false);

      // Ticking past original impactTime must NEVER fire ghost damage!
      const afterCancel = timeline.tick(0.80, 0.05);
      assert.equal(afterCancel.impactedThisTick, false);
      assert.equal(impactCount, 0);
    }
  });

  it('chains buffered late-swing input cleanly into combo step 2 right at cancelTime', () => {
    const timeline = new CombatTimelineEngine(0.5);
    const impacts: string[] = [];

    timeline.start({
      id: 'deepseek_combo_1',
      timing: HERO_COMBAT_TIMINGS.blade.combo1,
      comboStep: 1,
      onImpact: () => impacts.push('combo1'),
    });

    // Player hits J slightly early during active frame (0.42s < cancelTime 0.62s)
    timeline.tick(0.42, 0.016);
    assert.deepEqual(impacts, ['combo1']);
    timeline.bufferInput('light');

    // Still before cancel window -> buffer held, not fired yet
    const preCancel = timeline.tick(0.55, 0.016);
    assert.equal(preCancel.readyBufferedInput, null);

    // Cross cancelTime (0.62s) -> buffered 'light' pops immediately to chain combo step 2!
    const atCancel = timeline.tick(0.64, 0.016);
    assert.equal(atCancel.readyBufferedInput, 'light');

    // Start combo step 2 immediately at wind-up (0 hits until step 2's own impactTime!)
    timeline.start({
      id: 'deepseek_combo_2',
      timing: HERO_COMBAT_TIMINGS.blade.combo2,
      comboStep: 2,
      onImpact: () => impacts.push('combo2'),
    });
    assert.deepEqual(impacts, ['combo1']);
    timeline.tick(0.15, 0.016);
    assert.deepEqual(impacts, ['combo1']);
    timeline.tick(0.38, 0.016);
    assert.deepEqual(impacts, ['combo1', 'combo2']);
  });
});
