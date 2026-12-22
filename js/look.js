// Оформление: из нескольких настроек получаются все цвета так,
// чтобы текст оставался читаемым при любом выборе.
const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, share) => {
  const [x, y] = [parts(a), parts(b)];
  return hexOf(x.map((v, i) => v + (y[i] - v) * share));
};
const alpha = (hex, share) => `rgba(${parts(hex).join(', ')}, ${share})`;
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

// Подкрашивает фон, но не сильнее, чем позволяет текст на нём
function tint(back, color, text, share) {
  for (let s = share; s > 0; s -= 0.02) {
    const c = mix(back, color, s);
    if (contrast(text, c) >= 4.5) return c;
  }
  return back;
}

// Второй цвет: сосед главного по цветовому кругу
function neighbour(hex) {
  const [r, g, b] = parts(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (!d) return hex;
  const h = (max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 32;
  const value = Math.min(1, max * 1.1);
  const part = (n) => {
    const k = (n + h / 60) % 6;
    return (value - value * (d / max) * 0.88 * Math.max(0, Math.min(k, 4 - k, 1))) * 255;
  };
  return hexOf([part(5), part(3), part(1)]);
}

const RADIUS = { extra: ['26px', '18px'], round: ['20px', '13px'], soft: ['10px', '7px'], sharp: ['0px', '0px'] };
const FONT = {
  system: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI", system-ui, sans-serif',
  serif: 'ui-serif, "New York", Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
};
const DENSITY = { tight: ['8px', '12px'], usual: ['12px', '16px'], roomy: ['18px', '22px'] };
const SPEED = { off: 0, calm: 420, usual: 320, lively: 460 };

const PATTERN = {
  plain: () => 'none',
  glow: (a, b) => `radial-gradient(120% 420px at 90% -80px, ${a}, transparent), radial-gradient(110% 380px at -10% 105%, ${b}, transparent)`,
  aurora: (a, b) => `radial-gradient(70% 340px at 15% -20px, ${a}, transparent), radial-gradient(75% 380px at 90% 8%, ${b}, transparent), radial-gradient(90% 300px at 50% 108%, ${a}, transparent)`,
  gradient: (a, b) => `linear-gradient(160deg, ${a}, transparent 45%, ${b})`,
  grid: (a, b, line) => `linear-gradient(${line} 1px, transparent 1px) 0 0/28px 28px, linear-gradient(90deg, ${line} 1px, transparent 1px) 0 0/28px 28px, ${PATTERN.glow(a, b)}`,
  dots: (a, b, line) => `radial-gradient(${line} 1.2px, transparent 1.6px) 0 0/18px 18px, ${PATTERN.glow(a, b)}`,
  lines: (a, b, line) => `repeating-linear-gradient(0deg, ${line} 0 1px, transparent 1px 7px), ${PATTERN.glow(a, b)}`,
};

function base(look, theme) {
  if (theme === 'dark') return { bg: '#07080b', card: '#111319', text: '#f4f4f6', line: '#242833', muted: '#959aa9' };
  if (theme === 'light') return { bg: '#f2f2f4', card: '#ffffff', text: '#111111' };
  const bg = look.background;
  const text = best(bg);
  if (text === '#000000') return { bg, text, card: mix(bg, '#ffffff', 0.65) };
  const near = mix(bg, text, 0.055);
  return { bg, text, card: contrast(near, text) >= 7 ? near : mix(bg, '#000000', 0.15) };
}

export function palette(look, systemDark = true) {
  const theme = look.theme === 'auto' ? (systemDark ? 'dark' : 'light') : look.theme;
  const { bg, card, text, line, muted } = base(look, theme);
  const dark = light(text) > 0.5;
  const second = look.accent2 || neighbour(look.accent);
  // Пятна фона: заметнее всего они в центре, там текст и проверяем
  const strength = look.fx === 'aurora' || look.fx === 'gradient' ? 0.3 : 0.2;
  const spots = look.fx === 'plain' ? [bg, bg] : [tint(bg, look.accent, text, strength), tint(bg, second, text, strength * 0.7)];
  const soft = tint(card, look.accent, text, dark ? 0.2 : 0.12);
  const raised = mix(card, text, dark ? 0.045 : 0.035);
  const backs = [bg, card, raised, ...spots];
  const glass = look.cards === 'glass';
  const on = best(look.accent);
  const quiet = (color) => readable(color, text, backs, 4.5);
  const shadow = {
    none: 'none',
    soft: dark ? '0 14px 34px -18px rgba(0, 0, 0, .85)' : '0 1px 2px rgba(20, 20, 40, .05), 0 10px 26px -14px rgba(20, 20, 40, .2)',
    deep: dark ? '0 26px 60px -22px rgba(0, 0, 0, .95)' : '0 24px 50px -20px rgba(20, 20, 40, .38)',
    glow: `0 16px 40px -18px ${alpha(look.accent, 0.6)}`,
  };
  const speed = SPEED[look.motion];
  return {
    dark,
    vars: {
      '--bg': bg,
      '--bg-image': PATTERN[look.fx](...spots, alpha(look.accent, dark ? 0.09 : 0.1)),
      '--card': card,
      '--card-fill': glass ? alpha(card, dark ? 0.62 : 0.7) : card,
      '--edge': alpha('#ffffff', dark ? (glass ? 0.12 : 0.05) : 0.7),
      '--raised': raised,
      '--soft': soft,
      '--line': line ?? mix(card, text, dark ? 0.1 : 0.12),
      '--text': text,
      '--muted': quiet(muted ?? mix(text, card, 0.38)),
      '--accent': look.accent,
      '--accent-deep': mix(look.accent, on === '#ffffff' ? '#000000' : '#ffffff', 0.16),
      '--on-accent': on,
      '--accent-text': readable(look.accent, text, backs, 3),
      '--accent-soft-text': readable(look.accent, text, [soft], 4.5),
      '--mark': readable(look.accent, text, backs, 3),
      '--mark-2': readable(second, text, backs, 3),
      '--glow': alpha(look.accent, look.shadow === 'none' ? 0 : dark ? 0.4 : 0.28),
      '--income': quiet(dark ? '#4cc27f' : '#1b7f4b'),
      '--warn': quiet(dark ? '#e8b04a' : '#8f5f00'),
      '--error': quiet(dark ? '#ff8a8a' : '#c62828'),
      '--shadow': shadow[look.shadow],
      '--size': look.size,
      '--radius': RADIUS[look.corners][0],
      '--radius-small': RADIUS[look.corners][1],
      '--font': FONT[look.font],
      '--font-head': FONT[look.head],
      '--gap': DENSITY[look.density][0],
      '--pad': DENSITY[look.density][1],
      '--dur': `${speed}ms`,
      '--ease': look.motion === 'lively' ? 'cubic-bezier(.2, 1.5, .4, 1)' : 'cubic-bezier(.2, .8, .2, 1)',
    },
  };
}

export function applyLook(win, look) {
  const { dark, vars } = palette(look, win.matchMedia('(prefers-color-scheme: dark)').matches);
  const root = win.document.documentElement;
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.style.setProperty('color-scheme', dark ? 'dark' : 'light');
  root.setAttribute('data-motion', look.motion);
  win.document.querySelector('meta[name="theme-color"]').setAttribute('content', vars['--bg']);
}
