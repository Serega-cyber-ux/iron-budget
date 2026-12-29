// Несколько покупок одной строкой: «атб 300 сильпо 200» — две записи, а не одна на 200.
// Через «и» или запятую части по-прежнему складываются в одну: «пицца 200 и кола 50».
import { accountChoices, accountOf, buildOperation, categoryChoices, currencyOf, need, put } from './edit.js';
import { shortDay } from './dates.js';
import { doubts } from './doubt.js';
import { formatMoney, parseMoney } from './money.js';
import { currencyWord, parseQuick, split, takeAccounts, takeDate } from './quick.js';
import { spoken } from './spoken.js';
import { isInvest } from './stats.js';

const SUM = /^[1-9]\d*([.,]\d{1,2})?(к|k|тыс|грн|₴)?$/;
const UNIT = /^(тыс|тис)\.?$/;
const SMALL = 2000; // «айфон 15 чехол 500»: меньше 20 ₴ — скорее модель, чем цена
const MOST = 8;
// Долги, переводы и обмен — не покупки
const OTHER = /^(дал|дала|дав|вернул|одолжил|занял|взял|долг|борг|должен|должна|винен|обмен|обмін|снял|зняв|позичи)/;
const isUnit = (w) => UNIT.test(w.low) || currencyWord(w.low) === 'UAH';

// Части «слова и сумма» или «сумма и слова». null — строка устроена иначе
function partsOf(words) {
  const marks = words.map((w, i) => (SUM.test(w.low) ? 'n' : i && isUnit(w) && SUM.test(words[i - 1].low) ? 'u' : /\d/.test(w.low) ? '?' : 'w'));
  if (marks.includes('?') || !marks.includes('n')) return null;
  const first = marks[0] === 'n';
  if (first === (marks.at(-1) !== 'w')) return null;
  const parts = [];
  words.forEach((w, i) => {
    const starts = first ? marks[i] === 'n' && marks[i - 1] !== 'n' : marks[i] === 'w' && marks[i - 1] !== 'w';
    if (starts) parts.push([]);
    parts.at(-1).push(w);
  });
  return parts.length > 1 && parts.length <= MOST ? parts : null;
}

export function parseSeveral(data, text, today) {
  const whole = parseQuick(data, text, today);
  if (!whole?.amount || whole.sum || !['expense', 'income'].includes(whole.type)) return null;
  const words = spoken(split(text));
  if (words.some((w) => OTHER.test(w.low) || ['USD', 'EUR'].includes(currencyWord(w.low)))) return null;
  const date = takeDate(words, today);
  const usable = accountChoices(data).filter((a) => !isInvest(a) && currencyOf(a) === 'UAH');
  const named = takeAccounts(accountChoices(data), words, words.findLastIndex((w) => SUM.test(w.low)), false).from;
  const account = [named, accountOf(data, whole.accountId), usable[0]].find((a) => usable.includes(a));
  const parts = account && partsOf(words);
  if (!parts) return null;
  const drafts = parts.map((part) => {
    const draft = parseQuick(data, part.map((w) => w.raw).join(' '), today);
    const minor = draft?.amount ? parseMoney(draft.amount) : 0;
    const good = minor && !draft.several && ['expense', 'income'].includes(draft.type) && draft.currency === 'UAH' && (minor >= SMALL || part.some((w) => currencyWord(w.low)));
    return good ? { ...draft, date, accountId: account.id, baseAuto: true, minor } : null;
  });
  // Незнакомое слово допускаем одно: иначе это, скорее всего, вообще не список покупок
  if (!drafts.every(Boolean) || drafts.filter((d) => !d.categoryId).length > 1 || !drafts.some((d) => d.categoryId)) return null;
  const nameOf = (d) => d.note || data.categories.find((c) => c.id === d.categoryId)?.name || 'Без названия';
  const missing = drafts.some((d) => !d.categoryId);
  const make = (current, d, categoryId, accountId, id) => buildOperation(current, { ...d, categoryId: d.categoryId || categoryId, accountId }, null, id);
  const worries = [...new Set(drafts.filter((d) => d.categoryId).flatMap((d) => doubts(data, make(data, d, '', account.id, 'new'), null, today)))];
  const total = drafts.every((d) => d.type === drafts[0].type) ? `, ${formatMoney(drafts.reduce((s, d) => s + d.minor, 0))}` : '';
  const count = `${drafts.length} ${drafts.length < 5 ? 'записи' : 'записей'}${total}`;
  return {
    kind: 'several', title: `Записать отдельно: ${count}`,
    lines: [
      ...drafts.map((d) => `${nameOf(d)} — ${formatMoney(d.minor)}, ${d.categoryId ? `«${data.categories.find((c) => c.id === d.categoryId).name}»` : 'категорию выберите ниже'}${date === today ? '' : `, ${shortDay(date)}`}.`),
      ...worries.map((x) => `⚠ ${x}`),
    ],
    submit: 'Записать', form: true, type: 'expense', needCategory: missing, offerCategory: '', offerAccount: account.id, currency: 'UAH',
    build(current, x, newId) {
      need(!missing || categoryChoices(current, 'expense').some((c) => c.id === x.offerCategory), 'Выберите категорию.');
      need(accountChoices(current).some((a) => a.id === x.offerAccount), 'Выберите счёт.');
      const list = drafts.map((d) => make(current, d, x.offerCategory, x.offerAccount, newId()));
      return { label: `Записано: ${count}`, edit: (all) => list.reduce((next, o) => put('operations', o)(next), all) };
    },
  };
}
