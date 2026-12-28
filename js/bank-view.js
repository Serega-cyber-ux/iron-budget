// Страница «monobank»: загрузка выписки и просмотр перед записью.
import { el } from './shell.js';
import { button, card, fact, text } from './ui.js';
import { chips, field, pairs, select } from './forms.js';
import { applyReview, gap } from './bank.js';
import { categoryChoices } from './edit.js';
import { CURRENCIES, formatMoney } from './money.js';
import { dayLabel, shortDay } from './dates.js';

const SHOWN = 100;
const amountOf = (o) => formatMoney(o.type === 'income' ? o.amount : -o.amount, o.currency, { plus: true });

function newRow(doc, data, plan, r, actions) {
  const o = r.operation;
  return el(doc, 'li', { class: 'bank-row' },
    el(doc, 'div', { class: 'op' },
      el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, o.note || 'Без описания'), el(doc, 'small', {}, shortDay(o.date))),
      el(doc, 'div', { class: 'amount' }, el(doc, 'b', { class: o.type }, amountOf(o)))),
    o.type === 'transfer' ? el(doc, 'small', { class: 'hint' }, `Перевод на «${data.accounts.find((a) => a.id === o.toAccountId).name}»`)
      : o.refund ? select(doc, o, 'refund', r.sure ? 'Возврат за покупку' : 'Возврат за покупку — проверьте', pairs(categoryChoices(data, 'expense').filter((c) => !c.intoId)), () => actions.onBankCategory(r))
      : select(doc, o, 'categoryId', r.sure ? 'Категория' : 'Категория — проверьте', pairs(categoryChoices(data, o.type)), () => actions.onBankCategory(r)));
}

function reviewPage(doc, { data, bank }, actions) {
  const { plan } = bank;
  const rows = (status) => plan.rows.filter((r) => r.status === status);
  const [fresh, twins, removed] = [rows('new'), rows('twin'), rows('removed')];
  const take = plan.rows.filter((r) => r.take).length;
  const after = applyReview(data, plan);
  const differs = gap(after, plan);
  const check = (id, label, on, change) => {
    const box = el(doc, 'input', { type: 'checkbox', id, change: (e) => { change(e.target.checked); actions.onBankDraw(id); } });
    if (on) box.setAttribute('checked', '');
    return el(doc, 'label', { class: 'switch' }, box, el(doc, 'span', {}, label));
  };
  const accounts = data.accounts.filter((a) => !a.archived && (!bank.currency || a.currency === bank.currency));
  return [
    card(doc, 'Проверьте перед записью',
      el(doc, 'dl', { class: 'facts' },
        fact(doc, 'Новых', String(fresh.length), 'bank-new'),
        twins.length ? fact(doc, 'Похожи на ваши записи', String(twins.length), 'bank-twins') : null,
        fact(doc, 'Уже загружены', String(plan.same), 'bank-same')),
      bank.asked ? null : select(doc, bank, 'accountId', 'Записать на счёт', pairs(accounts), actions.onBankAccount)),
    twins.length ? card(doc, 'Это те же траты?',
      text(doc, 'Сумма и день совпали с тем, что вы записали сами. Если это разные траты, включите переключатель.'),
      el(doc, 'ul', { class: 'list' }, twins.map((r, i) => el(doc, 'li', { class: 'bank-row' },
        el(doc, 'div', { class: 'op' },
          el(doc, 'div', { class: 'body' }, el(doc, 'span', {}, r.operation.note || 'Без описания'),
            el(doc, 'small', {}, `${shortDay(r.operation.date)} · у вас: ${data.categories.find((c) => c.id === r.twin.categoryId)?.name ?? 'перевод'}${r.twin.note ? `, ${r.twin.note}` : ''}`)),
          el(doc, 'div', { class: 'amount' }, amountOf(r.operation))),
        check(`twin-${i}`, 'Добавить отдельно', r.take, (on) => { r.take = on; }))))) : null,
    removed.length ? card(doc, null, check('bank-removed', `Вернуть удалённые раньше: ${removed.length}`, removed[0].take, (on) => { removed.forEach((r) => { r.take = on; }); })) : null,
    plan.balance && differs ? card(doc, 'Остаток',
      text(doc, `По выписке на ${dayLabel(plan.balance.date)} на счёте ${formatMoney(plan.balance.amount, bank.currency ?? 'UAH')}. В приложении после записи получится иначе: разница ${formatMoney(differs, bank.currency ?? 'UAH', { plus: true })}.`),
      check('bank-gap', 'Подогнать начальный остаток под банк', bank.fix, (on) => { bank.fix = on; })) : null,
    card(doc, null,
      button(doc, take ? `Добавить операций: ${take}` : 'Готово', actions.onBankSave),
      button(doc, 'Отмена', actions.onBankCancel, 'plain')),
    fresh.length ? card(doc, 'Новые',
      el(doc, 'ul', { class: 'list', id: 'bank-list' }, fresh.slice(0, SHOWN).map((r) => newRow(doc, data, plan, r, actions))),
      fresh.length > SHOWN ? text(doc, `И ещё ${fresh.length - SHOWN}. Категории у них можно поправить после записи.`) : null) : null,
  ];
}

