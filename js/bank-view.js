// Страница «monobank»: загрузка выписки и просмотр перед записью.
import { el } from './shell.js';
import { button, card, fact, text } from './ui.js';
import { pairs, select } from './forms.js';
import { applyReview, gap } from './bank.js';
import { categoryChoices } from './edit.js';
import { formatMoney } from './money.js';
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
      select(doc, bank, 'accountId', 'Записать на счёт', pairs(accounts), actions.onBankAccount)),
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

export function bankPage(doc, state, actions) {
  if (state.bank.plan) return reviewPage(doc, state, actions);
  const input = el(doc, 'input', { type: 'file', id: 'bank-file', accept: '.csv,text/csv,text/plain,application/vnd.ms-excel', change: (e) => actions.onBankFile(e.target.files[0]) });
  return [
    card(doc, 'Выписка из файла',
      text(doc, 'В приложении monobank откройте карту, закажите выписку за нужный период в формате CSV и сохраните её в «Файлы». Потом выберите этот файл здесь.'),
      el(doc, 'label', { class: 'button' }, 'Выбрать файл', input),
      text(doc, 'Перед записью вы всё увидите. Ту же выписку можно загрузить снова: операции не задвоятся. Файл читается на этом устройстве и никуда не уходит.')),
  ];
}
