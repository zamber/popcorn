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

/** day kitchen — popcorn arrays are ordered light → dark (lit from the top) */
export const LIGHT: Palette = {
  bg: '#f3e9d2',
  oil: '#c9761f',
  oilDeep: '#96520f',
  sheen: '#ffcf7a',
  bubble: 'rgba(255, 232, 180, 0.5)',
  bubbleEdge: 'rgba(122, 66, 10, 0.55)',
  kernel: '#e8b64c',
  kernelDark: '#8a5a17',
  kernelLight: '#ffe9a8',
  popcorn: ['#fffdf4', '#fff6e0', '#ffe9b0', '#f7d488', '#f2c979'],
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
  oil: '#251a30',
  oilDeep: '#120a18',
  sheen: '#54371f',
  bubble: 'rgba(255, 190, 110, 0.28)',
  bubbleEdge: 'rgba(0, 0, 0, 0.6)',
  kernel: '#d9a441',
  kernelDark: '#5c3a10',
  kernelLight: '#ffd98a',
  popcorn: ['#fff6e0', '#ffe9c4', '#f7d488', '#e8bd6a', '#d9a95c'],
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
