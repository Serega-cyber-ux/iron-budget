// Страница «Будущие платежи»: три месяца вперёд.
import { el } from './shell.js';
import { card, fact, linkButton, text } from './ui.js';
import { formatMoney } from './money.js';
import { dayLabel, monthLabel, shortDay } from './dates.js';
import { ahead } from './ahead.js';
import { findRegular } from './regular.js';
import { offerList, paymentLine } from './plans-view.js';

export function aheadPage(doc, { data, today }, actions) {
  const income = offerList(doc, data, findRegular(data, today).filter((x) => x.payment.type === 'income'), actions, 'Учитывать этот доход?');
  const offer = income && el(doc, 'section', { class: 'card', id: 'ahead-income' }, income);
  const a = ahead(data, today);
  const row = (name, value) => (value ? fact(doc, name, formatMoney(value, 'UAH', { plus: true })) : null);
  const list = (items) => (items.length ? el(doc, 'ul', { class: 'list' }, items) : null);
  const month = (m) => card(doc, monthLabel(m.month),
    el(doc, 'p', { class: 'sum' }, formatMoney(m.left)),
    text(doc, m.left < 0 ? `⚠ К ${shortDay(m.end)} не хватит ${formatMoney(-m.left)}.` : `Столько останется к ${shortDay(m.end)}.`),
    el(doc, 'dl', { class: 'facts' },
      row('Придёт по плану', m.income), fact(doc, 'Уйдёт по плану', formatMoney(m.expense ? -m.expense : 0)),
      row('Записано на будущее', m.future), row(`Обычные траты, дней: ${m.days}`, -m.usual)),
    list(m.items.map((x) => paymentLine(doc, data, x.payment, x.date <= today ? `${shortDay(x.date)}, ждёт записи` : shortDay(x.date)))));
  // Пока ничего не запланировано, три карточки с нулями ни о чём не говорят
  if (!data.payments.some((p) => !p.archived) && !a.months.some((m) => m.future)) {
    return [offer, card(doc, 'Пока ничего не запланировано',
      text(doc, `Например: «Страховка, ${formatMoney(400000)}, 15 марта». Приложение вычтет её из суммы на день, покажет, сколько останется, и спросит в нужный день, заплатили ли вы.`),
      linkButton(doc, 'Запланировать трату', '#payment/new-once'))];
  }
  return [
    linkButton(doc, 'Запланировать трату', '#payment/new-once'),
    offer,
    a.months.map(month),
    a.later.length ? card(doc, 'Позже', list(a.later.map((p) => paymentLine(doc, data, p, dayLabel(p.next))))) : null,
    card(doc, 'Как посчитано',
      text(doc, a.perDay === null
        ? 'Обычные траты пока не учтены: нужно хотя бы 7 дней с записями. Поэтому на деле останется меньше.'
        : `Сейчас на счетах ${formatMoney(a.now)}. Обычные траты — ${formatMoney(a.perDay)} в день, без крупных покупок.`),
      text(doc, 'Зарплата и другие доходы учтены, только если вы добавили их как регулярный платёж с видом «Доход».'),
      a.skipped ? text(doc, '⚠ Платежи в валюте без курса не учтены.') : null),
  ].flat();
}
