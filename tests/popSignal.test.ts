import { describe, it, expect } from 'vitest';
import { renderPopSignal, demoSchedule, demoProgram, makeRng } from '../src/synth/popSignal';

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

describe('noise swells', () => {
  it('render a rising/falling swell that peaks at its center, below pop threshold', () => {
    const sig = renderPopSignal(SR, 6000, [], 0.012, 42, [{ atMs: 2000, durMs: 3000, amp: 0.1 }]);
    const maxAt = (ms: number, span = 300) => {
      const i = Math.floor((ms / 1000) * SR);
      let m = 0;
      for (let k = 0; k < (span / 1000) * SR && i + k < sig.length; k++) m = Math.max(m, Math.abs(sig[i + k]));
      return m;
    };
    expect(maxAt(500)).toBeLessThan(0.08); // before the swell: noise floor
    expect(maxAt(3500)).toBeGreaterThan(0.05); // swell center: clearly above floor
    expect(maxAt(3500)).toBeLessThan(0.236); // but below the default pop threshold
    expect(maxAt(5800)).toBeLessThan(0.08); // after the swell
  });

  it('demo program places swells inside the inter-batch silences', () => {
    const { pops, swells } = demoProgram(40000);
    expect(swells.length).toBeGreaterThan(0);
    for (const s of swells) {
      for (const p of pops) {
        // swell must not overlap any pop (± its own half-length margin)
        const swellHalf = s.durMs / 2 + 100;
        const dist = Math.abs(p.atMs - (s.atMs + s.durMs / 2));
        expect(dist).toBeGreaterThan(swellHalf);
      }
    }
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
