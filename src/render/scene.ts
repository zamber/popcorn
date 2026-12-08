import type { Palette } from './palette';
import { makeRng } from '../synth/popSignal';

export type AppState = 'idle' | 'listening' | 'victory';

const PIXEL = 4; // low-res buffer → chunky pixels when scaled up

interface Bubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  wob: number;
  life: number;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  v: number;
  alpha: number;
}

interface Wave {
  r: number;
  v: number;
  maxR: number;
  /** click wave: hot accent, slow, bold. idle hint: faint oil-colored pulse */
  strong: boolean;
}

interface Poly {
  pts: [number, number][];
  cy: number; // blob center y in unit space — used for light-from-top shading
}

/**
 * Fullscreen pixel renderer: the oil pan, the kernel, the click wave,
 * popcorn on victory. Drawn into a low-res buffer and scaled up with
 * smoothing off → defyallchallenges-style chunky pixels.
 *
 * All sizes passed in from outside are CSS pixels; internally everything
 * is buffer pixels (CSS px / PIXEL).
 */
export class Scene {
  private buf: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private noise: HTMLCanvasElement;
  private bubbles: Bubble[] = [];
  private ripples: Ripple[] = [];
  private waves: Wave[] = [];
  private popcorn: Poly[] | null = null;
  private popcornScale = 0;
  private popcornRot = 0;
  private shake = 0;
  private flash = 0;
  private excitement = 0;
  private silenceProgress: number | null = null;
  private lastHintAt = 0;
  private palette: Palette;
  private bw = 0;
  private bh = 0;
  private _lastT = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    palette: Palette,
  ) {
    this.palette = palette;
    this.buf = document.createElement('canvas');
    const bctx = this.buf.getContext('2d');
    if (!bctx) throw new Error('no 2d context');
    this.bctx = bctx;
    this.noise = Scene.makeNoise();
    this.resize();
  }

  setPalette(p: Palette): void {
    this.palette = p;
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = w;
    this.canvas.height = h;
    this.bw = Math.max(160, Math.ceil(w / PIXEL));
    this.bh = Math.max(120, Math.ceil(h / PIXEL));
    this.buf.width = this.bw;
    this.buf.height = this.bh;
  }

  private static makeNoise(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(96, 96);
    const rand = makeRng(0x5eed);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = rand() > 0 ? 255 : 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 26;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  /** kernelR in CSS pixels */
  startWave(kernelRCss: number): void {
    const kr = kernelRCss / PIXEL;
    const maxR = Math.hypot(this.bw, this.bh);
    this.waves.push({ r: kr * 1.05, v: maxR / 2.2, maxR, strong: true }); // crosses the pan in ~2.2s
  }

  popBurst(): void {
    const rand = Math.random;
    this.shake = Math.min(this.shake + 2.2, 5);
    this.excitement = Math.min(this.excitement + 0.25, 1);
    this.ripples.push({
      x: rand() * this.bw,
      y: rand() * this.bh,
      r: 1.5,
      v: 26 + rand() * 20,
      alpha: 0.8,
    });
    const n = 3 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) this.spawnBubble(rand() * this.bw, rand() * this.bh, 0.8 + rand() * 2.2);
  }

  popKernel(): void {
    this.popcorn = Scene.makePopcorn(makeRng((Math.random() * 1e9) >>> 0));
    this.popcornScale = 0;
    this.flash = 1;
    this.excitement = 1;
    for (let i = 0; i < 26; i++) {
      this.spawnBubble(Math.random() * this.bw, Math.random() * this.bh, 1 + Math.random() * 3);
    }
    this.ripples.push({ x: this.bw / 2, y: this.bh / 2, r: 4, v: 60, alpha: 1 });
  }

  resetKernel(): void {
    this.popcorn = null;
    this.popcornScale = 0;
    this.silenceProgress = null;
  }

  setSilenceProgress(p: number | null): void {
    this.silenceProgress = p;
  }

  private spawnBubble(x: number, y: number, r: number): void {
    if (this.bubbles.length > 140) return;
    this.bubbles.push({
      x,
      y,
      r,
      vy: -(4 + Math.random() * 9),
      wob: Math.random() * Math.PI * 2,
      life: 1,
    });
  }

  /** unit-space popcorn cluster: many small flat-shaded puffs, lit from the top */
  private static makePopcorn(rand: () => number): Poly[] {
    const polys: Poly[] = [];
    const n = 20;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.8;
      const dist = 0.1 + Math.abs(rand()) * 0.5;
      const cx = Math.cos(a) * dist;
      const cy = Math.sin(a) * dist * 0.8;
      const br = 0.16 + Math.abs(rand()) * 0.18;
      const verts = 7;
      const pts: [number, number][] = [];
      for (let k = 0; k < verts; k++) {
        const va = (k / verts) * Math.PI * 2;
        const rr = br * (0.72 + Math.abs(rand()) * 0.5);
        pts.push([cx + Math.cos(va) * rr, cy + Math.sin(va) * rr * 0.85]);
      }
      polys.push({ pts, cy });
    }
    polys.sort((a, b) => a.cy - b.cy); // top puffs first → light shades on top
    return polys;
  }

  /** kernelR in CSS pixels */
  draw(tMs: number, state: AppState, kernelRCss: number): void {
    const dt = Math.min(0.05, this._lastT ? (tMs - this._lastT) / 1000 : 0.016);
    this._lastT = tMs;
    const p = this.palette;
    const g = this.bctx;
    const kr = kernelRCss / PIXEL; // buffer px
    const cx = this.bw / 2;
    const cy = this.bh / 2;
    const maxR = Math.hypot(this.bw, this.bh);

    // excitement decays; ambient bubbles keep the oil alive
    this.excitement = Math.max(0, this.excitement - dt * 0.25);
    if (Math.random() < dt * (2 + this.excitement * 26)) {
      this.spawnBubble(Math.random() * this.bw, this.bh * (0.35 + Math.random() * 0.65), 0.6 + Math.random() * 1.4);
    }

    g.save();
    if (this.shake > 0.2) {
      g.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      this.shake *= Math.exp(-dt * 6);
    } else this.shake = 0;

    // oil base
    g.fillStyle = p.oil;
    g.fillRect(-8, -8, this.bw + 16, this.bh + 16);
    const sheen = g.createRadialGradient(cx * 0.7, cy * 0.55, 4, cx * 0.7, cy * 0.55, maxR * 0.75);
    sheen.addColorStop(0, p.sheen);
    sheen.addColorStop(0.45, p.oil);
    sheen.addColorStop(1, p.oilDeep);
    g.globalAlpha = 0.9;
    g.fillStyle = sheen;
    g.fillRect(0, 0, this.bw, this.bh);
    g.globalAlpha = 1;

    // dither
    const off = Math.floor(tMs / 90) % 96;
    g.globalAlpha = 0.5;
    for (let x = -off; x < this.bw; x += 96)
      for (let y = off; y < this.bh; y += 96) g.drawImage(this.noise, x, y);
    g.globalAlpha = 1;

    // lamp glow (dark = night room)
    const glow = g.createRadialGradient(cx, cy, 4, cx, cy, maxR * 0.55);
    glow.addColorStop(0, p.glow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, this.bw, this.bh);

    // bubbles
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.y += b.vy * dt;
      b.wob += dt * 3;
      b.life -= dt * 0.25;
      if (b.y < -4 || b.life <= 0) {
        this.bubbles.splice(i, 1);
        continue;
      }
      const bx = b.x + Math.sin(b.wob) * 0.8;
      g.globalAlpha = Math.min(0.9, b.life) * 0.8;
      g.fillStyle = p.bubble;
      g.beginPath();
      g.arc(bx, b.y, b.r, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = Math.min(1, b.life);
      g.strokeStyle = p.bubbleEdge;
      g.lineWidth = 0.6;
      g.stroke();
    }
    g.globalAlpha = 1;

    // pop ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.r += r.v * dt;
      r.alpha -= dt * 1.4;
      if (r.alpha <= 0) {
        this.ripples.splice(i, 1);
        continue;
      }
      g.globalAlpha = r.alpha * 0.7;
      g.strokeStyle = p.wave;
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;

    // click wave(s) + idle hint pulse
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += w.v * dt;
      if (w.r > w.maxR * 1.25) {
        this.waves.splice(i, 1);
        continue;
      }
      const fade = 1 - w.r / (w.maxR * 1.25);
      for (let k = 0; k < 3; k++) {
        g.globalAlpha = fade * (w.strong ? 1.0 - k * 0.22 : 0.75 - k * 0.22);
        g.strokeStyle = w.strong ? p.accent : p.wave;
        g.lineWidth = w.strong ? 2.6 - k * 0.6 : 1.8 - k * 0.4;
        g.beginPath();
        g.arc(cx, cy, Math.max(0.1, w.r - k * 4), 0, Math.PI * 2);
        g.stroke();
      }
    }
    g.globalAlpha = 1;

    // idle hint pulse — a faint ring inviting the tap (no text)
    if (state === 'idle' && tMs - this.lastHintAt > 2600) {
      this.lastHintAt = tMs;
      this.waves.push({ r: kr * 1.05, v: maxR / 2.6, maxR: maxR * 0.45, strong: false });
    }

    // kernel or popcorn at center
    if (state === 'victory' && this.popcorn) {
      if (this.popcornScale < 1) {
        this.popcornScale = Math.min(1, this.popcornScale + dt * 2.6);
        this.popcornRot = (1 - this.popcornScale) * 0.4 * Math.sin(tMs / 90);
      }
      const e = 1 - Math.pow(1 - this.popcornScale, 3); // ease-out
      const scale = e * (1 + 0.12 * Math.sin(tMs / 260)); // gentle breathing
      const R = Math.min(kr * 2.2, (Math.min(this.bw, this.bh) * 0.42) / 2); // cap cluster at ~42% of shortest side
      g.save();
      g.translate(cx, cy);
      g.rotate(this.popcornRot);
      g.scale(scale * R, scale * R * 0.85); // squash — popcorn sits in the pan
      for (const poly of this.popcorn) {
        // light from the top: higher puffs get lighter shades (palette arrays are light→dark)
        const shadeIdx = Math.max(
          0,
          Math.min(p.popcorn.length - 1, Math.round(((0.5 - poly.cy * 0.5) * 0.5 + 0.25) * (p.popcorn.length - 1))),
        );
        g.fillStyle = p.popcorn[shadeIdx];
        g.strokeStyle = p.popcornDark;
        g.lineWidth = 0.06;
        g.beginPath();
        g.moveTo(poly.pts[0][0], poly.pts[0][1]);
        for (let k = 1; k < poly.pts.length; k++) g.lineTo(poly.pts[k][0], poly.pts[k][1]);
        g.closePath();
        g.fill();
        g.stroke();
      }
      g.restore();
    } else {
      // kernel
      const bob = state === 'idle' ? Math.sin(tMs / 480) * kr * 0.04 : 0;
      const tremble = state === 'listening' ? (Math.random() - 0.5) * 1.4 : 0;
      const ky = cy + bob + tremble;
      g.save();
      g.translate(cx + tremble, ky);
      g.fillStyle = p.kernel;
      g.strokeStyle = p.kernelDark;
      g.lineWidth = Math.max(1, kr * 0.07);
      g.beginPath();
      g.ellipse(0, 0, kr, kr * 0.82, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = p.kernelLight;
      g.beginPath();
      g.ellipse(-kr * 0.3, -kr * 0.32, kr * 0.34, kr * 0.24, -0.5, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = p.kernelDark;
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(kr * 0.1, -kr * 0.1);
      g.quadraticCurveTo(kr * 0.28, 0, kr * 0.12, kr * 0.28);
      g.stroke();
      g.restore();

      // silence-countdown arc while listening
      if (state === 'listening' && this.silenceProgress !== null) {
        g.strokeStyle = p.accent;
        g.lineWidth = 2;
        g.globalAlpha = 0.9;
        g.beginPath();
        g.arc(cx, cy, kr + 6, -Math.PI / 2, -Math.PI / 2 + Math.min(1, this.silenceProgress) * Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
      }
    }

    // victory flash
    if (this.flash > 0.01) {
      const f = g.createRadialGradient(cx, cy, 2, cx, cy, maxR * 0.7);
      f.addColorStop(0, p.flash);
      f.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = this.flash;
      g.fillStyle = f;
      g.fillRect(0, 0, this.bw, this.bh);
      g.globalAlpha = 1;
      this.flash *= Math.exp(-dt * 2.6);
    }

    // vignette
    const v = g.createRadialGradient(cx, cy, maxR * 0.28, cx, cy, maxR * 0.72);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, p.vignette);
    g.fillStyle = v;
    g.fillRect(0, 0, this.bw, this.bh);

    g.restore();

    // blit low-res buffer → full canvas, chunky pixels
    const ctx = this.canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.buf, 0, 0, this.canvas.width, this.canvas.height);
  }
}
