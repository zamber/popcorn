# pop

A popcorn timing toy for the browser. Tap the kernel sitting in the oil → a wave
rolls out and the app starts listening → when the pops stop for a few seconds,
a chime plays and the kernel pops into popcorn. Local only: Web Audio API +
a plain peak detector, no backend, no tracking.

## Run

```sh
npm install
npm run dev        # http://localhost:5173
```

Tap (or click / Space) the kernel. It listens through your mic; when the gap
between pops exceeds the configured silence, the batch ends: chime + popcorn.

### No corn at hand?

- `?demo=1` — open `http://localhost:5173/?demo=1`: a synthetic popping
  performance plays through the real AudioContext graph (audible), no mic needed.
- `npm run synth` — writes `demo-popcorn.wav` (40 s of synthetic pops). Play it
  near the mic to exercise the real mic path.

## Settings

Cog, top right. Persisted in `localStorage` under `pop.settings.v1`:

- **GAP** — silence after the last pop that ends the batch (1–8 s, default 4)
- **SENS** — detection sensitivity 0–100 (maps to peak threshold 0.5–0.06)
- **SIZE** — kernel diameter as % of the shortest screen side (15–35, default 25)
- theme icons — auto / light / dark

Dark theme is driven by the CSS selector `[data-theme='dark']` (see
`src/style.css`), with `prefers-color-scheme: dark` covering `auto`. In dark
the pan is a night room under a warm lamp.

## Test

```sh
npm test           # vitest: detector, synth signal, settings, wav encoder
npm run typecheck  # tsc --noEmit
npm run e2e        # build + headless Chromium click-through in ?demo=1:
                   # idle → listening → victory (≥5 pops) → idle, settings
                   # persistence, both themes; screenshots in docs/shots/
```

`npm run e2e` uses the Chromium build cached in `~/.cache/ms-playwright`
(override with `POP_CHROMIUM=/path/to/chrome`).

## How it works

```
mic / demo synth ──► AudioContext ──► AnalyserNode ──► rAF loop ──► PopDetector (pure peak detection)
                                                          │                │
                                              canvas pixel renderer ◄────┴── pops, victory, silence arc
                                              d3 waveform strip ◄─────────┘
```

- `src/audio/detector.ts` — pure peak detector: threshold + refractory
  (`minGapMs`) + batch-end silence (`silenceMs`). Unit-tested against the
  synthetic signal with known pop times.
- `src/synth/popSignal.ts` — deterministic synthetic pop signal, shared by the
  demo mode, the WAV generator, and the tests.
- `src/render/scene.ts` — fullscreen low-res canvas (÷4, `image-rendering:
  pixelated`) for the defyallchallenges-style chunky look: oil with sheen +
  dither + bubbles, kernel, expanding wave, low-poly popcorn on victory.
- `src/render/waveform.ts` — d3 strip of recent amplitude with pop ticks.
- UI copy is intentionally almost zero; the idle pulse ring is the tap hint.

Tickets: `TICKETS.md`.
