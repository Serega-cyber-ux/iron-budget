// Страница «Оформление»: шаблоны, цвета, фон, текст, форма и свои темы.
import { el } from './shell.js';
import { button, card, text } from './ui.js';
import { chips, field } from './forms.js';
import { FONTS, FONT_NAMES, PALETTES, PRESETS } from './themes.js';
import { BG_FX, SHADOWS, palette, themeCode, toHex, tokens, warnings } from './look.js';
import { ownThemes } from './settings.js';

const TABS = [['templates', 'Шаблоны'], ['colors', 'Цвета'], ['back', 'Фон'], ['type', 'Текст'], ['shape', 'Форма и плотность'], ['own', 'Мои темы']];
const COLORS = [['bg', 'Фон'], ['surface', 'Карточки'], ['surface2', 'Элементы'], ['border', 'Обводка'], ['text', 'Текст'], ['muted', 'Второстепенный текст'],
  ['accent', 'Акцент'], ['accent2', 'Второй акцент'], ['ok', 'Доход, успех'], ['warn', 'Предупреждение'], ['bad', 'Ошибка']];
const pressed = (on) => ({ 'aria-pressed': String(on) });

// Маленький экран в цветах темы
function themeCard(doc, id, title, look, on, pick) {
  const { vars, dark } = palette({ ...look, auto: false });
  const box = el(doc, 'button', { class: 'theme', type: 'button', id, ...pressed(on), click: pick },
    el(doc, 'span', { class: 'mode', 'aria-hidden': 'true' }, dark ? '🌙' : '☀️'),
    el(doc, 'span', { class: 'dots', 'aria-hidden': 'true' }, el(doc, 'i'), el(doc, 'i'), el(doc, 'i')),
    el(doc, 'b', {}, title));
  for (const [name, value] of Object.entries(vars)) if (name !== '--size' && name !== '--dur') box.style.setProperty(name, value);
  return box;
}

// Ползунок: пока его двигают, вид меняется сразу, а запоминается, когда отпустили
function range(doc, name, label, value, [min, max, step], unit, actions, scale = 1) {
  const fill = (box) => box.style.setProperty('--at', `${((box.value - min) / (max - min)) * 100}%`);
  const shown = el(doc, 'b', {}, `${value}${unit}`);
  const input = el(doc, 'input', {
    type: 'range', id: `range-${name}`, min, max, step, 'aria-label': label,
    input: (e) => {
      fill(e.target);
      shown.replaceChildren(`${e.target.value}${unit}`);
      actions.onLookTry({ [name]: Number(e.target.value) / scale });
    },
    change: (e) => actions.onLook({ [name]: Number(e.target.value) / scale }, e.target.id),
  });
  input.value = value;
  fill(input);
  return el(doc, 'label', { class: 'range' }, el(doc, 'span', {}, `${label}: `, shown), input);
}

function color(doc, name, label, value, own, actions) {
  const input = el(doc, 'input', {
    type: 'color', id: `color-${name}`, 'aria-label': label,
    input: (e) => actions.onLookTry({ [name]: e.target.value }),
    change: (e) => actions.onLook({ [name]: e.target.value }, e.target.id),
  });
  input.value = value;
  return el(doc, 'div', { class: 'color' }, el(doc, 'label', {}, input, el(doc, 'span', {}, label, el(doc, 'small', {}, own ? 'своё' : value))),
    own ? el(doc, 'button', { type: 'button', 'aria-label': `Вернуть как в шаблоне: ${label}`, click: () => actions.onLook({ [name]: undefined }, `color-${name}`) }, '↺') : null);
}

const pick = (doc, name, label, options, value, actions, number) => chips(doc, { [name]: String(value) }, name, label, options, (id) => {
  const chosen = id.slice(name.length + 1);
  actions.onLook({ [name]: number ? Number(chosen) : chosen }, id);
});

const toggle = (doc, id, label, on, change) => {
  const input = el(doc, 'input', { type: 'checkbox', id, change: (e) => change(e.target.checked, id) });
  if (on) input.setAttribute('checked', '');
  return el(doc, 'label', { class: 'switch' }, input, el(doc, 'span', {}, label));
};

