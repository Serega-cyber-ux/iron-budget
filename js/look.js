// Оформление: шаблон + ручные изменения поверх него → переменные CSS.
// Устройство то же, что в WINTER ARC, поэтому темы можно переносить кодом.
import { DEFAULT_PRESET, FONTS, PRESETS } from './themes.js';

// --- Цвета ---
export function rgb(c) {
  const hex = /^#([0-9a-f]{6})/i.exec(c);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16));
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(c);
  return m ? m.slice(1).map((v) => Math.min(255, Math.round(v))) : [0, 0, 0];
}
const hexOf = (parts) => `#${parts.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
export const toHex = (c) => hexOf(rgb(c));
const alpha = (c, share) => `rgba(${rgb(c).join(',')},${Number(share.toFixed(3))})`;
const alphaOf = (c) => Number(/^rgba\([^)]*,\s*([\d.]+)\s*\)$/i.exec(c)?.[1] ?? 1);
const mix = (a, b, share) => {
  const y = rgb(b);
  return hexOf(rgb(a).map((v, i) => v + (y[i] - v) * share));
};
export const luminance = (c) => {
  const [r, g, b] = rgb(c).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const best = (on) => (contrast('#ffffff', on) >= contrast('#111111', on) ? '#ffffff' : '#111111');
// Каким цвет полупрозрачной карточки видит глаз
const seen = (c, bg, share = 1) => mix(bg, c, alphaOf(c) * share);

// Сдвигает цвет к цвету текста, пока он не станет достаточно заметен на всех фонах
function readable(color, text, backs, min) {
  for (let share = 0; share < 1; share += 0.05) {
    const c = mix(color, text, share);
    if (backs.every((b) => contrast(c, b) >= min)) return c;
  }
  return text;
}
// Подкрашивает фон, но не сильнее, чем позволяет текст на нём
function tint(back, color, text, share) {
  for (let s = share; s > 0; s -= 0.02) {
    const c = mix(back, color, s);
    if (contrast(text, c) >= 4.5) return c;
  }
  return back;
}

function hsl(c) {
  const [r, g, b] = rgb(c).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const l = max - d / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60) % 360, d / (1 - Math.abs(2 * l - 1)), l];
}
function fromHsl(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  return hexOf([0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  }));
}
// Второй цвет: сосед главного по цветовому кругу
export const neighbour = (accent, dark = true) => {
  const [h, s] = hsl(accent);
  return fromHsl(h + 40, s && Math.max(0.45, s), dark ? 0.62 : 0.48);
};
// Фон, карточки, обводка и текст в тон одному цвету
export function derivePalette(accent, dark) {
  const [h, s] = hsl(accent);
  const c = (share, l) => fromHsl(h, s && share, l);
  return {
    ...(dark
      ? { bg: c(0.28, 0.05), surface: c(0.22, 0.09), surface2: c(0.2, 0.13), border: c(0.18, 0.21), text: c(0.25, 0.95), muted: c(0.12, 0.63) }
      : { bg: c(0.35, 0.97), surface: '#ffffff', surface2: c(0.35, 0.94), border: c(0.22, 0.86), text: c(0.3, 0.12), muted: c(0.1, 0.42) }),
    accent: toHex(accent),
    accent2: neighbour(accent, dark),
  };
}

// --- Ручные изменения ---
export const BG_FX = [['preset', 'Как в шаблоне'], ['solid', 'Однотонный'], ['gradient', 'Градиент'], ['glow', 'Свечение'], ['aurora', 'Сияние'], ['grid', 'Сетка'], ['dots', 'Точки'], ['lines', 'Линии']];
export const SHADOWS = [['none', 'Без теней'], ['soft', 'Мягкие'], ['medium', 'Средние'], ['deep', 'Глубокие'], ['color', 'Цветные']];
const SHADOW = {
  none: () => 'none',
  soft: () => '0 1px 2px rgba(0,0,0,.06),0 8px 24px -12px rgba(0,0,0,.2)',
  medium: () => '0 12px 32px -16px rgba(0,0,0,.65)',
  deep: () => '0 24px 60px -20px rgba(0,0,0,.9)',
  color: (accent) => `0 14px 36px -14px ${alpha(accent, 0.55)}`,
};
export const STATUS = {
  dark: { ok: '#3dbe7a', warn: '#e8b04a', bad: '#e25563' },
  light: { ok: '#1f9d5a', warn: '#b7801a', bad: '#c8323f' },
};
const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const within = (min, max) => (v) => Number.isFinite(v) && v >= min && v <= max;
const among = (ids) => (v) => ids.includes(v);
const RULES = {
  ...Object.fromEntries(['bg', 'surface', 'surface2', 'border', 'text', 'muted', 'accent', 'accent2', 'ok', 'warn', 'bad', 'bgC1', 'bgC2'].map((k) => [k, isColor])),
  bgFx: among(BG_FX.map(([id]) => id)), bgAngle: within(0, 360), bgAmt: within(0, 1),
  density: within(0.7, 1.4), scale: within(0.8, 1.3), borderW: within(0, 3), surfAlpha: within(0.3, 1),
  radius: within(0, 40), blur: within(0, 40), headWeight: within(100, 900), motion: within(0, 2), glow: within(0, 1), stroke: within(0.5, 4),
  shadow: among(Object.keys(SHADOW)), font: among(Object.keys(FONTS)), headFont: among(Object.keys(FONTS)),
  headSpacing: (v) => typeof v === 'string' && /^-?(\d*\.)?\d+(em|px)?$/.test(v), headCase: among(['none', 'uppercase']),
};
// Тема может прийти из чужого кода или копии: берём только известное и допустимое
export const cleanOverrides = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => Object.hasOwn(RULES, k) && RULES[k](v)));

const known = (preset) => Object.hasOwn(PRESETS, preset);
export const cleanLook = ({ preset, overrides, description, name, auto } = {}) => ({
  preset: known(preset) ? preset : DEFAULT_PRESET,
  overrides: cleanOverrides(overrides),
  auto: auto === true, // светлая или тёмная — как на устройстве
  description: typeof description === 'string' ? description.slice(0, 2000) : '',
  name: typeof name === 'string' ? name : '', // как обращаться на главном экране
});

function buildBg(fx, c1, c2, angle, amount) {
  const [a, b, soft] = [alpha(c1, amount), alpha(c2, amount), alpha(c1, amount / 2)];
  return {
    solid: 'none',
    gradient: `linear-gradient(${angle}deg,${a},${b})`,
    glow: `radial-gradient(900px 560px at 85% -10%,${a},transparent 60%),radial-gradient(800px 500px at -10% 110%,${b},transparent 55%)`,
    aurora: `radial-gradient(700px 420px at 20% -5%,${a},transparent 60%),radial-gradient(700px 420px at 78% 0%,${b},transparent 60%),radial-gradient(600px 400px at 50% 110%,${soft},transparent 60%)`,
    grid: `linear-gradient(${soft} 1px,transparent 1px) 0 0/28px 28px,linear-gradient(90deg,${soft} 1px,transparent 1px) 0 0/28px 28px`,
    dots: `radial-gradient(${a} 1.3px,transparent 1.8px) 0 0/18px 18px`,
    lines: `repeating-linear-gradient(${angle}deg,${soft} 0 1px,transparent 1px 14px)`,
  }[fx];
}

// Все значения темы: шаблон + изменения. Светлая она или тёмная, решает яркость фона
export function tokens(look, systemDark = true) {
  const { preset, overrides: o, auto } = cleanLook(look);
  const p = PRESETS[preset];
  const t = { density: 1, scale: 1, borderW: 1, surfAlpha: 1, bgFx: 'preset', bgAngle: 135, bgAmt: 0.35, ...p.t, ...o };
  t.shadowId = o.shadow ?? '';
  t.dark = o.bg ? luminance(o.bg) < 0.4 : p.dark;
  if (auto && t.dark !== systemDark) {
    Object.assign(t, derivePalette(t.accent, systemDark), { dark: systemDark, shadowId: o.shadow ?? (systemDark ? 'medium' : 'soft') });
    if (t.bgFx === 'preset') Object.assign(t, { bgFx: 'glow', bgAmt: 0.16 });
  }
  t.bgC1 = o.bgC1 ?? t.accent;
  t.bgC2 = o.bgC2 ?? t.accent2;
  if (t.bgFx !== 'preset') t.bg2 = buildBg(t.bgFx, t.bgC1, t.bgC2, t.bgAngle, t.bgAmt);
  if (t.shadowId) t.shadow = SHADOW[t.shadowId](t.accent);
  for (const [name, value] of Object.entries(STATUS[t.dark ? 'dark' : 'light'])) t[name] ??= value;

  t.card = seen(t.surface, t.bg, t.surfAlpha);
  const raised = seen(t.surface2, t.card, t.surfAlpha);
  // Цвет, который человек выбрал сам, не трогаем; остальные подстраиваем, чтобы читались
  const fit = (name, text, backs, min) => { if (!o[name]) t[name] = readable(t[name], text, backs, min); };
  fit('text', best(t.card), [t.bg, t.card, raised], 4.5);
  const spots = t.bg2 === 'none' ? [] : (t.bg2.match(/#[0-9a-f]{6}|rgba\([^)]*\)/gi) ?? []).map((c) => seen(c, t.bg, 0.6)).filter((c) => contrast(t.text, c) >= 4.5);
  t.backs = [t.bg, t.card, raised, ...spots];
  for (const name of ['muted', 'ok', 'warn', 'bad']) fit(name, t.text, t.backs, 4.5);
  return t;
}

// Что в теме плохо видно
export function warnings(look, systemDark) {
  const t = tokens(look, systemDark);
  const list = [];
  if (contrast(t.text, t.card) < 4.5) list.push('текст плохо читается на карточках');
  if (contrast(t.text, t.bg) < 4.5) list.push('текст плохо читается на фоне');
  if (contrast(t.muted, t.card) < 3) list.push('второстепенный текст бледный');
  if (contrast(t.accent, t.bg) < 2) list.push('акцент почти не виден на фоне');
  return list;
}

export function palette(look, systemDark = true) {
  const t = tokens(look, systemDark);
  const { dark, card, text, backs } = t;
  const px = (v) => `${Math.round(v * 10) / 10}px`;
  const surface = (c) => (t.surfAlpha < 1 || alphaOf(c) < 1 ? alpha(c, alphaOf(c) * t.surfAlpha) : c);
  const soft = tint(card, t.accent, text, dark ? 0.2 : 0.12);
  const on = contrast('#ffffff', t.accent) >= 3 ? '#ffffff' : '#111111';
  // Белый на бледной кнопке плохо читается: сама кнопка чуть темнее, остальной акцент прежний
  let main = t.accent;
  for (let i = 1; on === '#ffffff' && contrast(on, main) < 4.5 && i <= 20; i++) main = mix(t.accent, '#000000', i * 0.02);
  return {
    dark,
    vars: {
      '--button': main,
      '--button-deep': mix(main, on === '#ffffff' ? '#000000' : '#ffffff', 0.16),
      '--bg': t.bg,
      '--bg-image': t.bg2,
      '--card': card,
      '--card-fill': surface(t.surface),
      '--edge': alpha('#ffffff', t.shadow === 'none' ? 0 : dark ? 0.05 : 0.7),
      '--raised': surface(t.surface2),
      '--soft': soft,
      '--line': t.border,
      '--text': text,
      '--muted': t.muted,
      '--accent': t.accent,
      '--accent-deep': mix(t.accent, on === '#ffffff' ? '#000000' : '#ffffff', 0.16),
      '--on-accent': on,
      '--accent-text': readable(t.accent, text, backs, 3),
      '--accent-soft-text': readable(t.accent, text, [soft], 4.5),
      '--mark': readable(t.accent, text, backs, 3),
      '--mark-2': readable(t.accent2, text, backs, 3),
      '--glow': alpha(t.accent, t.shadow === 'none' && !t.glow ? 0 : dark ? 0.4 : 0.28),
      '--shine': t.glow ? `0 0 18px ${alpha(t.accent, 0.55)}` : '0 0 0 transparent',
      '--income': t.ok,
      '--warn': t.warn,
      '--error': t.bad,
      '--shadow': t.shadow === 'none' ? '0 0 0 transparent' : t.shadow,
      '--blur': t.blur ? `blur(${t.blur}px) saturate(1.3)` : 'none',
      '--size': String(t.scale),
      '--radius': px(t.radius),
      '--radius-small': px(t.radius * 0.65),
      '--border': px(t.borderW),
      '--stroke': String(t.stroke),
      '--font': FONTS[t.font],
      '--font-head': FONTS[t.headFont],
      '--head-weight': String(t.headWeight),
      '--head-spacing': t.headSpacing,
      '--head-case': t.headCase,
      '--dens': String(t.density),
      '--dur': `${Math.round(320 * t.motion)}ms`,
      '--ease': t.motion > 1.1 ? 'cubic-bezier(.2, 1.5, .4, 1)' : 'cubic-bezier(.2, .8, .2, 1)',
    },
    motion: t.motion ? 'on' : 'off',
  };
}

export const systemDark = (win) => win.matchMedia('(prefers-color-scheme: dark)').matches;

export function applyLook(win, look) {
  const { dark, vars, motion } = palette(look, systemDark(win));
  const root = win.document.documentElement;
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.style.setProperty('color-scheme', dark ? 'dark' : 'light');
  root.setAttribute('data-motion', motion);
  win.document.querySelector('meta[name="theme-color"]').setAttribute('content', vars['--bg']);
}

// --- Код темы: перенести оформление между устройствами и между Iron Budget и WINTER ARC ---
const HOUSE = ['iron', 'classic']; // этих шаблонов в WINTER ARC нет

export function themeCode(look) {
  const { preset, overrides, auto } = cleanLook(look);
  const o = { ...overrides };
  let shared = preset;
  if (HOUSE.includes(preset)) {
    shared = 'cinematic';
    const { bg2, shadow, ...t } = PRESETS[preset].t;
    Object.assign(o, { ...t, bgFx: bg2 === 'none' ? 'solid' : 'glow', bgAmt: 0.2, shadow: shadow === 'none' ? 'none' : 'medium' }, overrides);
  }
  if (o.shadow) o.shadow = SHADOW[o.shadow](o.accent ?? PRESETS[shared].t.accent);
  return JSON.stringify({ wa: 'theme', preset: shared, overrides: o, ...(auto ? { auto } : {}) });
}

const shadowId = (css) => (/^0 14px 36px -14px/.test(css) ? 'color' : Object.keys(SHADOW).find((id) => SHADOW[id]('#000000') === css));

export function readThemeCode(text) {
  let code;
  try { code = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); } catch { return null; }
  if (!code || typeof code !== 'object' || !known(code.preset)) return null;
  const o = { ...code.overrides };
  if (typeof o.shadow === 'string') o.shadow = shadowId(o.shadow) ?? o.shadow;
  return { preset: code.preset, overrides: cleanOverrides(o), auto: code.auto === true };
}

// --- Стиль по описанию словами ---
const NAMED = [
  [/золот|gold|янтар/, '#d4af37'], [/бордов|винн|марсал/, '#8e1b2e'], [/красн|алый|red|багров/, '#e0414f'], [/оранж|orange|мандарин/, '#f28c38'],
  [/желт|yellow|лимон/, '#f2c94c'], [/изумруд|emerald/, '#1faf7a'], [/зелен|green|мят|салат/, '#3ddc84'], [/бирюз|teal|аквамарин/, '#22c3b6'],
  [/голуб|cyan|небесн/, '#4fc3f7'], [/син|blue|сапфир|индиго/, '#4f7cff'], [/фиолет|purple|violet|аметист/, '#9b5cff'], [/лилов|лаванд|сирен/, '#b79cf5'],
  [/пурпур|маджент|magenta|фукси/, '#ff2bd6'], [/розов|pink|пудр/, '#f48fb1'], [/серебр|silver|стал|графит/, '#c0c6d0'], [/белый|white|снеж/, '#f5f5f5'], [/черн|black|монохром/, '#ededed']
];
const BASES = [
  ['luxury', /роскош|люкс|luxury|премиум|премиал|элегант|дорог/], ['cyber', /кибер|cyber|неон|neon|хакер|футурист|sci-?fi/],
  ['glass', /стекл|glass|прозрач|размыт|blur/], ['light', /светл|light|бел(ый|ая|ом) фон|днев/],
  ['dashboard', /дашборд|dashboard|панел|делов|корпоратив|аналитик/], ['cinematic', /кино|cinema|драматич|атмосфер/],
  ['minimal', /минимал|minimal|прост|чист|лаконич|строг/],
];
// В каждой группе срабатывает первое подходящее
const TRAITS = [
  [[/скругл|мягк|плавн|округл|rounded/, { radius: 24 }, 'крупные скругления'], [/остр|квадрат|углов|sharp/, { radius: 4 }, 'почти прямые углы']],
  [[/засечк|serif|классич|книжн|журнал/, { headFont: 'serif' }, 'заголовки с засечками'], [/моно|mono|код|терминал|технич/, { font: 'mono', headFont: 'mono' }, 'моноширинный шрифт'],
    [/округл.*шрифт|дружелюб|мягкий шрифт/, { font: 'rounded', headFont: 'rounded' }, 'округлый шрифт']],
  [[/без анимац|спокойн|статичн|не отвлека/, { motion: 0 }, 'анимации выключены'], [/динамич|живой|энергич|много анимац/, { motion: 1.4 }, 'выразительные анимации']],
  [[/свечен|glow|светящ/, { glow: 1 }, 'свечение акцентов']],
  [[/без тен|плоск|flat/, { shadow: 'none' }, 'без теней'], [/глубок.*тен|объем|тени/, { shadow: 'deep' }, 'глубокие тени']],
  [[/заглавн|капс|uppercase/, { headCase: 'uppercase' }, 'заголовки заглавными']],
  [[/тонк.*иконк|тонкие линии/, { stroke: 1.2 }, 'тонкие значки'], [/жирн.*иконк|толст/, { stroke: 2.4 }, 'плотные значки']],
];

// Возвращает { preset, overrides, found }: preset пустой, если основа не названа
export function analyzeStyle(description) {
  const s = description.toLowerCase().replaceAll('ё', 'е');
  const found = [];
  const overrides = {};
  let preset = BASES.find(([, re]) => re.test(s))?.[0] ?? '';
  if (preset === 'minimal' && /бел/.test(s)) preset = 'light';
  if (preset) found.push(`основа «${PRESETS[preset].name}»`);
  const colors = NAMED.filter(([re]) => re.test(s.replace(/(белый|черный|темный|светлый) фон/g, '')));
  for (const [i, name] of ['accent', 'accent2'].entries()) if (colors[i]) [, overrides[name]] = colors[i];
  if (colors.length) found.push(colors.length > 1 ? 'два цвета' : 'главный цвет');
  for (const group of TRAITS) {
    const hit = group.find(([re]) => re.test(s));
    if (!hit) continue;
    Object.assign(overrides, hit[1]);
    found.push(hit[2]);
  }
  return { preset, overrides, found };
}
