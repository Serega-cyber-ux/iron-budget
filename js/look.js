// Оформление: из нескольких настроек получаются все цвета так,
// чтобы текст оставался читаемым при любом выборе.
import { ACCENT } from './settings.js';

const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, share) => {
  const [x, y] = [parts(a), parts(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * share).toString(16).padStart(2, '0')).join('')}`;
};
const light = (hex) => {
  const [r, g, b] = parts(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a, b) {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const best = (on) => (contrast('#ffffff', on) >= 4.5 || contrast('#ffffff', on) >= contrast('#000000', on) ? '#ffffff' : '#000000');

// Сдвигает цвет к цвету текста, пока он не станет достаточно заметен на всех фонах
function readable(color, text, backs, min) {
  for (let share = 0; share < 1; share += 0.05) {
    const c = mix(color, text, share);
    if (backs.every((b) => contrast(c, b) >= min)) return c;
  }
  return text;
}

const RADIUS = { round: ['18px', '12px'], soft: ['10px', '7px'], sharp: ['0px', '0px'] };

export function palette(look, systemDark = true) {
  const theme = look.theme === 'auto' ? (systemDark ? 'dark' : 'light') : look.theme;
  const own = theme === 'own';
  const bg = own ? look.background : theme === 'light' ? '#f2f2f4' : '#080808';
  const text = own ? best(bg) : theme === 'light' ? '#111111' : '#ffffff';
  const dark = text === '#ffffff';
  const near = mix(bg, text, 0.05);
  const card = !own ? (dark ? '#141414' : '#ffffff')
    : contrast(near, text) >= 7 ? near : mix(bg, dark ? '#000000' : '#ffffff', 0.15);
  const usual = theme === 'dark' && look.accent.toLowerCase() === ACCENT;
  const backs = [bg, card];
  return {
    dark,
    vars: {
      '--bg': bg,
      '--card': card,
      '--line': mix(card, text, dark ? 0.07 : 0.12),
      '--text': text,
      '--muted': theme === 'dark' ? '#9a9a9a' : readable(mix(text, card, 0.4), text, backs, 4.5),
      '--accent': look.accent,
      '--on-accent': best(look.accent),
      '--accent-text': usual ? ACCENT : readable(look.accent, text, backs, 3),
      '--mark': usual ? '#cf3340' : readable(look.accent, text, backs, 3),
      '--income': readable(dark ? '#4cc27f' : '#1b7f4b', text, backs, 4.5),
      '--error': readable(dark ? '#ff8a8a' : '#c62828', text, backs, 4.5),
      '--size': look.size,
      '--radius': RADIUS[look.corners][0],
      '--radius-small': RADIUS[look.corners][1],
    },
  };
}

export function applyLook(win, look) {
  const { dark, vars } = palette(look, win.matchMedia('(prefers-color-scheme: dark)').matches);
  const root = win.document.documentElement;
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.style.setProperty('color-scheme', dark ? 'dark' : 'light');
  win.document.querySelector('meta[name="theme-color"]').setAttribute('content', vars['--bg']);
}
