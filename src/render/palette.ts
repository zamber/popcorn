export interface Palette {
  bg: string;
  oil: string;
  oilDeep: string;
  sheen: string;
  bubble: string;
  bubbleEdge: string;
  kernel: string;
  kernelDark: string;
  kernelLight: string;
  popcorn: string[];
  popcornDark: string;
  accent: string;
  wave: string;
  flash: string;
  vignette: string;
  glow: string;
}

/** day kitchen */
export const LIGHT: Palette = {
  bg: '#f3e9d2',
  oil: '#d98a2b',
  oilDeep: '#a85f14',
  sheen: '#ffd98a',
  bubble: 'rgba(255, 232, 180, 0.5)',
  bubbleEdge: 'rgba(122, 66, 10, 0.55)',
  kernel: '#e8b64c',
  kernelDark: '#8a5a17',
  kernelLight: '#ffe9a8',
  popcorn: ['#fff6e0', '#ffe9b0', '#f7d488', '#fffdf4', '#f2c979'],
  popcornDark: '#7a4a12',
  accent: '#e0447c',
  wave: '#fff3d6',
  flash: 'rgba(255, 244, 214, 0.85)',
  vignette: 'rgba(120, 72, 0, 0.14)',
  glow: 'rgba(255, 190, 90, 0.35)',
};

/** night room — the popcorn pops under a warm lamp */
export const DARK: Palette = {
  bg: '#0a0910',
  oil: '#1c1220',
  oilDeep: '#0e0812',
  sheen: '#4a2f1a',
  bubble: 'rgba(255, 190, 110, 0.28)',
  bubbleEdge: 'rgba(0, 0, 0, 0.6)',
  kernel: '#d9a441',
  kernelDark: '#5c3a10',
  kernelLight: '#ffd98a',
  popcorn: ['#ffe9c4', '#f7d488', '#e8bd6a', '#fff6e0', '#d9a95c'],
  popcornDark: '#3a2408',
  accent: '#ff4fa3',
  wave: '#ffd23f',
  flash: 'rgba(255, 190, 90, 0.55)',
  vignette: 'rgba(0, 0, 0, 0.62)',
  glow: 'rgba(255, 170, 70, 0.16)',
};

export function paletteFor(theme: 'light' | 'dark'): Palette {
  return theme === 'dark' ? DARK : LIGHT;
}
