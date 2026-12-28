// Карточки-подсказки: экран «Домой», загрузка из банка, первая трата
import { el, icon } from './shell.js';
import { button, card, linkButton, text } from './ui.js';

const SHARE = 'M12 3v12M8 7l4-4 4 4M8 11H5v10h14V11h-3';
const PLUS = 'M4 4h16v16H4zM12 8v8M8 12h8';
const MENU = 'M12 5h.01M12 12h.01M12 19h.01';
const STEPS = {
  ios: [[SHARE, 'Нажмите «Поделиться» (Share) в Safari'], [PLUS, 'Выберите «На экран „Домой“» (Add to Home Screen)'], [null, 'Откройте Iron Budget новым значком']],
  android: [[MENU, 'Откройте меню браузера'], [PLUS, 'Выберите «Установить приложение»'], [null, 'Откройте Iron Budget новым значком']],
};

// first — ещё до настройки: потом пришлось бы переносить записи
export function homeCard(doc, { home }, actions, first = false) {
  if (!home) return null;
  return el(doc, 'section', { class: 'card', id: 'home-hint' }, el(doc, 'h2', {}, first ? 'Сначала добавьте на экран «Домой»' : 'Добавьте на экран «Домой»'),
    text(doc, 'Так приложение открывается сразу, работает без интернета, а записи надёжнее хранятся.'),
    el(doc, 'ol', { class: 'steps' }, STEPS[home].map(([d, words]) => el(doc, 'li', {}, d ? icon(doc, d) : null, el(doc, 'span', {}, words)))),
    first || home !== 'ios' ? null : text(doc, 'Записи отсюда сами не перейдут: сохраните копию в «Ещё» и загрузите её в приложении со значка.'),
    button(doc, first ? 'Продолжить здесь' : 'Понятно', actions.onHomeSeen, 'plain'));
}

export const bankCard = (doc, { bankOffer }, actions) => (bankOffer ? el(doc, 'section', { class: 'card', id: 'bank-offer' }, el(doc, 'h2', {}, 'Записывать вручную надоело?'),
  text(doc, 'Траты по карте monobank можно загружать. Наличные записывайте как раньше.'),
  el(doc, 'div', { class: 'pair' }, linkButton(doc, 'Посмотреть', '#bank'), button(doc, 'Не нужно', actions.onBankOffer, 'plain'))) : null);

const EXAMPLES = ['кофе 85', 'такси 140', 'продукты 320'];
export const firstCard = (doc, quick, actions, demo = false) => el(doc, 'section', { class: 'card', id: 'first' }, el(doc, 'h2', {}, 'Запишите первую трату'),
  text(doc, quick ? 'Напишите в строке выше, на что и сколько. Или нажмите пример и поправьте сумму.' : 'Хватит суммы и категории.'),
  quick ? el(doc, 'div', { class: 'examples' }, EXAMPLES.map((x) => button(doc, x, () => actions.onExample(x), 'plain'))) : null,
  linkButton(doc, quick ? 'Открыть форму' : 'Добавить операцию', '#add', quick ? 'plain' : ''),
  el(doc, 'div', { class: 'small-links' }, linkButton(doc, 'Загрузить из файла', '#more', 'quiet'), demo ? null : button(doc, 'Посмотреть пример', actions.onDemo, 'quiet')));
