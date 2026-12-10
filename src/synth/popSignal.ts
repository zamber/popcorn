/**
 * Deterministic synthetic popcorn-popping signal.
 * Shared by: the in-app demo source (?demo=1), the WAV generator script,
 * and the unit tests. Pure — no DOM, no node APIs.
 */

export interface SynthPop {
  atMs: number;
  amp?: number;
}

/** rising-then-falling white noise swell — sits below the pop threshold */
export interface NoiseSwell {
  atMs: number;
  durMs: number;
  amp: number;
}

/** deterministic PRNG (LCG) so tests and demos are reproducible */
export function makeRng(seed = 0x2f6e2b1): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state / 0x100000000) * 2 - 1; // -1..1
  };
}

/**
 * Render a mono signal of `durationMs` containing a pop at each entry of `pops`.
 * A pop = short noise burst + low thump + downward chirp, ~90 ms, exponential decay.
 */
export function renderPopSignal(
  sampleRate: number,
  durationMs: number,
  pops: SynthPop[],
  noiseFloor = 0.012,
  seed = 0x2f6e2b1,
  swells: NoiseSwell[] = [],
): Float32Array<ArrayBuffer> {
  const n = Math.max(0, Math.floor((sampleRate * durationMs) / 1000));
  const out = new Float32Array(n);
  const rand = makeRng(seed);

  for (let i = 0; i < n; i++) out[i] = rand() * noiseFloor;

  // noise swells: raised-cosine envelope, rise then fall
  for (const s of swells) {
    const start = Math.floor((s.atMs / 1000) * sampleRate);
    const len = Math.floor((s.durMs / 1000) * sampleRate);
    for (let i = 0; i < len && start + i < n; i++) {
      const u = i / len;
      const env = Math.sin(Math.PI * u) ** 2;
      out[start + i] += s.amp * rand() * env;
    }
  }

  const popLen = Math.floor(sampleRate * 0.09);
  for (const p of pops) {
    const amp = p.amp ?? 1;
    const start = Math.floor((p.atMs / 1000) * sampleRate);
    for (let i = 0; i < popLen && start + i < n; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 55);
      const chirp = Math.sin(2 * Math.PI * (220 + 900 * Math.exp(-t * 40)) * t);
      const thump = Math.sin(2 * Math.PI * 90 * t) * Math.exp(-t * 30);
      out[start + i] += amp * (rand() * 0.9 + thump * 0.6 + chirp * 0.15) * env;
    }
  }

  for (let i = 0; i < n; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  return out;
}

/**
 * A looping demo performance: batches of pops with realistic 250–700 ms gaps,
 * separated by long silences so the detector fires a victory between batches.
 * Each silence also carries a rising/falling white-noise swell (below the pop
 * threshold) so the oil has something to chew on between batches.
 */
export interface DemoProgram {
  pops: SynthPop[];
  swells: NoiseSwell[];
}

export function demoProgram(durationMs: number, seed = 0xc0ffee): DemoProgram {
  const rand = makeRng(seed);
  const pops: SynthPop[] = [];
  const swells: NoiseSwell[] = [];
  let t = 800;
  while (t < durationMs - 1500) {
    const batchLen = 6 + Math.floor(rand() * 0.5 + 4); // 6..9 pops (rand can be negative)
    for (let i = 0; i < batchLen && t < durationMs - 1500; i++) {
      pops.push({ atMs: Math.round(t), amp: 0.75 + (rand() * 0.5 + 0.5) * 0.5 });
      t += 250 + Math.abs(rand()) * 450;
    }
    // swell centered in the inter-batch silence
    swells.push({ atMs: Math.round(t + 700), durMs: 4200, amp: 0.1 });
    t += 6500; // long silence → victory
  }
  return { pops, swells };
}

export function demoSchedule(durationMs: number, seed = 0xc0ffee): SynthPop[] {
  return demoProgram(durationMs, seed).pops;
}
