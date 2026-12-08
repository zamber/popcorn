import { Settings, saveSettings, applyTheme } from '../settings';

const ICONS = {
  auto: '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 2 A6 6 0 0 1 8 14 Z" fill="currentColor"/></svg>',
  light: '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="3.2" fill="currentColor"/><g stroke="currentColor" stroke-width="1.4"><line x1="8" y1="0.8" x2="8" y2="2.6"/><line x1="8" y1="13.4" x2="8" y2="15.2"/><line x1="0.8" y1="8" x2="2.6" y2="8"/><line x1="13.4" y1="8" x2="15.2" y2="8"/><line x1="2.9" y1="2.9" x2="4.2" y2="4.2"/><line x1="11.8" y1="11.8" x2="13.1" y2="13.1"/><line x1="2.9" y1="13.1" x2="4.2" y2="11.8"/><line x1="11.8" y1="4.2" x2="13.1" y2="2.9"/></g></svg>',
  dark: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M13.5 9.5 A6 6 0 1 1 6.5 2.5 A4.8 4.8 0 0 0 13.5 9.5 Z" fill="currentColor"/></svg>',
} as const;

export type SourceStatus = 'idle' | 'mic' | 'demo' | 'error';

export interface SettingsPanelCallbacks {
  onChange(settings: Settings): void;
}

/** Cog + minimal panel. All state persists to localStorage via saveSettings. */
export class SettingsPanel {
  private panel: HTMLElement;
  private cog: HTMLButtonElement;
  private statusDot: HTMLElement;
  private valueEls: Record<string, HTMLElement> = {};
  private themeBtns: Record<Settings['theme'], HTMLButtonElement> = { auto: null!, light: null!, dark: null! };

  constructor(
    private settings: Settings,
    private cb: SettingsPanelCallbacks,
  ) {
    this.cog = document.getElementById('cog') as HTMLButtonElement;
    this.panel = document.getElementById('panel') as HTMLElement;
    this.panel.innerHTML = '';
    this.statusDot = document.createElement('span');
    this.statusDot.className = 'dot';

    this.cog.addEventListener('click', () => {
      const open = this.panel.hasAttribute('hidden');
      if (open) this.panel.removeAttribute('hidden');
      else this.panel.setAttribute('hidden', '');
      this.cog.classList.toggle('open', open);
    });

    this.panel.appendChild(this.sliderRow('gap', 'GAP', 1, 8, 0.5, settings.gapSec, (v) => `${v.toFixed(1)}s`));
    this.panel.appendChild(this.sliderRow('sens', 'SENS', 0, 100, 1, settings.sensitivity, (v) => `${Math.round(v)}`));
    this.panel.appendChild(this.sliderRow('size', 'SIZE', 15, 35, 1, settings.kernelPct, (v) => `${Math.round(v)}%`));

    const themeRow = document.createElement('div');
    themeRow.className = 'row theme-row';
    const label = document.createElement('span');
    label.className = 'lbl';
    label.textContent = 'THEME';
    themeRow.appendChild(label);
    const seg = document.createElement('div');
    seg.className = 'seg';
    (['auto', 'light', 'dark'] as const).forEach((t) => {
      const b = document.createElement('button');
      b.innerHTML = ICONS[t];
      b.dataset.theme = t;
      b.setAttribute('aria-label', t);
      b.addEventListener('click', () => {
        this.settings.theme = t;
        this.commit();
      });
      seg.appendChild(b);
      this.themeBtns[t] = b;
    });
    themeRow.appendChild(seg);
    this.panel.appendChild(themeRow);

    const statusRow = document.createElement('div');
    statusRow.className = 'row status-row';
    statusRow.appendChild(this.statusDot);
    this.panel.appendChild(statusRow);

    this.syncThemeButtons();
  }

  private sliderRow(key: string, labelText: string, min: number, max: number, step: number, value: number, fmt: (v: number) => string): HTMLElement {
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('span');
    label.className = 'lbl';
    label.textContent = labelText;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    const val = document.createElement('span');
    val.className = 'val';
    val.textContent = fmt(value);
    this.valueEls[key] = val;
    input.addEventListener('input', () => {
      const v = Number(input.value);
      val.textContent = fmt(v);
      if (key === 'gap') this.settings.gapSec = v;
      else if (key === 'sens') this.settings.sensitivity = v;
      else this.settings.kernelPct = v;
      this.commit();
    });
    row.append(label, input, val);
    return row;
  }

  private commit(): void {
    saveSettings(this.settings);
    applyTheme(this.settings.theme);
    this.syncThemeButtons();
    this.cb.onChange(this.settings);
  }

  private syncThemeButtons(): void {
    for (const t of ['auto', 'light', 'dark'] as const) {
      this.themeBtns[t].classList.toggle('on', this.settings.theme === t);
    }
  }

  setStatus(s: SourceStatus): void {
    this.statusDot.dataset.status = s;
  }
}
