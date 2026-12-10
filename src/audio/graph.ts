import { renderPopSignal, demoProgram } from '../synth/popSignal';

export type SourceKind = 'mic' | 'demo';

export const DEMO_DURATION_MS = 40_000;

/**
 * One AudioContext with one AnalyserNode. The mic and the demo synth both
 * feed that analyser, so the detector downstream is identical for both.
 * The demo is also routed to the output so you can hear it.
 */
export class PopAudio {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  kind: SourceKind | null = null;
  private stream: MediaStream | null = null;
  private nodes: AudioNode[] = [];
  private outGain: GainNode | null = null;

  get ready(): boolean {
    return this.ctx !== null && this.analyser !== null && this.ctx.state === 'running';
  }

  /** demo audio is audible through this gain; the mic never is (no feedback) */
  setMonitor(on: boolean): void {
    if (this.outGain && this.ctx) {
      this.outGain.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05);
    }
  }

  async start(kind: SourceKind): Promise<void> {
    await this.stop();
    const ctx = new AudioContext();
    await ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0; // we do our own peak detection
    this.outGain = ctx.createGain();
    this.outGain.connect(ctx.destination);
    this.ctx = ctx;
    this.analyser = analyser;
    this.kind = kind;

    if (kind === 'mic') {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      });
      const src = ctx.createMediaStreamSource(this.stream);
      src.connect(analyser); // NOT to destination — no monitoring, no feedback
      this.nodes.push(src);
    } else {
      const sr = ctx.sampleRate;
      const program = demoProgram(DEMO_DURATION_MS);
      const signal = renderPopSignal(sr, DEMO_DURATION_MS, program.pops, 0.012, 0xc0ffee, program.swells);
      const buf = ctx.createBuffer(1, signal.length, sr);
      buf.copyToChannel(signal, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(analyser);
      analyser.connect(this.outGain); // audible demo, mutable
      src.start();
      this.nodes.push(src, analyser, this.outGain);
    }
  }

  /**
   * Pull the latest time-domain chunk. `atMs` is the stream time of the
   * first sample in the returned array.
   */
  read(): { samples: Float32Array; atMs: number } | null {
    if (!this.ctx || !this.analyser) return null;
    const samples = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(samples);
    const atMs = this.ctx.currentTime * 1000 - (samples.length / this.ctx.sampleRate) * 1000;
    return { samples, atMs };
  }

  async stop(): Promise<void> {
    for (const n of this.nodes) {
      try {
        n.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    this.nodes = [];
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.ctx) {
      try {
        await this.ctx.close();
      } catch {
        /* already closed */
      }
    }
    this.ctx = null;
    this.analyser = null;
    this.kind = null;
  }
}
