// Долг из строки: «дал в долг Саше 500», «занял у Пети 1000», «Саша вернул 200».
// Сам ничего не записывает: открывается заполненная форма долга или возврата.
import { isOn } from './features.js';
import { accountChoices } from './edit.js';
import { dayLabel } from './dates.js';
import { moneyInput } from './money.js';
import { CHOOSE, debtDraft, debtLeft } from './plans.js';
import { same, split, takeAccounts, takeAmount, takeDate, wordsOf } from './quick.js';
import { spoken } from './spoken.js';

const GAVE = /^(дал|дала|дав|одолжил|одолжила|позичив|позичила)$/;
const TOOK = /^(взял|взяла|взяв|занял|заняла|зайняв|зайняла)$/;
const ALONE = /^(одолжил|одолжила|позичив|позичила|занял|заняла)$/; // и без слов «в долг» понятно
const LOAN = /^(долг|борг|займы|позику)$/;
const MUST = /^(должен|должна|винен|винна)$/;
const BACK = /^(вернул|вернула|вернули|отдал|отдала|погасил|погасила|повернув|повернула|віддав|віддала|возврат)$/;
const FROM = /^(у|в)$/;
const SELF = /^(я|мне|мені|он|она|взаймы|долг|долга|борг|борга|у|в|во|на|до|для|от|за)$/;

// «Саше» → «Саша», «Олегу» → «Олег», «у Пети» → «Петя». Имя в форме можно поправить
const SOFT = /^(пет|ван|кол|тол|вас|наст|ан|тан|ол|юл|кат|сон|лен|кост|мит|над|гал|бор|вит|фед|жен|зо|ил)$/;
function nominative(word, from) {
  const low = word.toLowerCase().replaceAll('ё', 'е');
  const cut = (end) => word.slice(0, -1) + end;
  const stem = low.slice(0, -1);
  const vowel = /[аеиоуы]$/.test(stem);
  if (/е$/.test(low)) return cut(SOFT.test(stem) ? 'я' : 'а');
  if (from && /ы$/.test(low)) return cut('а');
  if (/и$/.test(low)) return cut(/[гкхжшчщ]$/.test(stem) ? 'а' : 'я');
  if (from && /а$/.test(low)) return cut('');
  if (from && /я$/.test(low)) return cut(vowel ? 'й' : 'ь');
  if (/у$/.test(low)) return cut('');
  if (/ю$/.test(low)) return cut(vowel ? 'й' : 'ь');
  return word;
}
const title = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

// null — это не про долг. Иначе { debt, draft }: debt — чей возврат, без него — новый долг
export function parseDebt(data, text, today) {
  if (!isOn(data, 'debts')) return null;
  const words = spoken(split(text));
  const has = (rule) => words.some((w) => rule.test(w.low));
  const loan = has(LOAN) || has(/^взаймы$/);
  const back = has(BACK);
  if (!back && !loan && !has(MUST) && !has(ALONE)) return null;
  // Своя категория «Долги» или прежняя запись теми же словами: человек уже решил, что это трата
  const lows = words.flatMap((w) => wordsOf(w.low)).filter((w) => !/^\d/.test(w));
  if (data.categories.some((c) => !c.archived && wordsOf(c.name).some((w) => /^(долг|борг)/.test(w)))) return null;
  if (data.operations.some((o) => !o.debt && o.note && wordsOf(o.note).join(' ') === lows.join(' '))) return null;

  // «до пятницы», «за билеты» — в комментарий
  const until = words.some((w) => w.low === 'до');
  const date = until ? today : takeDate(words, today);
  const sum = takeAmount(words);
  const amount = sum ? moneyInput(sum.minor) : '';
  const { from: account } = takeAccounts(accountChoices(data), words, sum ? sum.at : words.length, false);
  const verb = words.findIndex((w) => BACK.test(w.low) || MUST.test(w.low));
  const about = words.findIndex((w, i) => i > 0 && /^(за|до)$/.test(w.low));
  const note = about < 0 ? [] : words.splice(about);
  const people = words.filter((w) => !BACK.test(w.low) && !LOAN.test(w.low));

  if (back) {
    const open = data.debts.filter((d) => debtLeft(d) > 0 && wordsOf(d.name).some((n) => people.some((w) => !SELF.test(w.low) && same(n, w.low))));
    if (!open.length) return null;
    // «Саша вернул» — мне, «вернул Саше» — я
    const first = words.findIndex((w) => open.some((d) => wordsOf(d.name).some((n) => same(n, w.low))));
    const debt = open.findLast((d) => d.direction === (first < verb ? 'owed' : 'owe')) ?? open.at(-1);
    const draft = debtDraft(debt, today, data);
    draft.repay = { ...draft.repay, ...(amount ? { amount } : {}), ...(account ? { accountId: account.id } : {}), date };
    return { debt, draft };
  }

  const from = words.some((w, i) => FROM.test(w.low) && words[i + 1] && !LOAN.test(words[i + 1].low));
  const named = words.filter((w) => !SELF.test(w.low) && ![GAVE, TOOK, MUST, LOAN].some((r) => r.test(w.low)) && !/^[\d.,]+$/.test(w.low));
  const must = words.findIndex((w) => MUST.test(w.low));
  const before = must >= 0 && named.length > 0 && words.indexOf(named[0]) < must;
  const known = has(MUST) || has(GAVE) || has(TOOK);
  const owed = must >= 0 ? before : has(TOOK) ? !from && has(/^(занял|заняла|зайняв|зайняла)$/) && named.length > 0 : !from && (has(GAVE) || (named.length > 0 && !has(/^долг$/)));
  const name = named.map((w, i) => (i || before ? w.raw : nominative(w.raw, from))).join(' ');
  return {
    draft: {
      ...debtDraft(null, today, data),
      direction: owed ? 'owed' : 'owe',
      name: title(name),
      amount,
      note: title(note.map((w) => w.raw).join(' ')),
      ...(sum?.currency ? { currency: sum.currency } : {}),
      accountId: account?.id ?? CHOOSE,
      ...(date < today ? { when: date } : {}),
      hint: [known ? 'Это долг, а не трата: проверьте и сохраните.' : 'Это долг, а не трата. Проверьте, кто кому должен.', date < today ? `Деньги запишутся за ${dayLabel(date)}.` : ''].filter(Boolean).join(' '),
    },
  };
}
