export interface Settings {
  /** silence after the last pop that ends the batch, seconds (1..8) */
  gapSec: number;
  /** 0..100, higher = lower detection threshold = more sensitive */
  sensitivity: number;
  /** kernel diameter as % of the shortest screen side (15..35) */
  kernelPct: number;
  theme: 'auto' | 'light' | 'dark';
}

export const DEFAULT_SETTINGS: Settings = {
  gapSec: 4,
  sensitivity: 60,
  kernelPct: 25,
  theme: 'auto',
};

export const SETTINGS_KEY = 'pop.settings.v1';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function loadSettings(storage: StorageLike = localStorage): Settings {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return sanitize({ ...DEFAULT_SETTINGS, ...parsed });
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings, storage: StorageLike = localStorage): void {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(sanitize(settings)));
  } catch {
    // storage full/blocked — settings just won't persist
  }
}

export function sanitize(s: Settings): Settings {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    gapSec: clamp(Number.isFinite(s.gapSec) ? s.gapSec : DEFAULT_SETTINGS.gapSec, 1, 8),
    sensitivity: clamp(Number.isFinite(s.sensitivity) ? s.sensitivity : DEFAULT_SETTINGS.sensitivity, 0, 100),
    kernelPct: clamp(Number.isFinite(s.kernelPct) ? s.kernelPct : DEFAULT_SETTINGS.kernelPct, 15, 35),
    theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'auto',
  };
}

/** sensitivity 0..100 → threshold 0.5..0.06 */
export function thresholdFromSensitivity(sensitivity: number): number {
  const t = 0.5 - (Math.min(100, Math.max(0, sensitivity)) / 100) * 0.44;
  return Math.round(t * 1000) / 1000;
}

export type ResolvedTheme = 'light' | 'dark';

export function resolveTheme(
  theme: Settings['theme'],
  prefersDark = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches,
): ResolvedTheme {
  if (theme === 'light') return 'light';
  if (theme === 'dark') return 'dark';
  return prefersDark ? 'dark' : 'light';
}

/** the dark theme is driven by the CSS selector `[data-theme='dark']` (see style.css) */
export function applyTheme(theme: Settings['theme']): void {
  document.documentElement.dataset.theme = theme;
}
