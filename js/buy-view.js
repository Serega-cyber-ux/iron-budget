// Страница «Могу ли я это купить?».
import { el } from './shell.js';
import { button, text } from './ui.js';
import { field, pairs, select } from './forms.js';
import { canBuy, workPrice } from './buy.js';
import { shortDay } from './dates.js';
import { isOn } from './features.js';
import { categoryChoices } from './edit.js';
import { guessCategory } from './quick.js';
import { calc, formatMoney } from './money.js';

const TITLES = { today: '✓ Да, можно', yes: '✓ Да, можно', slow: 'Можно, но придётся ужаться', over: '⚠ Это выше лимитов', busy: '⚠ Эти деньги уже заняты', no: '⚠ Пока не хватает денег' };
const monthsWord = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'месяц' : n % 10 > 1 && n % 10 < 5 && !(n % 100 > 11 && n % 100 < 15) ? 'месяца' : 'месяцев'}`;

// Лимиты есть не у всех категорий: говорим, учли ли мы их
const aside = (b) => (b.picked === undefined ? '' : b.picked ? ' У этой категории лимита нет.' : ' Выберите категорию, чтобы сравнить с её лимитом.');

function reason(b) {
  const end = shortDay(b.until);
  const save = b.months && b.months <= 60 ? ` Если оставлять столько же, сколько обычно, накопится примерно за ${monthsWord(b.months)}.` : '';
  return {
    today: () => `Хватает из сегодняшней суммы, останется ${formatMoney(b.rest)}.`,
    yes: () => (b.perDay === undefined ? `Свободных денег до ${end} останется ${formatMoney(b.left)}.${aside(b)}` : `Дальше по-прежнему ${formatMoney(b.perDay)} в день.`),
    slow: () => (b.forLimits !== undefined ? `После покупки до ${end} останется ${formatMoney(b.forLimits)}, а по лимитам вы собирались потратить ещё ${formatMoney(b.planned)}.${aside(b)}` : b.end === undefined ? `До ${end} останется ${formatMoney(b.now)} в день вместо ${formatMoney(b.was)}.`
      : `Сейчас денег хватает, но при обычных тратах к концу месяца не хватит ${formatMoney(b.end)}.`),
    over: () => (b.name ? `Деньги есть, но лимит «${b.name}» будет превышен на ${formatMoney(b.over)}.` : `Деньги есть, но до ${end} вы выйдете за общий лимит на ${formatMoney(b.over)}.`),
    busy: () => `На счетах столько есть, но ${[b.held && `${formatMoney(b.held)} ждут платежи до ${end}`, b.saved > 0 && `${formatMoney(b.saved)} вы отложили`].filter(Boolean).join(', ')}. Не хватает ${formatMoney(b.missing)}.${save}`,
    no: () => `На счетах ${formatMoney(b.has)}, не хватает ${formatMoney(b.missing)}.${save}`,
  }[b.verdict]();
}

function answer(doc, { data, draft, today }, actions) {
  const amount = calc(draft.amount);
  if (!(amount > 0)) return [text(doc, 'Впишите цену — ответ появится сразу.')];
  const b = canBuy(data, amount, today, draft.categoryId);
  const work = workPrice(data, amount, today);
  return [
    el(doc, 'h2', { id: 'verdict' }, TITLES[b.verdict]),
    el(doc, 'p', { id: 'verdict-why' }, reason(b)),
    work ? el(doc, 'p', { id: 'verdict-work' }, `Это ${work}.`) : null,
    button(doc, 'Записать покупку', actions.onBuyRecord, ['today', 'yes'].includes(b.verdict) ? '' : 'plain'),
    isOn(data, 'wishes') ? button(doc, 'Подумать 30 дней', actions.onBuyWait, 'plain') : null,
  ].filter(Boolean);
}

export function buyPage(doc, state, actions) {
  const { data, draft } = state;
  const box = el(doc, 'div', { id: 'answer', role: 'status' });
  const show = () => box.replaceChildren(...answer(doc, state, actions));
  show();
  const kind = select(doc, draft, 'categoryId', 'Категория', [['', 'Не выбрана'], ...pairs(categoryChoices(data, 'expense'))], () => { draft.chosen = true; show(); });
  // Категорию подсказывает название, пока человек не выбрал её сам
  const suggest = () => {
    if (draft.chosen) return;
    draft.categoryId = guessCategory(data, draft.name, 'expense')?.id ?? '';
    kind.children[1].value = draft.categoryId;
    show();
  };
  const { work } = draft;
  return [
    el(doc, 'section', { class: 'card' },
      field(doc, draft, 'amount', 'Сколько стоит, ₴', { inputmode: 'decimal', placeholder: '0' }, show),
      field(doc, draft, 'name', 'Что хотите купить', { maxlength: '60', placeholder: 'Необязательно' }, suggest),
      kind,
      draft.error ? el(doc, 'p', { class: 'error', role: 'alert' }, draft.error) : null),
    el(doc, 'section', { class: 'card' }, box),
    isOn(data, 'work') ? el(doc, 'details', { class: 'card filters', id: 'work', ...(work.open || work.error ? { open: '' } : {}), toggle: (e) => { work.open = e.target.open; } },
      el(doc, 'summary', {}, 'Как считаются дни работы'),
      el(doc, 'form', { novalidate: '', submit: (e) => { e.preventDefault(); actions.onWork(); } },
        text(doc, 'Доход делим на рабочие дни. Если оставить доход пустым, возьмём его из ваших записей.'),
        field(doc, work, 'income', 'Доход за месяц, ₴', { id: 'work-income', inputmode: 'decimal', placeholder: '0' }),
        field(doc, work, 'days', 'Рабочих дней в месяце', { id: 'work-days', inputmode: 'numeric' }),
        work.error ? el(doc, 'p', { class: 'error', role: 'alert' }, work.error) : null,
        el(doc, 'button', { class: 'button plain', type: 'submit' }, 'Сохранить'))) : null,
  ];
}
