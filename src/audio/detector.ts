export interface DetectorSettings {
  /** peak amplitude (0..1) that counts as a pop */
  threshold: number;
  /** refractory time: one physical pop must not register twice */
  minGapMs: number;
  /** silence after the last pop that ends the batch (victory) */
  silenceMs: number;
}

export const DEFAULT_DETECTOR_SETTINGS: DetectorSettings = {
  threshold: 0.18,
  minGapMs: 120,
  silenceMs: 4000,
};

export interface PopEvent {
  /** stream time of the detected peak, ms */
  atMs: number;
  peak: number;
}

export interface PushResult {
  pops: PopEvent[];
  /** set on the chunk where the batch ended (last pop + silenceMs), exactly once per batch */
  victoryAtMs: number | null;
  /** stream time at the end of this chunk, ms */
  nowMs: number;
}

/**
 * Plain peak detector over a stream of audio chunks.
 * Pure: no DOM, no AudioContext — feed it Float32Array chunks with their
 * stream start time and it tells you where the pops are.
 */
export class PopDetector {
  popCount = 0;
  lastPopAtMs = -Infinity;
  private victoryFired = false;

  constructor(
    public settings: DetectorSettings,
    private sampleRate: number,
  ) {}

  reset(): void {
    this.popCount = 0;
    this.lastPopAtMs = -Infinity;
    this.victoryFired = false;
  }

  /** stream time since the last pop, or Infinity when none yet */
  silenceForMs(nowMs: number): number {
    return nowMs - this.lastPopAtMs;
  }

  push(samples: Float32Array, chunkStartMs: number): PushResult {
    const { threshold, minGapMs, silenceMs } = this.settings;
    const stepMs = 1000 / this.sampleRate;
    const pops: PopEvent[] = [];

    for (let i = 0; i < samples.length; i++) {
      const atMs = chunkStartMs + i * stepMs;
      const a = Math.abs(samples[i]);
      if (a >= threshold && atMs - this.lastPopAtMs >= minGapMs) {
        pops.push({ atMs, peak: a });
        this.lastPopAtMs = atMs;
        this.popCount++;
        this.victoryFired = false;
      }
    }

    const nowMs = chunkStartMs + samples.length * stepMs;
    let victoryAtMs: number | null = null;
    if (!this.victoryFired && this.popCount > 0 && nowMs - this.lastPopAtMs >= silenceMs) {
      victoryAtMs = this.lastPopAtMs + silenceMs;
      this.victoryFired = true;
    }
    return { pops, victoryAtMs, nowMs };
  }
}
