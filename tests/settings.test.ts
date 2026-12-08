import { describe, it, expect } from 'vitest';
import {
  Settings,
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  loadSettings,
  saveSettings,
  sanitize,
  thresholdFromSensitivity,
  resolveTheme,
} from '../src/settings';

function memStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    map,
  };
}

describe('settings', () => {
  it('returns defaults when storage is empty', () => {
    expect(loadSettings(memStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips through storage', () => {
    const s: Settings = { gapSec: 5.5, sensitivity: 80, kernelPct: 30, theme: 'dark' };
    const store = memStorage();
    saveSettings(s, store);
    expect(store.map.has(SETTINGS_KEY)).toBe(true);
    expect(loadSettings(store)).toEqual(s);
  });

  it('merges partial stored values with defaults', () => {
    const store = memStorage({ [SETTINGS_KEY]: JSON.stringify({ gapSec: 2 }) });
    expect(loadSettings(store)).toEqual({ ...DEFAULT_SETTINGS, gapSec: 2 });
  });

  it('falls back to defaults on corrupt JSON', () => {
    const store = memStorage({ [SETTINGS_KEY]: '{not json' });
    expect(loadSettings(store)).toEqual(DEFAULT_SETTINGS);
  });

  it('sanitize clamps out-of-range values', () => {
    expect(sanitize({ gapSec: 99, sensitivity: -5, kernelPct: 500, theme: 'blue' as never })).toEqual({
      gapSec: 8,
      sensitivity: 0,
      kernelPct: 35,
      theme: 'auto',
    });
  });

  it('threshold decreases as sensitivity increases', () => {
    expect(thresholdFromSensitivity(0)).toBeCloseTo(0.5);
    expect(thresholdFromSensitivity(100)).toBeCloseTo(0.06);
    expect(thresholdFromSensitivity(80)).toBeLessThan(thresholdFromSensitivity(20));
  });

  it('resolveTheme honors explicit choices and prefers-color-scheme for auto', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
  });
});
