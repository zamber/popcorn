import './style.css';
import { PopDetector, DetectorSettings } from './audio/detector';
import { PopAudio } from './audio/graph';
import { playChime } from './audio/chime';
import { Scene, AppState } from './render/scene3';
import { Waveform } from './render/waveform';
import { themeFor } from './render/palette';
import { Settings, loadSettings, applyTheme, resolveTheme, thresholdFromSensitivity, ResolvedTheme } from './settings';
import { SettingsPanel } from './ui/settingsPanel';

const MIN_GAP_MS = 120;

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const waveSvg = document.getElementById('wave') as unknown as SVGSVGElement;

const settings = loadSettings();
applyTheme(settings.theme);

let theme: ResolvedTheme = resolveTheme(settings.theme);
const scene = new Scene(canvas, themeFor(theme));

// isolation viewer for design passes: ?model=kernel|box|oil&az=30&el=55&static=1
const params = new URLSearchParams(location.search);
const modelParam = params.get('model');
const isolated = modelParam === 'kernel' || modelParam === 'box' || modelParam === 'oil' ? modelParam : null;
if (isolated) {
  scene.isolate(isolated, Number(params.get('az') ?? 30), Number(params.get('el') ?? 55), params.has('static'));
}
const waveform = new Waveform(waveSvg);
const audio = new PopAudio();

let state: AppState = 'idle';
let detector: PopDetector | null = null;

function detectorSettings(): DetectorSettings {
  return {
    threshold: thresholdFromSensitivity(settings.sensitivity),
    minGapMs: MIN_GAP_MS,
    silenceMs: settings.gapSec * 1000,
  };
}

const panel = new SettingsPanel(settings, {
  onChange(s: Settings) {
    if (detector) detector.settings = detectorSettings();
    const t = resolveTheme(s.theme);
    if (t !== theme) {
      theme = t;
      scene.applyTheme(themeFor(theme));
    }
  },
});
panel.setStatus('idle');

const mediaQuery = matchMedia('(prefers-color-scheme: dark)');
mediaQuery.addEventListener('change', () => {
  const t = resolveTheme(settings.theme);
  if (t !== theme) {
    theme = t;
    scene.applyTheme(themeFor(theme));
  }
});

async function startSession(): Promise<void> {
  if (isolated) return; // isolation viewer: no sessions
  if (state === 'listening') return; // already recording; tap again only after victory
  const demo = new URLSearchParams(location.search).has('demo');
  try {
    await audio.start(demo ? 'demo' : 'mic');
    audio.setMonitor(true);
    panel.setStatus(audio.kind ?? 'mic');
  } catch {
    // mic unavailable/denied → fall back to the synthetic demo so the app still runs
    await audio.start('demo');
    audio.setMonitor(true);
    panel.setStatus('demo');
  }
  detector = new PopDetector(detectorSettings(), audio.ctx!.sampleRate);
  detector.reset();
  waveform.clear();
  scene.resetKernel();
  scene.startWave(kernelRadius());
  state = 'listening';
}

function kernelRadius(): number {
  const minDim = Math.min(window.innerWidth, window.innerHeight);
  return (minDim * settings.kernelPct) / 100 / 2;
}

function victory(): void {
  state = 'victory'; // stays until the user taps — tap starts the next round
  scene.popBox();
  scene.setSilenceProgress(null);
  audio.setMonitor(false); // stop the (demo) recording from playing over the box
  if (audio.ctx) playChime(audio.ctx);
}

canvas.addEventListener('pointerdown', (e) => {
  if (isolated) {
    dragAz = e.clientX;
    dragging = true;
    return;
  }
  void startSession();
});
// drag to orbit in isolation mode
let dragging = false;
let dragAz = 0;
window.addEventListener('pointermove', (e) => {
  if (isolated && dragging) {
    scene.az += (e.clientX - dragAz) * 0.01;
    dragAz = e.clientX;
    scene.orbitStatic = true;
  }
});
window.addEventListener('pointerup', () => (dragging = false));
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    void startSession();
  }
});
window.addEventListener('resize', () => scene.resize());

function frame(tMs: number): void {
  if (state === 'listening' && detector && audio.ready) {
    const chunk = audio.read();
    if (chunk) {
      let peak = 0;
      for (let i = 0; i < chunk.samples.length; i++) {
        const a = Math.abs(chunk.samples[i]);
        if (a > peak) peak = a;
      }
      waveform.push(Math.min(1, peak * 1.8), chunk.atMs);
      scene.setAudioLevel(peak); // live level drives the oil agitation
      const res = detector.push(chunk.samples, chunk.atMs);
      for (const pop of res.pops) {
        scene.popBurst();
        waveform.markPop(pop.atMs);
        // no per-pop sound — the oil + waveform carry the feedback
      }
      if (detector.popCount > 0) {
        scene.setSilenceProgress(Math.min(1, detector.silenceForMs(res.nowMs) / detector.settings.silenceMs));
      }
      if (res.victoryAtMs !== null) victory();
    }
  }
  scene.draw(tMs, state, kernelRadius());
  waveform.draw();
  (window as unknown as { __pop: unknown }).__pop = {
    state,
    popCount: detector?.popCount ?? 0,
    source: audio.kind,
    settings: { ...settings },
    theme,
    scene,
  };
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
