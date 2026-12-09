export interface Theme {
  bg: string;
  oil: string;
  sheen: string;
  kernel: string;
  kernelDark: string;
  kernelPale: string;
  popcorn: string[];
  popcornDark: string;
  boxPaper: string;
  boxStripe: string;
  boxInside: string;
  accent: string;
  wave: string;
  bubble: string;
  ambient: string;
  ambientIntensity: number;
  sun: string;
  sunIntensity: number;
  lamp: string;
  lampIntensity: number;
  table: string;
  pot: string;
  vignette: string;
}

/** day kitchen */
export const LIGHT: Theme = {
  bg: '#f3e9d2',
  oil: '#c9761f',
  sheen: '#ffcf7a',
  kernel: '#e8b64c',
  kernelDark: '#8a5a17',
  kernelPale: '#fff3d0',
  popcorn: ['#fffdf4', '#fff6e0', '#ffe9b0', '#f7d488', '#f2c979'],
  popcornDark: '#7a4a12',
  boxPaper: '#fff6e0',
  boxStripe: '#d93636',
  boxInside: '#6b3d16',
  accent: '#e0447c',
  wave: '#fff3d6',
  bubble: '#ffe8b4',
  ambient: '#fff4e0',
  ambientIntensity: 0.95,
  sun: '#fff0d0',
  sunIntensity: 1.2,
  lamp: '#ffbe5a',
  lampIntensity: 0.3,
  table: '#e6d7b8',
  pot: '#7d7d88',
  vignette: 'rgba(120, 72, 0, 0.14)',
};

/** night room — the popcorn pops under a warm lamp */
export const DARK: Theme = {
  bg: '#0a0910',
  oil: '#453359',
  sheen: '#b07a44',
  kernel: '#f0b850',
  kernelDark: '#5c3a10',
  kernelPale: '#fff0d8',
  popcorn: ['#fff6e0', '#ffe9c4', '#f7d488', '#e8bd6a', '#d9a95c'],
  popcornDark: '#3a2408',
  boxPaper: '#e8d9b8',
  boxStripe: '#b02a4a',
  boxInside: '#2a1608',
  accent: '#ff4fa3',
  wave: '#ffd23f',
  bubble: '#8a6a48',
  ambient: '#5d5470',
  ambientIntensity: 1.3,
  sun: '#9a8fc0',
  sunIntensity: 0.9,
  lamp: '#ffaa46',
  lampIntensity: 1.6,
  table: '#0d0a12',
  pot: '#241d2e',
  vignette: 'rgba(0, 0, 0, 0.62)',
};

export function themeFor(t: 'light' | 'dark'): Theme {
  return t === 'dark' ? DARK : LIGHT;
}
