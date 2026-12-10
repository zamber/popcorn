# Tickets — popcorn

Fresh web app: tap the kernel → it listens for pops → 3–5 s of silence → chime + popcorn.
Stack: Vite + TypeScript + Vitest + d3 + canvas pixel renderer. Local only.

| ID | Ticket | Status | Owner |
|----|--------|--------|-------|
| POP-1 | Scaffold repo, stack, git init | done | main |
| POP-2 | Peak detector core (pure) + unit tests | done | main |
| POP-3 | Synthetic pop signal + WAV generator (`npm run synth`) | done | main |
| POP-4 | Audio graph (mic + demo source) + victory chime | done | main |
| POP-5 | Pixel renderer: oil, kernel, wave, popcorn, bubbles; light + dark palettes | done | main |
| POP-6 | d3 waveform strip with pop ticks | done | main |
| POP-7 | Settings cog + localStorage + theme selector (CSS `[data-theme]` / `prefers-color-scheme`) | done | main |
| POP-8 | Unit test run green (`npm test` + `npm run typecheck`) | done | tester-unit (21/21, tsc clean, no fixes needed) |
| POP-9 | Headless e2e: build, serve, demo-mode click-through, victory, screenshots (`npm run e2e`) | done | e2e-runner (`[e2e] PASS`, 9 pops, all assertions; fixed chromium discovery + preview host in 98ff2ee) |
| POP-10 | Visual/copy review vs defyallchallenges pixel style, minimal copy check | done | reviewer (found kernel 4× units bug + popcorn/wave/palette issues; fixed in main commit, re-verified via screenshots) |
| POP-11 | README + final verify + commits | done | main |
| POP-12 | 3D low-poly rewrite (three.js, flat-shaded, 1/4-res pixelated render): distorting oil plane with pop ripples + bubbles + drifting specular lights, rotating kernel/box/puffs | done | main |
| POP-13 | Bug: demo recording kept playing over the victory box — monitor gain muted on victory | done | main |
| POP-14 | Realistic cork kernel: lathe profile (plump base, tapered crown), germ spot, flat side, slow rotation | done | main |
| POP-15 | Final design pass (reviewer2 on fresh screenshots) + corrections: flush 2-per-face stripes, pot+table, top-down camera, tipped-over kernel w/ germ patch, rings depthTest-off, shimmer swing + oil flash, subtler bubbles, waveform gain | done | reviewer2 + main |
| POP-16 | e2e re-run on the 3D build (software WebGL), all states + screenshots | done | main (`[e2e] PASS`, 9 pops, victory persists until tap, WebGL ok asserted) |
| POP-17 | Feedback round: no flash on pops (oil motion carries it instead, more violent), waveform area-fill closure bug (d3.area), kernel = upright oblong w/ white flat base + rounded tip, box interior warm brown, puffs spin with box | done | main |
| POP-18 | Re-review / design pass on the fixed build | done | manual screenshot review (reviewer3/4 subagent outputs were garbled; every feedback item verified against h-*/k2-* screenshots + code) |
| POP-19 | Publish: push to github.com/zamber/popcorn + GitHub Pages via Actions workflow | done | main (live: zamber.github.io/popcorn) |
| POP-20 | Animation/model design pass: isolation viewer (?model=&az=&el=), models checked at multiple angles, countdown ring moved into oil vertex waves, floating bubble meshes → surface froth/lather bumps that react to pops, meniscus at pot wall | done | main |

## Notes

- Demo mode: `npm run dev` then open `http://localhost:5173/?demo=1` — synthetic pops
  play through the real AudioContext graph (audible), no mic needed.
- Real-mic test without corn: `npm run synth` → play `demo-popcorn.wav` near the mic.
- Settings persisted under localStorage key `pop.settings.v1`
  (gap 1–8 s, sensitivity 0–100, kernel size 15–35 %, theme auto/light/dark).
| POP-21 | Demo audio: rising/falling white-noise swells in the silence gaps (below pop threshold); oil agitation now driven by live audio level, not just pops | done | main |
| POP-22 | Pop ripples/froth clamped to the visible viewport ellipse (computed from camera fov/aspect) — feedback always on screen, incl. narrow viewports | done | main |
| POP-23 | Widescreen: oil plane + pot scaled to cover any aspect (no side arches); box puff mound 18→26 taller/denser; per-pop tick sound removed (victory chime stays) | done | main |
| POP-24 | Popcorn foam mound: 40 big overlapping emissive-lit puffs heaped above the rim, golden palette, smaller shadow interior — verified at el30/el75 isolation + main victory view, both themes | done | main |
| POP-25 | Un-burnt the popcorn: no toasted/brown puffs, all cream-white; interior shadow lightened + shrunk, puffs cover the rim | done | main |
| POP-26 | Kernel toss physics (spring-damper, random-direction impulses on pops scaled by audio level, clamped to visible oil) + victory box cartwheel then pick-up float (bob/spin/tilt), all dt-smoothed | done | main |
| POP-27 | Oil = semi-transparent glossy golden (pot bottom disc added, shows through); kernel idle-still, stronger pop impulses + softer spring so it visibly jumps around on pops | done | main |
