// Оформление, сохранённое версиями 1.0–1.2, было устроено иначе.
// Переводим его в шаблон «Железо» с изменениями, чтобы вид остался прежним.
import { contrast, luminance, neighbour } from './look.js';
import { PRESETS } from './themes.js';

const CHOICES = {
  theme: ['dark', 'light', 'auto', 'own'], size: ['1', '1.15', '1.3'], corners: ['extra', 'round', 'soft', 'sharp'],
  fx: ['glow', 'aurora', 'gradient', 'grid', 'dots', 'lines', 'plain'], cards: ['solid', 'glass'], shadow: ['none', 'soft', 'deep', 'glow'],
  font: ['system', 'rounded', 'serif', 'mono'], head: ['system', 'rounded', 'serif', 'mono'], density: ['tight', 'usual', 'roomy'], motion: ['off', 'calm', 'usual', 'lively'],
};
const USUAL = {
  theme: 'dark', accent: '#d8313f', background: '#101820', size: '1', corners: 'round', accent2: '',
  fx: 'glow', cards: 'solid', shadow: 'soft', font: 'system', head: 'system', density: 'usual', motion: 'usual', name: '',
};
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

export function isOldLook(value) {
  const v = { ...USUAL, ...value };
  return isColor(v.accent) && isColor(v.background) && (v.accent2 === '' || isColor(v.accent2)) && typeof v.name === 'string'
    && Object.entries(CHOICES).every(([name, ids]) => ids.includes(v[name]));
}

const mix = (a, b, share) => `#${[1, 3, 5].map((i) => {
  const [x, y] = [a, b].map((c) => parseInt(c.slice(i, i + 2), 16));
  return Math.round(x + (y - x) * share).toString(16).padStart(2, '0');
}).join('')}`;

function colors({ theme, background: bg }) {
  if (theme === 'dark' || theme === 'auto') return {};
  if (theme === 'light') return { bg: '#f2f2f4', surface: '#ffffff', surface2: '#f7f7f7', border: '#e2e2e2', text: '#111111', muted: '#6b6b6b' };
  const text = contrast('#ffffff', bg) >= 4.5 || contrast('#ffffff', bg) >= contrast('#000000', bg) ? '#ffffff' : '#000000';
  const light = luminance(text) < 0.5;
  const near = mix(bg, text, 0.055);
  const surface = light ? mix(bg, '#ffffff', 0.65) : contrast(near, text) >= 7 ? near : mix(bg, '#000000', 0.15);
  return { bg, surface, surface2: mix(surface, text, light ? 0.035 : 0.045), border: mix(surface, text, light ? 0.12 : 0.1), text, muted: mix(text, surface, 0.38) };
}

export function fromOldLook(value) {
  const old = { ...USUAL, ...value };
  const wide = ['aurora', 'gradient'].includes(old.fx);
  const all = {
    ...colors(old),
    accent: old.accent,
    accent2: old.accent2 || (old.accent === USUAL.accent ? PRESETS.iron.t.accent2 : neighbour(old.accent)),
    scale: Number(old.size),
    radius: { extra: 26, round: 20, soft: 10, sharp: 0 }[old.corners],
    ...(old.cards === 'glass' ? { surfAlpha: 0.65, blur: 18 } : {}),
    ...(old.shadow === 'soft' ? {} : { shadow: { none: 'none', deep: 'deep', glow: 'color' }[old.shadow] }),
    font: old.font,
    headFont: old.head,
    density: { tight: 0.8, usual: 1, roomy: 1.25 }[old.density],
    motion: { off: 0, calm: 0.6, usual: 1, lively: 1.3 }[old.motion],
  };
  // Узор шаблона красный, поэтому с другими цветами строим его заново
  const same = old.fx === 'glow' && old.accent === USUAL.accent && !old.accent2 && !all.bg;
  if (!same) Object.assign(all, old.fx === 'plain' ? { bgFx: 'solid' } : { bgFx: old.fx, bgAmt: wide ? 0.3 : 0.2, ...(old.fx === 'gradient' ? { bgAngle: 160 } : {}) });
  const usual = { density: 1, scale: 1, ...PRESETS.iron.t };
  return { preset: 'iron', overrides: Object.fromEntries(Object.entries(all).filter(([k, v]) => usual[k] !== v)), auto: old.theme === 'auto', description: '', name: old.name };
}
