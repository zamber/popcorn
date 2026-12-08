import { describe, it, expect } from 'vitest';
import { PopDetector, DetectorSettings } from '../src/audio/detector';
import { renderPopSignal } from '../src/synth/popSignal';

const SR = 8000;

function settings(over: Partial<DetectorSettings> = {}): DetectorSettings {
  return { threshold: 0.2, minGapMs: 120, silenceMs: 2000, ...over };
}

/** feed a whole signal through the detector in small chunks, collecting results */
function feed(det: PopDetector, signal: Float32Array, chunk = 128) {
  const allPops: { atMs: number; peak: number }[] = [];
  const victories: number[] = [];
  for (let off = 0; off < signal.length; off += chunk) {
    const slice = signal.subarray(off, Math.min(off + chunk, signal.length));
    const res = det.push(slice, (off / SR) * 1000);
    allPops.push(...res.pops);
    if (res.victoryAtMs !== null) victories.push(res.victoryAtMs);
  }
  return { allPops, victories };
}

describe('PopDetector', () => {
  it('detects synthetic pops at the right times', () => {
    const popTimes = [500, 900, 1500];
    const sig = renderPopSignal(SR, 5000, popTimes.map((t) => ({ atMs: t })));
    const det = new PopDetector(settings(), SR);
    const { allPops, victories } = feed(det, sig);
    expect(allPops.length).toBe(3);
    popTimes.forEach((t, i) => expect(Math.abs(allPops[i].atMs - t)).toBeLessThan(20));
    expect(det.popCount).toBe(3);
    // last pop at 1500 + silence 2000 → victory at ~3500, exactly once
    expect(victories.length).toBe(1);
    expect(Math.abs(victories[0] - 3500)).toBeLessThan(20);
  });

  it('fires victory only once per batch and re-arms after a new pop', () => {
    const sig = renderPopSignal(SR, 9000, [{ atMs: 500 }, { atMs: 7000 }]);
    const det = new PopDetector(settings(), SR);
    const { allPops, victories } = feed(det, sig);
    expect(allPops.map((p) => p.atMs)).toHaveLength(2);
    // batch 1: 500 + 2000 = 2500; batch 2: 7000 + 2000 = 9000 (end of signal)
    expect(victories.length).toBe(2);
    expect(Math.abs(victories[0] - 2500)).toBeLessThan(20);
    expect(Math.abs(victories[1] - 9000)).toBeLessThan(20);
  });

  it('merges a single physical pop into one event (refractory)', () => {
    const sig = renderPopSignal(SR, 3000, [{ atMs: 1000, amp: 1 }, { atMs: 1050, amp: 1 }]);
    const det = new PopDetector(settings(), SR);
    const { allPops } = feed(det, sig);
    expect(allPops.length).toBe(1);
  });

  it('splits a long loud burst into a few events, not hundreds', () => {
    // 300 ms of full-scale noise starting at 1000 ms
    const sig = new Float32Array((SR * 3000) / 1000).fill(0).map((_, i) => (i >= SR && i < SR + SR * 0.3 ? 0.9 : 0.01));
    const det = new PopDetector(settings(), SR);
    const { allPops } = feed(det, sig);
    expect(allPops.length).toBeGreaterThanOrEqual(2);
    expect(allPops.length).toBeLessThanOrEqual(4); // ~300ms / 120ms refractory
  });

  it('never fires victory without any pop', () => {
    const sig = renderPopSignal(SR, 6000, []);
    const det = new PopDetector(settings(), SR);
    const { victories } = feed(det, sig);
    expect(victories).toEqual([]);
  });

  it('ignores signal below the threshold', () => {
    const sig = renderPopSignal(SR, 3000, [{ atMs: 1000, amp: 0.15 }]); // peak ~0.15 < 0.2
    const det = new PopDetector(settings(), SR);
    const { allPops, victories } = feed(det, sig);
    expect(allPops).toEqual([]);
    expect(victories).toEqual([]);
  });

  it('reset() clears batch state', () => {
    const sig = renderPopSignal(SR, 5000, [{ atMs: 500 }]);
    const det = new PopDetector(settings(), SR);
    feed(det, sig);
    expect(det.popCount).toBe(1);
    det.reset();
    expect(det.popCount).toBe(0);
    const { victories } = feed(det, renderPopSignal(SR, 1000, []));
    expect(victories).toEqual([]);
  });
});
