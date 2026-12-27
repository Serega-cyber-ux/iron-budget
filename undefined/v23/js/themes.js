// Шаблоны оформления — те же, что в WINTER ARC, с теми же номерами: код темы подходит обоим приложениям.
// Шаблон — набор значений: цвета, узор фона (bg2), углы, тень, шрифты.
export const DEFAULT_PRESET = 'iron';

// Кириллица есть не во всех шрифтах телефона, поэтому у каждого есть запасные
export const FONTS = {
  sans: '"Inter","Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif',
  system: 'system-ui,-apple-system,"SF Pro Text","Segoe UI",Roboto,sans-serif',
  rounded: 'ui-rounded,"Nunito","Segoe UI Rounded","SF Pro Rounded",system-ui,sans-serif',
  condensed: '"Roboto Condensed","Avenir Next Condensed","Arial Narrow",sans-serif-condensed,sans-serif',
  serif: '"Playfair Display","Georgia","Times New Roman",serif',
  elegant: '"Didot","Bodoni 72","Bodoni MT","Playfair Display",Georgia,serif',
  slab: '"Roboto Slab","Rockwell","Courier New",Georgia,serif',
  mono: '"JetBrains Mono","Cascadia Code","Consolas","Menlo",ui-monospace,monospace',
  hand: '"Segoe Print","Bradley Hand","Marker Felt","Comic Sans MS",cursive',
};
export const FONT_NAMES = [['sans', 'Гротеск'], ['system', 'Системный'], ['rounded', 'Округлый'], ['condensed', 'Узкий'], ['serif', 'С засечками'],
  ['elegant', 'Изящный'], ['slab', 'Брусковый'], ['mono', 'Моноширинный'], ['hand', 'Рукописный']];

