// Строка, из которой получается сразу несколько записей: «такси 200 пополам с Олегом»,
// «netflix 349 каждый месяц», «отложил на отпуск 2000». Сам ничего не записывает:
// возвращает, что именно будет записано, и build — его запускают по кнопке.
import { dayOf, daysIn, monthOf, nextDate, shortDay } from './dates.js';
import { accountChoices, accountOf, buildOperation, categoryChoices, currencyOf, need, operationDraft, put } from './edit.js';
import { isOn } from './features.js';
import { formatMoney, moneyInput, parseMoney } from './money.js';
import { addToGoal, baseOf, buildDebt, buildLoan, goalState, recordPayment } from './plans.js';
import { parseQuick, same, split, takeAccounts, takeAmount, takeDate, wordsOf } from './quick.js';
import { putAside, saveTarget, savePlan } from './saving.js';
import { mainAccount } from './settings.js';
import { spoken } from './spoken.js';
import { isInvest } from './stats.js';

const upper = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const joinRaw = (words) => words.map((w) => (w.end ? `${w.raw},` : w.raw)).join(' ');
const categoryName = (data, id) => data.categories.find((c) => c.id === id)?.name;

// Общее для покупки пополам и платежа: остальная строка — обычная трата
function purchase(data, words, today) {
  const draft = parseQuick(data, joinRaw(words), today);
  if (!draft?.amount || !['expense', 'income'].includes(draft.type) || draft.several) return null;
  const account = accountOf(data, draft.accountId);
  if (!account || isInvest(account) || (draft.currency !== 'UAH' && draft.currency !== account.currency)) return null;
  return draft;
}
const chosen = (data, x, type) => {
  const categoryId = x.offerCategory || x.draft.categoryId;
  need(categoryChoices(data, type).some((c) => c.id === categoryId), 'Выберите категорию.');
  need(accountChoices(data).some((a) => a.id === x.offerAccount), 'Выберите счёт.');
  return { ...x.draft, categoryId, accountId: x.offerAccount, baseAuto: true };
};

// --- Пополам ---

