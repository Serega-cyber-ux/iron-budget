// Настройка кода и экран, который его спрашивает.
import { el } from './shell.js';
import { button, card, text, uiTile } from './ui.js';
import { chips, field, form, select } from './forms.js';
import { need } from './edit.js';
import { CODE } from './lock.js';

const QUESTIONS = ['Как звали первого питомца?', 'На какой улице вы росли?', 'Любимый фильм детства?', 'Имя первого учителя?'].map((q) => [q, q]);
const AFTER = [['0', 'Сразу'], ['60', 'Через минуту'], ['300', 'Через 5 минут']];

export const lockDraft = () => ({ code: '', again: '', preset: QUESTIONS[0][0], question: '', answer: '', after: '60', current: '' });

export function buildLock(draft) {
  need(CODE.test(draft.code), 'Код — от 4 до 8 цифр.');
  need(draft.code === draft.again, 'Коды не совпадают.');
  const question = draft.preset || draft.question.trim();
  need(question, 'Напишите свой вопрос.');
  need(draft.answer.trim().length >= 2, 'Напишите ответ на вопрос.');
  return { code: draft.code, question, answer: draft.answer, after: draft.after };
}

export function lockPage(doc, { draft, lock }, actions, page) {
  const digits = { inputmode: 'numeric', class: 'secret', maxlength: '8' };
  const about = text(doc, 'Код прячет приложение от посторонних глаз, но данные не шифрует. Он действует только на этом устройстве.');
  if (lock.on) {
    return [
      card(doc, 'Код включён', about,
        chips(doc, { after: lock.after }, 'after', 'Спрашивать после сворачивания', AFTER, actions.onLockAfter)),
      el(doc, 'form', { class: 'card', novalidate: '', submit: (e) => { e.preventDefault(); actions.onRemoveLock(); } },
        el(doc, 'h2', {}, 'Выключить или сменить'),
        text(doc, 'Чтобы сменить код, выключите его и задайте новый.'),
        field(doc, draft, 'current', 'Текущий код', digits),
        draft.error ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null,
        el(doc, 'button', { class: 'button', type: 'submit' }, 'Выключить код')),
    ];
  }
  return [
    form(doc, draft, actions.onSaveLock, page.back,
      field(doc, draft, 'code', 'Новый код, от 4 до 8 цифр', digits),
      field(doc, draft, 'again', 'Ещё раз', digits),
      select(doc, draft, 'preset', 'Вопрос, если забудете код', [...QUESTIONS, ['', 'Свой вопрос']], () => actions.onDraftChange('preset')),
      draft.preset ? null : field(doc, draft, 'question', 'Ваш вопрос'),
      field(doc, draft, 'answer', 'Ответ', { autocapitalize: 'off' }),
      chips(doc, draft, 'after', 'Спрашивать после сворачивания', AFTER)),
    card(doc, null, about, text(doc, 'Верный ответ на вопрос снимает код, поэтому выбирайте ответ, которого не знают другие.')),
  ];
}

// Экран поверх приложения. Пока он открыт, само приложение скрыто целиком.
export function createLockScreen(win, { box, shell, lock, onOpen }) {
  const doc = win.document;
  let typed = '';
  let busy = false;
  let recovering = false;
  let ticking;
  const answer = { answer: '' };
  // Точки обновляются отдельно: клавиши под пальцем не должны пересоздаваться
  let dots;
  function drawDots() {
    dots.setAttribute('aria-label', `Введено цифр: ${typed.length}`);
    dots.replaceChildren(...Array.from({ length: lock.length }, (_, i) => el(doc, 'i', { class: i < typed.length ? 'on' : '' })));
  }

  const waitText = () => `Слишком много попыток. Подождите ${lock.wait} с.`;

  function draw(status = '') {
    const waiting = lock.wait > 0;
    const line = el(doc, 'p', { class: 'status', role: 'alert' }, waiting ? waitText() : status);
    win.clearInterval(ticking);
    if (waiting) {
      ticking = win.setInterval(() => {
        if (lock.wait) line.replaceChildren(waitText());
        else draw();
      }, 1000);
    }
    const key = (name, act, label = name) => {
      const b = el(doc, 'button', { type: 'button', 'aria-label': label, click: act }, name);
      if (waiting) b.setAttribute('disabled', '');
      return b;
    };
    dots = el(doc, 'div', { class: `dots${status || waiting ? ' shake' : ''}`, role: 'img' });
    drawDots();
    box.replaceChildren(el(doc, 'div', {}, ...(recovering ? [
      el(doc, 'form', { class: 'card', novalidate: '', submit: (e) => { e.preventDefault(); recover(); } },
        el(doc, 'h2', {}, lock.question),
        field(doc, answer, 'answer', 'Ответ', { id: 'lock-answer', autocapitalize: 'off' }),
        line,
        el(doc, 'button', { class: 'button', type: 'submit' }, 'Снять код'),
        button(doc, 'Назад', () => { recovering = false; draw(); }, 'plain')),
    ] : [
      uiTile(doc, 'lock'),
      el(doc, 'p', { class: 'brand' }, 'Iron Budget'),
      el(doc, 'h1', {}, 'Введите код'),
      dots,
      line,
      el(doc, 'div', { class: 'keys' },
        [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => key(String(n), () => press(String(n)))),
        el(doc, 'span', {}),
        key('0', () => press('0')),
        key('⌫', erase, 'Стереть')),
      button(doc, 'Забыли код?', () => { recovering = true; typed = ''; draw(); }, 'plain'),
    ])));
  }

  async function check(action) {
    if (busy) return;
    busy = true;
    let result = 'wrong';
    try {
      result = await action();
    } finally {
      busy = false;
    }
    typed = '';
    if (result === 'ok') open();
    else draw(recovering ? 'Ответ не подошёл.' : 'Код не подошёл.');
  }
  const recover = () => check(() => lock.recover(answer.answer));

  function press(digit) {
    if (busy || lock.wait || typed.length >= lock.length) return;
    typed += digit;
    drawDots();
    if (typed.length === lock.length) check(() => lock.enter(typed));
  }
  function erase() {
    if (busy) return;
    typed = typed.slice(0, -1);
    drawDots();
  }

  // visibility, а не hidden: прокрутка и ввод под экраном не сбиваются
  function uncover() {
    win.clearInterval(ticking);
    box.replaceChildren();
    box.setAttribute('hidden', '');
    shell.style.visibility = '';
  }
  function cover() {
    shell.style.visibility = 'hidden';
    box.removeAttribute('hidden');
  }
  function open() {
    uncover();
    onOpen();
  }
  function show() {
    typed = '';
    recovering = false;
    answer.answer = '';
    cover();
    draw();
    box.focus({ preventScroll: true });
  }

  doc.addEventListener('keydown', (e) => {
    if (!isAsking() || recovering) return;
    if (/^\d$/.test(e.key)) press(e.key);
    else if (e.key === 'Backspace') erase();
  });

  const isAsking = () => !box.hasAttribute('hidden') && box.childElementCount > 0;
  let left = 0;
  doc.addEventListener('visibilitychange', () => {
    if (!lock.on) return;
    const asking = isAsking();
    if (doc.visibilityState === 'hidden') {
      left = Date.now();
      // Прячем сразу: система снимает экран для списка приложений
      if (!asking) cover();
    } else if (!asking) {
      const away = Date.now() - left;
      if (away >= 0 && away < Number(lock.after) * 1000) uncover();
      else show();
    }
  });
  return { show, get asking() { return isAsking(); } };
}