const cardName = (a) => [`Карта${a.pan ? ` •${a.pan}` : ''}`, a.kind, CURRENCIES[a.currency]].filter(Boolean).join(' ');

function connected(doc, { data, bank, mono }, actions) {
  const { setup } = bank;
  if (setup) {
    return [el(doc, 'form', { class: 'card', novalidate: '', submit: (e) => { e.preventDefault(); actions.onMonoChoose(); } },
      el(doc, 'h2', {}, 'Что загружать'),
      mono.accounts.map((a) => select(doc, setup.map, a.id, cardName(a),
        [['', 'Не загружать'], ...pairs(data.accounts.filter((x) => !x.archived && x.currency === a.currency))])),
      chips(doc, setup, 'since', 'С какого времени', [['today', 'С сегодняшнего дня'], ['month', 'За последний 31 день']]),
      text(doc, 'Если за это время вы уже записывали траты сами, приложение спросит, те же ли это.'),
      setup.error ? el(doc, 'p', { class: 'error', role: 'alert' }, setup.error) : null,
      el(doc, 'button', { class: 'button', type: 'submit' }, 'Начать загрузку'),
      button(doc, 'Отключить', actions.onMonoOff, 'plain'))];
  }
  const used = mono.accounts.filter((a) => a.to);
  const waiting = mono.ask.length;
  return [
    waiting ? card(doc, 'Нужен ваш ответ', text(doc, `Похожи на ваши записи: ${waiting}.`), button(doc, 'Проверить', actions.onMonoReview)) : null,
    card(doc, 'Загрузка включена',
      mono.error ? el(doc, 'p', { class: 'error', role: 'alert' }, `Не получилось: ${mono.error}.`)
        : text(doc, mono.checked ? `Проверено ${new Date(mono.checked).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` : 'Загружаю. Банк разрешает один запрос в минуту.'),
      el(doc, 'dl', { class: 'facts' }, used.map((a) => fact(doc, cardName(a), data.accounts.find((x) => x.id === a.to)?.name ?? 'счёт удалён'))),
      text(doc, 'Новые операции приходят, пока приложение открыто. Сначала их видит банк, поэтому трата может появиться через несколько минут.'),
      button(doc, 'Проверить сейчас', actions.onMonoNow),
      button(doc, 'Изменить карты', actions.onMonoSetup, 'plain'),
      button(doc, 'Отключить', actions.onMonoOff, 'plain')),
    waiting ? null : used.map((a) => {
      const differs = a.balance && data.accounts.some((x) => x.id === a.to) ? gap(data, { accountId: a.to, balance: a.balance }) : 0;
      return differs ? card(doc, `${cardName(a)}: остаток расходится`,
        text(doc, `В банке ${formatMoney(a.balance.amount, a.currency)} на ${dayLabel(a.balance.date)}, разница с приложением ${formatMoney(differs, a.currency, { plus: true })}.`),
        button(doc, 'Подогнать под банк', () => actions.onMonoGap(a), 'plain')) : null;
    }),
  ].flat();
}

const connecting = (doc, { bank }, actions) => el(doc, 'form', { class: 'card', novalidate: '', submit: (e) => { e.preventDefault(); actions.onMonoConnect(); } },
  el(doc, 'h2', {}, 'Загружать автоматически'),
  text(doc, 'Нужен личный ключ доступа — банк называет его «токен». Откройте в браузере api.monobank.ua, войдите через приложение банка, скопируйте ключ и вставьте сюда.'),
  field(doc, bank, 'token', 'Ключ доступа monobank', { id: 'mono-token', type: 'password', autocapitalize: 'off', spellcheck: 'false' }),
  text(doc, 'Ключ позволяет только смотреть операции, платить с ним нельзя. Он хранится на этом устройстве, не попадает в копии и синхронизацию и уходит только в monobank. Никому его не пересылайте.'),
  bank.error ? el(doc, 'p', { class: 'error', role: 'alert' }, bank.error) : null,
  el(doc, 'button', { class: 'button', type: 'submit' }, 'Подключить'));

export function bankPage(doc, state, actions) {
  if (state.bank.plan) return reviewPage(doc, state, actions);
  const input = el(doc, 'input', { type: 'file', id: 'bank-file', accept: '.csv,text/csv,text/plain,application/vnd.ms-excel', change: (e) => actions.onBankFile(e.target.files[0]) });
  return [
    ...(state.mono.on ? connected(doc, state, actions) : [connecting(doc, state, actions)]),
    card(doc, 'Выписка из файла',
      text(doc, 'В приложении monobank откройте карту, закажите выписку за нужный период, выберите формат CSV (это таблица) и сохраните её в «Файлы». Потом выберите этот файл здесь.'),
      el(doc, 'label', { class: 'button plain' }, 'Выбрать файл', input),
      text(doc, 'Перед записью вы всё увидите. Ту же выписку можно загрузить снова: операции не задвоятся. Файл читается на этом устройстве и никуда не уходит.')),
  ];
}