export const PRESETS = {
  // Обычный вид Iron Budget с версии 1.1
  iron: { name: 'Железо', dark: true, t: { bg: '#07080b', bg2: 'radial-gradient(120% 420px at 90% -80px,#311015,transparent),radial-gradient(110% 380px at -10% 105%,#271c14,transparent)', surface: '#111319', surface2: '#1b1d23', border: '#242833', text: '#f4f4f6', muted: '#959aa9', accent: '#d8313f', accent2: '#ee954c', radius: 20, shadow: '0 14px 34px -18px rgba(0,0,0,.85)', blur: 0, font: 'system', headFont: 'system', headWeight: 800, headSpacing: '-.02em', headCase: 'none', motion: 1, glow: 0, stroke: 1.9 } },
  cinematic: { name: 'Кинематографичный тёмный', dark: true, t: { bg: '#07080b', bg2: 'radial-gradient(1200px 600px at 80% -10%,#1d1220 0%,transparent 60%),radial-gradient(900px 500px at -10% 110%,#0e1a24 0%,transparent 55%)', surface: '#111319', surface2: '#181b23', border: '#242833', text: '#f2f2f4', muted: '#8b90a0', accent: '#e0414f', accent2: '#f29e4c', radius: 18, shadow: '0 18px 40px -18px rgba(0,0,0,.8)', blur: 0, font: 'sans', headFont: 'sans', headWeight: 800, headSpacing: '.02em', headCase: 'none', motion: 1, glow: 0, stroke: 1.8 } },
  luxury: { name: 'Тёмная роскошь', dark: true, t: { bg: '#0b0a08', bg2: 'radial-gradient(900px 500px at 50% -20%,#2a2213 0%,transparent 60%)', surface: '#14120e', surface2: '#1c1913', border: '#3a3122', text: '#f5efe3', muted: '#a39a86', accent: '#d4af37', accent2: '#b8860b', radius: 14, shadow: '0 20px 50px -20px rgba(0,0,0,.9),inset 0 1px 0 rgba(212,175,55,.08)', blur: 0, font: 'sans', headFont: 'serif', headWeight: 600, headSpacing: '.04em', headCase: 'none', motion: 1, glow: 0, stroke: 1.4 } },
  minimal: { name: 'Минимализм', dark: true, t: { bg: '#0e0e0e', bg2: 'none', surface: '#151515', surface2: '#1b1b1b', border: '#262626', text: '#ededed', muted: '#8a8a8a', accent: '#ededed', accent2: '#8a8a8a', radius: 10, shadow: 'none', blur: 0, font: 'sans', headFont: 'sans', headWeight: 600, headSpacing: '0', headCase: 'none', motion: .6, glow: 0, stroke: 1.5 } },
  cyber: { name: 'Киберпанк', dark: true, t: { bg: '#05030c', bg2: 'linear-gradient(transparent 0 calc(100% - 1px),rgba(0,240,255,.06) 0) 0 0/100% 28px,radial-gradient(800px 400px at 90% 0%,#2a0a3d 0%,transparent 60%)', surface: '#0d0a1a', surface2: '#140f26', border: '#2c2150', text: '#e9f7ff', muted: '#8c86b5', accent: '#00f0ff', accent2: '#ff2bd6', radius: 4, shadow: '0 0 0 1px rgba(0,240,255,.08),0 0 24px -8px rgba(255,43,214,.35)', blur: 0, font: 'mono', headFont: 'mono', headWeight: 700, headSpacing: '.12em', headCase: 'uppercase', motion: 1.3, glow: 1, stroke: 2 } },
  glass: { name: 'Стекло', dark: true, t: { bg: '#0a1022', bg2: 'radial-gradient(700px 500px at 10% 10%,#3b2a8a 0%,transparent 60%),radial-gradient(700px 500px at 90% 30%,#0f6b8f 0%,transparent 60%),radial-gradient(600px 400px at 50% 110%,#7a2a6b 0%,transparent 60%)', surface: 'rgba(255,255,255,.07)', surface2: 'rgba(255,255,255,.11)', border: 'rgba(255,255,255,.16)', text: '#f4f6ff', muted: '#b4bad6', accent: '#8ec5ff', accent2: '#c79bff', radius: 22, shadow: '0 8px 32px rgba(0,0,0,.25)', blur: 18, font: 'rounded', headFont: 'rounded', headWeight: 700, headSpacing: '0', headCase: 'none', motion: 1, glow: 0, stroke: 1.8 } },
  light: { name: 'Светлый минимализм', dark: false, t: { bg: '#f6f6f4', bg2: 'none', surface: '#ffffff', surface2: '#f0f0ec', border: '#e3e3de', text: '#1a1a1a', muted: '#6e6e68', accent: '#1a1a1a', accent2: '#8a8a80', radius: 14, shadow: '0 1px 2px rgba(0,0,0,.05),0 8px 24px -12px rgba(0,0,0,.12)', blur: 0, font: 'sans', headFont: 'sans', headWeight: 700, headSpacing: '-.01em', headCase: 'none', motion: .8, glow: 0, stroke: 1.6 } },
  dashboard: { name: 'Современная панель', dark: true, t: { bg: '#0f1420', bg2: 'none', surface: '#161d2c', surface2: '#1d2638', border: '#273249', text: '#e8edf7', muted: '#8a96ae', accent: '#4f8cff', accent2: '#22c3a6', radius: 12, shadow: '0 6px 20px -10px rgba(0,0,0,.6)', blur: 0, font: 'sans', headFont: 'sans', headWeight: 700, headSpacing: '0', headCase: 'none', motion: .9, glow: 0, stroke: 1.8 } }
};

// Короткая запись шаблона: цвета [фон, карточка, элемент, обводка, текст, второстепенный, акцент, второй акцент].
const BASE = { bg2: 'none', radius: 14, shadow: '0 10px 30px -16px rgba(0,0,0,.7)', blur: 0, font: 'sans', headFont: 'sans', headWeight: 700, headSpacing: '0', headCase: 'none', motion: 1, glow: 0, stroke: 1.8 };
const LIGHT_SHADOW = '0 1px 2px rgba(0,0,0,.05),0 8px 24px -12px rgba(0,0,0,.14)';
const mk = (name, dark, [bg, surface, surface2, border, text, muted, accent, accent2], extra = {}) =>
  ({ name, dark, t: { ...BASE, ...(dark ? {} : { shadow: LIGHT_SHADOW }), bg, surface, surface2, border, text, muted, accent, accent2, ...extra } });