const HALF = /^(пополам|напополам|навпіл|поровну|порівну)$/;
const CROWD = [[/^(двоих|двух|двох)$/, 2], [/^(троих|трех|трьох)$/, 3], [/^(четверых|чотирьох)$/, 4], [/^(пятерых|п['’]ятьох)$/, 5]];
const WITH = /^(с|со|з|із|зі)$/;
const BY = /(ом|ем|ой|ей|ою|ею|єю|ью|ами|ями|им|ым)$/;

// «Олегом» → «Олег», «Петей» → «Петя», «Сашей» → «Саша»
function whoIs(word) {
  const low = word.toLowerCase().replaceAll('ё', 'е');
  const cut = (n, end = '') => upper(word.slice(0, -n) + end);
  if (/(ой|ою)$/.test(low)) return cut(2, 'а');
  if (/(ей|ею|єю)$/.test(low)) return cut(2, /[шжчщц]$/.test(low.slice(0, -2)) ? 'а' : 'я');
  if (/ом$/.test(low)) return cut(2);
  if (/ем$/.test(low)) return cut(2, /[аеиоуі]$/.test(low.slice(0, -2)) ? 'й' : 'ь');
  if (/(ами|ями)$/.test(low)) return cut(3, 'и');
  return upper(word);
}

function parseSplit(data, text, today) {
  if (!isOn(data, 'debts')) return null;
  const words = split(text);
  let people = 0;
  const half = words.findIndex((w) => HALF.test(w.low));
  if (half >= 0) { people = 2; words.splice(half, 1); }
  const crowd = words.findIndex((w, i) => words[i - 1]?.low === 'на' && CROWD.some(([rule]) => rule.test(w.low)));
  if (crowd >= 0) { people = CROWD.find(([rule]) => rule.test(words[crowd].low))[1]; words.splice(crowd - 1, 2); }
  if (!people) return null;
  // Имена после «с»: «с Олегом и Петей». «С карты» — это счёт
  const names = [];
  for (let i = 0; i < words.length; i += 1) {
    if (!WITH.test(words[i].low) || !BY.test(words[i + 1]?.low ?? '')) continue;
    if (takeAccounts(accountChoices(data), [{ ...words[i + 1] }], 0, false).from) continue;
    let end = i + 1;
    while (BY.test(words[end]?.low ?? '')) {
      names.push(words[end].raw);
      end += 1;
      if (/^(и|та|і|й)$/.test(words[end]?.low ?? '') && BY.test(words[end + 1]?.low ?? '')) end += 1;
      else if (!words[end - 1].end) break;
    }
    words.splice(i, end - i);
    break;
  }
  const draft = purchase(data, words, today);
  if (!draft || draft.type !== 'expense') return null;
  people = Math.max(people, names.length + 1);
  const total = parseMoney(draft.amount);
  const share = Math.floor(total / people);
  if (!share) return null;
  const friends = names.map((raw) => {
    const known = data.debts.find((d) => wordsOf(d.name).some((x) => wordsOf(raw).some((y) => same(x, y))));
    return { name: known?.name ?? whoIs(raw), amount: share };
  });
  // Имя назвали не всем: остальное — одной записью
  const others = share * (people - 1 - names.length);
  const own = total - share * (people - 1); // лишняя копейка — своя
  const sum = (n) => formatMoney(n, draft.currency);
  return {
    kind: 'split',
    title: `${sum(total)} — на ${people}`,
    lines: [`Вы: ${sum(own)}${draft.categoryId ? `, расход «${categoryName(data, draft.categoryId)}»` : ''}.`,
      ...friends.map((f) => `${f.name}: ${sum(f.amount)} — вам должны.`),
      ...(others ? [`${names.length ? 'Остальные' : people > 2 ? 'Друзья' : 'Вторая половина'}: ${sum(others)} — вам должны.`] : []),
      `Со счёта уйдёт вся сумма${draft.date === today ? '' : `, ${shortDay(draft.date)}`}.`],
    submit: 'Записать',
    draft,
    needCategory: !draft.categoryId, type: 'expense',
    needName: Boolean(others), offerName: '',
    offerAccount: draft.accountId, offerCategory: '',
    build(current, x, newId) {
      const name = (x.offerName ?? '').trim();
      need(!others || name, 'Кто вернёт деньги? Напишите имя.');
      const base = chosen(current, x, 'expense');
      const operation = buildOperation(current, { ...base, amount: moneyInput(own) }, null, newId());
      const edits = [...friends, ...(others ? [{ name, amount: others }] : [])].map((f) => {
        const debt = buildDebt({ direction: 'owed', name: f.name, amount: moneyInput(f.amount), date: '', note: base.note, currency: base.currency }, null, newId());
        return buildLoan(current, { accountId: base.accountId }, debt, newId(), base.date).edit;
      });
      return {
        label: `Записано: своя часть ${sum(own)}, в долг ${sum(total - own)}`, operation,
        edit: (d) => edits.reduce((next, edit) => edit(next), put('operations', operation)(d)),
      };
    },
  };
}

// --- Каждый месяц ---

const EVERY = [
  ['month', /(^|\s)(кажд(?:ый|ого) месяца?|ежемесячно|(?:раз )?в месяц|щомісяця|кожен місяць|кожного місяця)(?=[\s,.]|$)/i],
  ['week', /(^|\s)(каждую неделю|еженедельно|(?:раз )?в неделю|щотижня|кожен тиждень)(?=[\s,.]|$)/i],
  ['year', /(^|\s)(каждый год|ежегодно|раз в год|щороку|щорічно)(?=[\s,.]|$)/i],
];
const NTH = /(^|\s)((?:кажд(?:ое|ого)|кожного|до|к)\s+)?(\d{1,2})(?:-?(?:го|е))?\s+числ[оа](?=[\s,.]|$)/i;
const WORDS = { month: 'каждый месяц', week: 'каждую неделю', year: 'каждый год' };
const PUT_AWAY = /^(отложил|отложила|откладываю|откладывать|відклав|відклала|відкладаю)$/;

// Ближайшее такое число: сегодня или дальше
function comingDay(day, today) {
  for (let month = monthOf(today); ;) {
    const date = `${month}-${String(Math.min(day, daysIn(month))).padStart(2, '0')}`;
    if (date >= today) return date;
    month = monthOf(nextDate(`${month}-01`, 'month', 1));
  }
}

function parseRepeat(data, text, today) {
  if (!isOn(data, 'payments') || split(text).some((w) => PUT_AWAY.test(w.low))) return null;
  let line = text;
  let every = EVERY.find(([, rule]) => rule.test(line))?.[0] ?? null;
  if (every) line = line.replace(EVERY.find(([id]) => id === every)[1], ' ');
  const nth = NTH.exec(line);
  if (!every && /кажд|кожн/i.test(nth?.[2] ?? '')) every = 'month';
  if (!every) return null;
  const day = every === 'month' && nth && Number(nth[3]) >= 1 && Number(nth[3]) <= 31 ? Number(nth[3]) : null;
  if (day) line = line.replace(NTH, ' ');
  const draft = purchase(data, split(line), today);
  if (!draft) return null;
  const { type, currency } = draft;
  const amount = parseMoney(draft.amount);
  const name = upper(draft.note) || categoryName(data, draft.categoryId);
  if (!name) return null;
  const plain = (s) => s.trim().toLowerCase();
  const old = data.payments.find((p) => !p.archived && p.every !== 'once' && plain(p.name) === plain(name) && p.type === type && currencyOf(p) === currency) ?? null;
  const first = day ? comingDay(day, today) : draft.date;
  const day2 = day ?? dayOf(first);
  const next = day ? first : nextDate(first, every, day2);
  const sum = formatMoney(amount, currency);
  const when = first === today ? 'сегодня' : `за ${shortDay(first)}`;
  return {
    kind: 'repeat',
    title: `${name}, ${sum} — ${WORDS[every]}`,
    lines: [
      day ? `Ближайший раз — ${shortDay(first)}. В этот день приложение спросит, записать ли.` : `${sum} запишется ${when}, следующий раз — ${shortDay(next)}.`,
      ...(old ? [`Такой платёж уже есть (${formatMoney(old.amount, currency)}): обновлю его, второго не будет.`] : []),
      ...(draft.categoryId ? [`Категория «${categoryName(data, draft.categoryId)}».`] : []),
    ],
    submit: day ? 'Добавить платёж' : 'Записать',
    draft, type,
    needCategory: !draft.categoryId,
    offerAccount: draft.accountId, offerCategory: '',
    build(current, x, newId) {
      const base = chosen(current, x, type);
      const payment = {
        archived: false, ...old, id: old?.id ?? newId(), type, name: old?.name ?? name, amount, accountId: base.accountId, categoryId: base.categoryId, every, next: first, day: day2,
        ...(currency === 'UAH' && !old?.currency ? {} : { currency }),
      };
      if (day) return { label: `Платёж «${payment.name}» сохранён`, edit: put('payments', payment) };
      const { operation, edit } = recordPayment(payment, today, newId(), current);
      return { label: `Записано ${sum}, платёж «${payment.name}» — ${WORDS[every]}`, operation, edit };
    },
  };
}

// --- Отложил ---

const DONE = /^(отложил|отложила|відклав|відклала)$/;
const SMALL = /^(на|в|во|для|к|до|с|со|з|из|із|у|цель|ціль|копилку|копилка|скарбничку|денег|деньги|грошей|гроші)$/;

function parseAside(data, text, today) {
  const words = spoken(split(text));
  const at = words.findIndex((w) => DONE.test(w.low));
  if (at < 0) return null;
  words.splice(at, 1);
  const date = takeDate(words, today);
  const sum = takeAmount(words);
  if (!sum || sum.several || words.some((w) => /^\d/.test(w.low))) return null;
  const rest = words.filter((w) => !SMALL.test(w.low));
  const lows = rest.flatMap((w) => wordsOf(w.low));
  // Кто записывает накопления своей категорией — решил сам
  if (data.categories.some((c) => c.type === 'expense' && !c.archived && wordsOf(c.name).some((w) => lows.some((x) => same(w, x)) || /^(накоплен|сбережен|заощадж)/.test(w)))) return null;
  if (data.operations.some((o) => o.type === 'expense' && !o.debt && DONE.test(wordsOf(o.note)[0] ?? ''))) return null;
  const goals = isOn(data, 'goals') ? data.goals.filter((g) => !g.accountId || accountOf(data, g.accountId)) : [];
  const amount = sum.minor;
  const target = goals.find((g) => lows.length && wordsOf(g.name).some((w) => lows.some((x) => same(w, x))));
  const plan = isOn(data, 'save') ? savePlan(data) : null;
  if (!target && rest.length) {
    if (!isOn(data, 'goals')) return null;
    const name = upper(rest.map((w) => w.raw).join(' '));
    return {
      kind: 'aside', title: `Цели «${name}» ещё нет`,
      lines: [`Отложить — это не потратить, поэтому в расходы не записываю. Создайте цель, и ${formatMoney(amount, sum.currency)} сразу попадут в неё.`],
      submit: 'Создать цель', create: { name, saved: moneyInput(amount), currency: sum.currency ?? 'UAH' },
    };
  }
  const byPlan = !target && plan && !(goals.length === 1 && !plan.toAccountId) ? saveTarget(data, plan) : null;
  const goal = target ?? (byPlan ? byPlan.goal ?? null : goals.length === 1 ? goals[0] : null);
  if (!goal && !byPlan && !goals.length) return null;
  const currencyFor = (g) => currencyOf(g.accountId ? accountOf(data, g.accountId) : g);
  const currency = goal ? currencyFor(goal) : byPlan?.currency ?? sum.currency ?? 'UAH';
  if (goal && sum.currency && sum.currency !== currency) return null;
  const wait = goal || byPlan ? null : 'goal';
  const from = (toId, code) => {
    const main = mainAccount(data);
    const list = accountChoices(data).filter((a) => a.id !== toId && a.currency === code && !isInvest(a));
    return (list.find((a) => a.id === main?.id) ?? list[0])?.id ?? '';
  };
  const line = goal ? (() => {
    const s = goalState(data, goal, today);
    const now = s.saved + amount;
    return `Цель «${goal.name}»: станет ${formatMoney(now, currency)} из ${formatMoney(goal.target, currency)}${now >= goal.target ? '. Это вся сумма!' : ''}`;
  })() : '';
  return {
    kind: 'aside',
    title: `Отложить ${formatMoney(amount, goal || byPlan ? currency : sum.currency)}`,
    lines: [line, goal?.accountId || byPlan?.account ? `Деньги перейдут на счёт «${(byPlan?.account ?? accountOf(data, goal.accountId)).name}».` : wait ? 'Деньги останутся на вашем счёте, в расходы не попадут.' : `${line ? 'Деньги останутся' : `Отмечу в плане «${byPlan?.name ?? ''}». Деньги останутся`} на вашем счёте, в расходы не попадут.`].filter(Boolean),
    submit: 'Отложить',
    needGoal: Boolean(wait), offerGoal: '',
    ...(goal?.accountId ? { offerAccount: from(goal.accountId, currency), not: goal.accountId, currency } : {}),
    build(current, x, newId) {
      const picked = goal ?? (wait ? current.goals.find((g) => g.id === x.offerGoal) : null);
      need(!wait || picked, 'Выберите цель.');
      const code = picked ? currencyFor(picked) : currency;
      need(!sum.currency || sum.currency === code, 'Валюта цели другая: пополните её в «Планах».');
      const label = `Отложено ${formatMoney(amount, code)}${picked ? `: «${picked.name}»` : ''}`;
      const planned = plan && saveTarget(current, plan);
      if (picked?.accountId) {
        const source = x.offerAccount || from(picked.accountId, code);
        need(accountOf(current, source), 'Нет второго счёта в этой валюте, чтобы переводить с него.');
        const operation = buildOperation(current, { ...operationDraft(current, null, today), type: 'transfer', date, amount: moneyInput(amount), currency: code, baseAuto: true, base: '', accountId: source, toAccountId: picked.accountId, categoryId: '', note: `Отложено: ${picked.name}`, ...(code === 'UAH' ? {} : { base: moneyInput(baseOf(current, amount, code)) }) }, null, newId());
        return { label, operation, edit: put('operations', operation) };
      }
      // Входит в «Откладывать каждый месяц» — засчитываем и там
      if (planned && ((picked && planned.goal?.id === picked.id) || !picked)) return { label, edit: putAside(current, amount, date, newId()) };
      return { label, edit: put('goals', addToGoal(picked, amount)) };
    },
  };
}

// null — обычная запись
export const parseOffer = (data, text, today) => parseAside(data, text, today) ?? parseSplit(data, text, today) ?? parseRepeat(data, text, today);
