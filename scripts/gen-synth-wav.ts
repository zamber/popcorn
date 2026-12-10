/**
 * Generate demo-popcorn.wav — a synthetic mic recording of popping corn.
 * Play it near your mic (or into a virtual audio cable) to test the real
 * mic path without popping actual corn:
 *   npm run synth && aplay demo-popcorn.wav   (or any player)
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderPopSignal, demoProgram } from '../src/synth/popSignal';
import { encodeWav } from '../src/synth/wav';

const SR = 44100;
const DURATION_MS = 40_000;

const program = demoProgram(DURATION_MS);
const signal = renderPopSignal(SR, DURATION_MS, program.pops, 0.012, 0xc0ffee, program.swells);
const wav = encodeWav(signal, SR);
const out = fileURLToPath(new URL('../demo-popcorn.wav', import.meta.url));
writeFileSync(out, wav);
console.log(`wrote ${out} (${(wav.length / 1e6).toFixed(2)} MB, ${DURATION_MS / 1000}s @ ${SR} Hz)`);
