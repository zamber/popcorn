import { describe, it, expect } from 'vitest';
import { encodeWav } from '../src/synth/wav';
import { renderPopSignal } from '../src/synth/popSignal';

describe('encodeWav', () => {
  it('writes a valid RIFF/WAVE header and 16-bit data', () => {
    const sig = renderPopSignal(8000, 100, [{ atMs: 20 }]);
    const wav = encodeWav(sig, 8000);
    const s = (off: number, len: number) => String.fromCharCode(...wav.subarray(off, off + len));
    expect(s(0, 4)).toBe('RIFF');
    expect(s(8, 4)).toBe('WAVE');
    expect(s(12, 4)).toBe('fmt ');
    expect(s(36, 4)).toBe('data');
    const dv = new DataView(wav.buffer);
    expect(dv.getUint32(24, true)).toBe(8000);
    expect(dv.getUint16(22, true)).toBe(1);
    expect(dv.getUint16(34, true)).toBe(16);
    expect(wav.length).toBe(44 + sig.length * 2);
    expect(dv.getUint32(40, true)).toBe(sig.length * 2);
  });
});
