import { describe, it, expect } from 'vitest';
import { renderPopSignal, demoSchedule, makeRng } from '../src/synth/popSignal';

const SR = 8000;

describe('renderPopSignal', () => {
  it('is deterministic for a fixed seed', () => {
    const a = renderPopSignal(SR, 2000, [{ atMs: 500 }]);
    const b = renderPopSignal(SR, 2000, [{ atMs: 500 }]);
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true);
  });

  it('has the requested length', () => {
    expect(renderPopSignal(SR, 2000, []).length).toBe(16000);
  });

  it('spikes at pop times and stays quiet in between', () => {
    const sig = renderPopSignal(SR, 4000, [{ atMs: 1000 }, { atMs: 3000 }]);
    const at = (ms: number) => {
      const i = Math.floor((ms / 1000) * SR);
      let m = 0;
      for (let k = 0; k < 200 && i + k < sig.length; k++) m = Math.max(m, Math.abs(sig[i + k]));
      return m;
    };
    expect(at(1000)).toBeGreaterThan(0.5);
    expect(at(3000)).toBeGreaterThan(0.5);
    expect(at(2000)).toBeLessThan(0.08); // noise floor only
  });

  it('clamps to [-1, 1]', () => {
    const sig = renderPopSignal(SR, 1000, [{ atMs: 100, amp: 5 }]);
    let m = 0;
    for (const v of sig) m = Math.max(m, Math.abs(v));
    expect(m).toBeLessThanOrEqual(1);
  });
});

describe('demoSchedule', () => {
  it('produces batches separated by silences longer than the default victory gap', () => {
    const pops = demoSchedule(40000);
    expect(pops.length).toBeGreaterThan(10);
    const sorted = pops.map((p) => p.atMs).sort((a, b) => a - b);
    let maxGap = 0;
    for (let i = 1; i < sorted.length; i++) maxGap = Math.max(maxGap, sorted[i] - sorted[i - 1]);
    expect(maxGap).toBeGreaterThan(4000); // > default 4s victory gap
  });
});

describe('makeRng', () => {
  it('is deterministic and bounded', () => {
    const r1 = makeRng(42);
    const r2 = makeRng(42);
    for (let i = 0; i < 100; i++) {
      const v = r1();
      expect(v).toBe(r2());
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