const fonts = (doc, name, label, value, actions) => {
  const box = el(doc, 'select', { id: name, change: (e) => actions.onLook({ [name]: e.target.value }, name) }, FONT_NAMES.map(([id, title]) => {
    const option = el(doc, 'option', { value: id }, title);
    option.style.setProperty('font-family', FONTS[id]);
    if (id === value) option.setAttribute('selected', '');
    return option;
  }));
  return el(doc, 'label', { class: 'field' }, el(doc, 'span', {}, label), box);
};

// Сначала несколько непохожих тем; своя выбранная видна всегда
const FIRST = ['iron', 'cinematic', 'ocean', 'graphite', 'light', 'paper'];
const firstThemes = (chosen) => (FIRST.includes(chosen) || !PRESETS[chosen] ? FIRST : [chosen, ...FIRST.slice(0, -1)]);

const TAB = {
  templates(doc, { draft, lookMode, lookAll, styleFound }, actions) {
    const all = Object.keys(PRESETS).length;
    const list = !lookAll ? firstThemes(draft.preset).map((id) => [id, PRESETS[id]]) : Object.entries(PRESETS).filter(([, p]) => lookMode === 'all' || (lookMode === 'dark') === p.dark);
    const words = { description: draft.description };
    return [
      card(doc, null,
        !lookAll ? null : chips(doc, { mode: lookMode }, 'mode', `Шаблонов: ${list.length}`, [['all', 'Все'], ['dark', 'Тёмные'], ['light', 'Светлые']], actions.onLookMode),
        el(doc, 'div', { class: 'themes' }, list.map(([id, p]) => themeCard(doc, `theme-${id}`, p.name, { preset: id }, draft.preset === id, () => actions.onTheme({ preset: id, overrides: {} }, `theme-${id}`)))),
        el(doc, 'button', { type: 'button', class: 'button plain', id: 'all-themes', 'aria-expanded': String(lookAll), click: actions.onLookAll }, lookAll ? 'Показать меньше' : `Все темы: ${all}`),
        toggle(doc, 'auto', 'Светлая или тёмная — как на устройстве', draft.auto, (on, id) => actions.onTheme({ auto: on }, id))),
      card(doc, 'Описать стиль словами',
        el(doc, 'label', { class: 'field' }, el(doc, 'span', {}, 'Какой вид вы хотите'), area(doc, 'description', words, 'Например: светлый, спокойный, мятные акценты, округлый шрифт')),
        styleFound ? el(doc, 'p', { role: 'status' }, styleFound) : null,
        button(doc, 'Подобрать по описанию', () => actions.onDescribe(words.description), 'plain')),
    ];
  },

  colors(doc, { draft, dark }, actions) {
    const t = tokens(draft, dark);
    const own = draft.overrides;
    return [
      card(doc, 'Быстрые пары', el(doc, 'div', { class: 'pairs' }, PALETTES.map(([a, b], i) => {
        const box = el(doc, 'button', { type: 'button', id: `pair-${i}`, 'aria-label': `Пара цветов ${i + 1}`, ...pressed(toHex(t.accent) === a && toHex(t.accent2) === b), click: () => actions.onLook({ accent: a, accent2: b }, `pair-${i}`) }, el(doc, 'i'), el(doc, 'i'));
        box.children[0].style.setProperty('background', a);
        box.children[1].style.setProperty('background', b);
        return box;
      }))),
      card(doc, 'Все цвета', text(doc, 'Нажмите на квадрат, чтобы выбрать любой цвет. ↺ возвращает цвет шаблона.'),
        el(doc, 'div', { class: 'colors' }, COLORS.map(([name, label]) => color(doc, name, label, toHex(t[name]), name in own, actions)))),
      card(doc, 'Палитра из акцента', text(doc, 'Подберёт фон, карточки, обводку и текст в тон главному цвету.'),
        el(doc, 'div', { class: 'pair' },
          button(doc, 'Тёмная', () => actions.onDerive(true), 'plain'),
          button(doc, 'Светлая', () => actions.onDerive(false), 'plain'))),
    ];
  },

  back(doc, { draft, dark }, actions) {
    const t = tokens(draft, dark);
    const fx = draft.overrides.bgFx ?? 'preset';
    return card(doc, null,
      chips(doc, { bgFx: fx }, 'bgFx', 'Узор фона', BG_FX, (id) => actions.onLook(id === 'bgFx-preset'
        ? { bgFx: undefined, bgC1: undefined, bgC2: undefined, bgAngle: undefined, bgAmt: undefined } : { bgFx: id.slice(5) }, id)),
      ['preset', 'solid'].includes(fx) ? null : [
        el(doc, 'div', { class: 'colors' }, [['bgC1', 'Цвет 1'], ['bgC2', 'Цвет 2']].map(([name, label]) => color(doc, name, label, toHex(t[name]), name in draft.overrides, actions))),
        range(doc, 'bgAmt', 'Яркость узора', Math.round(t.bgAmt * 100), [5, 100, 5], '%', actions, 100),
        ['gradient', 'lines'].includes(fx) ? range(doc, 'bgAngle', 'Угол', t.bgAngle, [0, 360, 15], '°', actions) : null],
      text(doc, 'Цвет самого фона — во вкладке «Цвета», эффект стекла — в «Форме и плотности».'));
  },

  type(doc, { draft, dark }, actions) {
    const t = tokens(draft, dark);
    return card(doc, null,
      fonts(doc, 'font', 'Шрифт текста', t.font, actions),
      fonts(doc, 'headFont', 'Шрифт заголовков и сумм', t.headFont, actions),
      range(doc, 'scale', 'Размер текста', Math.round(t.scale * 100), [80, 130, 5], '%', actions, 100),
      range(doc, 'headWeight', 'Жирность заголовков', t.headWeight, [300, 900, 100], '', actions),
      pick(doc, 'headSpacing', 'Между буквами в заголовках', [['-.02em', 'Плотно'], ['0', 'Обычно'], ['.04em', 'Шире'], ['.1em', 'Широко']], t.headSpacing, actions),
      range(doc, 'stroke', 'Толщина значков', Number(t.stroke.toFixed(1)), [1, 3, 0.1], '', actions),
      toggle(doc, 'headCase', 'Заголовки заглавными', t.headCase === 'uppercase', (on, id) => actions.onLook({ headCase: on ? 'uppercase' : 'none' }, id)),
      text(doc, 'Каких-то шрифтов на телефоне может не быть, тогда подставится похожий.'));
  },

  shape(doc, { draft, dark }, actions) {
    const t = tokens(draft, dark);
    const motion = [0, 0.6, 1, 1.3].find((v) => Math.abs(t.motion - v) < 0.11) ?? '';
    return card(doc, null,
      pick(doc, 'density', 'Плотность', [['0.8', 'Компактно'], ['1', 'Обычно'], ['1.25', 'Просторно']], t.density, actions, true),
      range(doc, 'radius', 'Скругление углов', t.radius, [0, 32, 1], ' px', actions),
      range(doc, 'borderW', 'Толщина рамок', t.borderW, [0, 3, 0.5], ' px', actions),
      pick(doc, 'shadow', 'Тени', SHADOWS, t.shadowId || (t.shadow === 'none' ? 'none' : ''), actions),
      range(doc, 'surfAlpha', 'Непрозрачность карточек', Math.round(t.surfAlpha * 100), [30, 100, 5], '%', actions, 100),
      range(doc, 'blur', 'Размытие под карточками', t.blur, [0, 30, 2], ' px', actions),
      text(doc, 'Стекло заметно, когда карточки полупрозрачные, а у фона есть узор.'),
      pick(doc, 'motion', 'Анимации', [['0', 'Выключены'], ['0.6', 'Спокойные'], ['1', 'Обычные'], ['1.3', 'Живые']], motion, actions, true),
      toggle(doc, 'glow', 'Свечение акцентов', t.glow > 0, (on, id) => actions.onLook({ glow: on ? 1 : 0 }, id)));
  },

  own(doc, { data, draft, themeForm }, actions) {
    const list = ownThemes(data);
    const same = (look) => themeCode(look) === themeCode(draft);
    return [
      list.length ? card(doc, null, el(doc, 'div', { class: 'themes' }, list.map((t) => el(doc, 'div', {},
        themeCard(doc, t.id, t.name, t.look, same(t.look), () => actions.onTheme({ preset: t.look.preset, overrides: t.look.overrides, auto: t.look.auto }, t.id)),
        button(doc, 'Удалить', () => actions.onRemoveTheme(t), 'plain'))))) : null,
      card(doc, 'Сохранить то, что сейчас',
        field(doc, themeForm, 'name', 'Название темы', { id: 'themeName', maxlength: '30' }),
        themeForm.error ? el(doc, 'p', { class: 'error', role: 'alert' }, themeForm.error) : null,
        button(doc, 'Сохранить как свою тему', actions.onSaveTheme, 'plain')),
      card(doc, 'Код темы',
        text(doc, 'Кодом можно поделиться или перенести оформление на другое устройство. Подходят и коды из WINTER ARC.'),
        button(doc, 'Скопировать код', actions.onCopyTheme, 'plain'),
        el(doc, 'label', { class: 'field' }, el(doc, 'span', {}, 'Вставить код'), area(doc, 'code', themeForm, '{"wa":"theme",…}')),
        themeForm.codeError ? el(doc, 'p', { class: 'error', role: 'alert' }, themeForm.codeError) : null,
        button(doc, 'Применить код', actions.onPasteTheme, 'plain')),
    ];
  },
};