const glowBg = (a, b, x = 85) => `radial-gradient(900px 560px at ${x}% -10%,${a} 0%,transparent 60%),radial-gradient(800px 500px at -10% 110%,${b} 0%,transparent 55%)`;
Object.assign(PRESETS, {
  midnight: mk('Полночный синий', true, ['#0a0f1f', '#111830', '#18213f', '#26315a', '#e8ecff', '#8d97c2', '#6c8cff', '#b07cff'], { bg2: glowBg('#1c2a66', '#2a1a55'), radius: 16 }),
  aurora: mk('Северное сияние', true, ['#060b14', '#0e1622', '#142030', '#1f2f45', '#e6f6f4', '#86a3a8', '#38e1b0', '#7b8cff'], { bg2: 'radial-gradient(700px 420px at 20% -5%,rgba(56,225,176,.28) 0%,transparent 60%),radial-gradient(700px 420px at 75% 0%,rgba(123,140,255,.26) 0%,transparent 60%),radial-gradient(600px 400px at 50% 110%,rgba(56,225,176,.12) 0%,transparent 60%)', radius: 20, font: 'rounded', headFont: 'rounded' }),
  ocean: mk('Океан', true, ['#04141c', '#0a202b', '#0f2b38', '#1a3d4d', '#e3f4f8', '#7fa6b3', '#2bb3d9', '#4fd1c5'], { bg2: glowBg('#0b3b52', '#08343a', 20), radius: 18 }),
  forest: mk('Лес', true, ['#0b120e', '#121c16', '#18251d', '#24362a', '#e8f0e9', '#8fa596', '#6fcf7f', '#d9b45a'], { font: 'rounded', headFont: 'serif', headWeight: 600, radius: 16 }),
  sunset: mk('Закат', true, ['#140a10', '#1e1018', '#281621', '#3a2030', '#ffede6', '#b8939e', '#ff7a59', '#ff4f8b'], { bg2: glowBg('#5a1f2a', '#3d1240', 50), radius: 20 }),
  violet: mk('Ночная фиалка', true, ['#13111c', '#1c1928', '#242034', '#332d49', '#f1eeff', '#9c95b8', '#b78cff', '#ff79c6'], { radius: 12 }),
  terminal: mk('Терминал', true, ['#030803', '#081108', '#0c180c', '#173017', '#c8f7c5', '#5f9a5c', '#39ff6a', '#b6ff3b'], { radius: 2, font: 'mono', headFont: 'mono', headCase: 'uppercase', headSpacing: '.1em', glow: 1, shadow: 'none', stroke: 1.6 }),
  coffee: mk('Кофейня', true, ['#15100c', '#1e1712', '#271e17', '#3a2d22', '#f3e7da', '#a89382', '#d9965b', '#c26d4a'], { headFont: 'serif', headWeight: 600, radius: 12 }),
  graphite: mk('Графит', true, ['#121315', '#1a1c1f', '#212428', '#2e3237', '#e6e8eb', '#8c9198', '#a3b1c6', '#6c7a8f'], { radius: 8, shadow: 'none', font: 'system', headFont: 'system' }),
  contrast: mk('Высокий контраст', true, ['#000000', '#0a0a0a', '#151515', '#ffffff', '#ffffff', '#d6d6d6', '#ffd400', '#00e5ff'], { radius: 8, headWeight: 900, stroke: 2.2, shadow: 'none' }),
  rosegold: mk('Розовое золото', true, ['#141012', '#1d1719', '#251d20', '#3a2c30', '#f8ecec', '#b39c9f', '#e8a49c', '#d4af8f'], { headFont: 'elegant', headWeight: 600, headSpacing: '.03em', radius: 16 }),
  retro: mk('Ретро-волна', true, ['#120624', '#1c0b33', '#250f44', '#3d1a66', '#fce8ff', '#a98bc4', '#ff3ea5', '#00d1ff'], { bg2: 'linear-gradient(rgba(255,62,165,.10) 1px,transparent 1px) 0 0/100% 32px,radial-gradient(800px 400px at 50% -10%,#4a1470 0%,transparent 60%)', radius: 6, headCase: 'uppercase', headSpacing: '.08em', glow: 1, font: 'condensed', headFont: 'condensed' }),
  paper: mk('Бумага', false, ['#f4efe6', '#fbf8f2', '#efe8db', '#ddd3c2', '#2b2620', '#7a7062', '#b5562b', '#2f6b5e'], { headFont: 'serif', headWeight: 600, radius: 10 }),
  sakura: mk('Сакура', false, ['#fff5f7', '#ffffff', '#ffe8ee', '#f5cfd9', '#3a2430', '#8e6b78', '#e35d8a', '#9b7bea'], { font: 'rounded', headFont: 'rounded', radius: 20 }),
  mint: mk('Мятный', false, ['#f1faf6', '#ffffff', '#e4f5ee', '#cbe8dc', '#16302a', '#5f7f75', '#14a37f', '#3b82f6'], { font: 'rounded', headFont: 'rounded', radius: 18 }),
  sky: mk('Небо', false, ['#f2f7ff', '#ffffff', '#e6effc', '#d3e0f5', '#14223a', '#62708a', '#2f6bff', '#00b3c7'], { radius: 14 }),
  sand: mk('Песок', false, ['#f7f1e8', '#fffcf7', '#f0e7d9', '#e2d5c1', '#2e2618', '#7d705b', '#c98a2b', '#7a9a4a'], { headFont: 'slab', radius: 12 }),
  pastel: mk('Пастель', false, ['#f7f4ff', '#ffffff', '#efeaff', '#ded6f7', '#2b2540', '#776f94', '#8b6cff', '#ff8fb1'], { font: 'rounded', headFont: 'rounded', radius: 24 }),
  nordic: mk('Северный светлый', false, ['#eceff4', '#f8f9fb', '#e5e9f0', '#d8dee9', '#2e3440', '#6b7385', '#5e81ac', '#88c0d0'], { radius: 10, font: 'system', headFont: 'system' }),
  lightcontrast: mk('Контрастный светлый', false, ['#ffffff', '#ffffff', '#f2f2f2', '#000000', '#000000', '#3a3a3a', '#0047ff', '#d00060'], { radius: 8, headWeight: 900, stroke: 2.2, shadow: 'none' })
});

// Готовые пары акцентов для быстрой смены.
export const PALETTES = [
  ['#e0414f', '#f29e4c'], ['#4f8cff', '#22c3a6'], ['#9b5cff', '#ff2bd6'], ['#1faf7a', '#f2c94c'], ['#ff7a59', '#ff4f8b'], ['#00f0ff', '#ff2bd6'],
  ['#d4af37', '#b8860b'], ['#2bb3d9', '#4fd1c5'], ['#e35d8a', '#9b7bea'], ['#6fcf7f', '#d9b45a'], ['#5e81ac', '#88c0d0'], ['#ffd400', '#00e5ff'],
  ['#c98a2b', '#7a9a4a'], ['#38e1b0', '#7b8cff'], ['#f48fb1', '#b79cf5'], ['#ededed', '#8a8a8a']
];

// Вид Iron Budget версии 1.0
PRESETS.classic = mk('Прежнее', true, ['#080808', '#161616', '#202020', '#2d2d2d', '#ffffff', '#a6a6a6', '#b51f2b', '#b51f2b'], {
  font: 'system', headFont: 'system', headWeight: 800, headSpacing: '-.02em', radius: 20, stroke: 1.9, shadow: 'none',
});