function area(doc, name, draft, placeholder) {
  const box = el(doc, 'textarea', { id: name, rows: '3', placeholder, autocapitalize: 'off', input: (e) => { draft[name] = e.target.value; } });
  box.value = draft[name];
  return box;
}

const tag = (doc, title, kind = '') => el(doc, 'span', { class: `tag ${kind}`.trim() }, title);

export function lookPage(doc, state, actions) {
  const { draft, lookTab, lookUndo, dark, screen } = state;
  const problems = warnings(draft, dark);
  return [
    el(doc, 'div', { class: 'tabs', id: 'tabs' }, TABS.map(([id, title]) => el(doc, 'button', {
      type: 'button', id: `tab-${id}`, ...pressed(id === lookTab), click: () => actions.onLookTab(id),
    }, title))),
    el(doc, 'section', { class: 'card sample' },
      el(doc, 'div', { class: 'line' }, el(doc, 'h2', {}, 'Пример оформления'), tag(doc, 'готово', 'done')),
      el(doc, 'p', {}, el(doc, 'span', { class: 'plain-text' }, 'Обычный текст'), ' и второстепенный'),
      el(doc, 'div', { class: 'bar' }, sampleBar(doc)),
      el(doc, 'div', { class: 'tags' },
        tag(doc, 'Главная кнопка', 'main'), tag(doc, 'Обычная', 'usual'), tag(doc, 'внимание', 'near'), tag(doc, 'ошибка', 'over')),
      problems.length ? el(doc, 'p', { class: 'warning', id: 'look-warning' }, `⚠ ${problems.join('; ')}.`) : null),
    ...[TAB[lookTab](doc, state, actions)].flat(),
    card(doc, null, el(doc, 'div', { class: 'stack' },
      lookUndo.length ? button(doc, 'Отменить шаг', actions.onLookUndo, 'plain') : null,
      button(doc, '🎲 Случайная тема', actions.onRandomLook, 'plain'),
      Object.keys(draft.overrides).length ? button(doc, 'Сбросить к шаблону', () => actions.onTheme({ overrides: {} }), 'plain') : null),
    text(doc, 'Всё применяется сразу и сохраняется, когда вы выходите с этой страницы.')),
    card(doc, 'Как к вам обращаться', field(doc, draft, 'name', 'Имя для приветствия на главном экране', { maxlength: '60' })),
    el(doc, 'details', { class: 'card filters' }, el(doc, 'summary', {}, 'Сведения об экране'),
      text(doc, 'Если что-то стоит не на месте, пришлите снимок этого блока.'),
      el(doc, 'dl', { class: 'facts' }, screen().map(([name, value]) => el(doc, 'div', {}, el(doc, 'dt', {}, name), el(doc, 'dd', {}, value))))),
  ];
}

function sampleBar(doc) {
  const fill = el(doc, 'i');
  fill.style.width = '64%';
  return fill;
}
