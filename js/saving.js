// Карточки раздела «Планы»: откладывать каждый месяц, подушка безопасности, список покупок,
// дни без трат и сколько остаётся. Всё хранится в настройках, поэтому формат данных прежний.
import { addDays, dayOf, daysIn, isDate, monthOf, previousMonth } from './dates.js';
import { formatMoney, fromBase, moneyInput, toBase } from './money.js';
import { accountBalances, balance, inMonth, isInvest, rateOf, totals } from './stats.js';
import { FormError, accountChoices, accountOf, currencyOf, need, positive, put } from './edit.js';
import { isOn } from './features.js';
import { MARK, SAVE, WISH, putSetting, setting } from './settings.js';
import { baseOf } from './plans.js';
import { investedIn } from './invest.js';
import { quietDay, unknownDays } from './pause.js';

const raw = (data, id) => data.settings.find((s) => s.id === id)?.value ?? null;
const records = (data, prefix) => data.settings.filter((s) => s.id.startsWith(prefix)).map(({ id, value }) => ({ id, ...value }));
const pad = (n) => String(n).padStart(2, '0');

// --- Откладывать каждый месяц ---

export const savePlan = (data) => raw(data, SAVE);

// Куда откладываем. Счёт или цель могли удалить на другом устройстве — тогда просто отмечаем
export function saveTarget(data, plan) {
  const account = plan.toAccountId && accountOf(data, plan.toAccountId);
  if (account) return { account, name: account.name, currency: account.currency };
  const goal = plan.goalId && data.goals.find((g) => g.id === plan.goalId && !g.accountId);
  return goal ? { goal, name: goal.name, currency: currencyOf(goal) } : { name: 'накопления', currency: 'UAH' };
}

// Всё отложенное: отметки и переводы на выбранный счёт, в том числе загруженные из банка
export function deposits(data, plan) {
  const { account, currency } = saveTarget(data, plan);
  const marks = records(data, MARK).filter((m) => m.currency === currency).map((m) => ({ ...m, mark: true }));
  const arrived = (o) => (o.currency === currency ? o.amount : currency === 'UAH' ? o.base : o.toAmount);
  const moved = account ? data.operations.filter((o) => o.type === 'transfer' && o.toAccountId === account.id)
    .map((o) => ({ id: o.id, date: o.date, amount: arrived(o) })) : [];
  return [...marks, ...moved].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// День напоминания; срок — всегда конец месяца
export const saveDay = (plan, month) => `${month}-${pad(Math.min(plan.day, daysIn(month)))}`;
const sum = (list) => list.reduce((total, x) => total + x.amount, 0);

const lastDay = (month) => `${month}-${daysIn(month)}`;
// Планам без месяца начала: раньше декабря 2026-го такой карточки в приложении не было
const FIRST = '2026-12';
const LAST_DAYS = 5; // за сколько дней до конца месяца напоминаем об остатке

// Остаток месяца в гривне: доходы − расходы − вложенное − отложенное.
// period — месяц бюджета, если он начинается не с 1-го числа
export function monthRest(data, month, period = null) {
  const inside = (date) => (period ? date >= period.from && date <= period.to : monthOf(date) === month);
  const ops = data.operations.filter((o) => inside(o.date));
  const { income, expense } = totals(ops);
  const plan = savePlan(data);
  const box = plan && saveTarget(data, plan).account?.id;
  const moved = ops.filter((o) => o.type === 'transfer' && box && o.toAccountId === box);
  const saved = !isOn(data, 'save') ? 0 : moved.reduce((total, o) => total + o.base, 0)
    + records(data, MARK).filter((m) => inside(m.date))
      .reduce((total, m) => total + (m.currency === 'UAH' ? m.amount : toBase(m.amount, rateOf(data, m.currency) ?? 0)), 0);
  const invested = investedIn(data, ops.filter((o) => !moved.includes(o)));
  return { saved, invested, rest: income - expense - invested - saved };
}

const worthOf = (data, amount, currency) => (currency === 'UAH' ? amount : toBase(amount, rateOf(data, currency) ?? 0));

// Сколько денег на счетах уже отложено, за все месяцы: тратить их не предлагаем.
// Взяли из цели, закрыли её или сняли со счёта накоплений — отложенного стало меньше. Вложения и так не в остатке
export function setAside(data, end = null) {
  if (!isOn(data, 'save')) return 0;
  const early = (x) => !end || x.date <= end;
  const byGoal = new Map();
  for (const m of records(data, MARK).filter(early)) byGoal.set(m.goalId ?? null, (byGoal.get(m.goalId ?? null) ?? 0) + worthOf(data, m.amount, m.currency));
  let total = 0;
  for (const [id, amount] of byGoal) {
    const goal = id && data.goals.find((g) => g.id === id);
    total += !id || goal?.accountId ? amount : goal ? Math.min(amount, worthOf(data, goal.saved, currencyOf(goal))) : 0;
  }
  const plan = savePlan(data);
  const box = plan && saveTarget(data, plan).account;
  if (!box || isInvest(box)) return total;
  const operations = data.operations.filter(early);
  const came = operations.filter((o) => o.type === 'transfer' && o.toAccountId === box.id).reduce((s, o) => s + o.base, 0);
  return total + Math.min(came, worthOf(data, Math.max(0, accountBalances({ ...data, operations }).get(box.id)), box.currency));
}

// Деньги на счетах: отложенное лежит отдельно, как вложения. shown — что показать крупно в «Остатке»
export function purse(data) {
  const all = balance(data);
  const aside = Math.min(setAside(data), Math.max(0, all)); // часть отложенного могли уже потратить
  const free = all - aside;
  return { all, aside, free, shown: setting(data, 'aside').whole ? all : free };
}

// Сколько можно отложить за месяц: деньги, что были на счетах к его концу, без уже отложенного.
// Если с тех пор их потратили — не больше, чем есть сейчас. null — нет курса валюты
export function freeFor(data, month, today) {
  const plan = savePlan(data);
  const { account, currency } = saveTarget(data, plan);
  const from = account && accountOf(data, plan.accountId);
  const end = month < monthOf(today) ? lastDay(month) : today;
  const inCurrency = (sum) => {
    if (currency === 'UAH') return sum;
    const rate = rateOf(data, currency);
    return rate ? Math.sign(sum) * fromBase(Math.abs(sum), rate) : null;
  };
  const at = (date) => {
    const then = { ...data, operations: data.operations.filter((o) => !date || o.date <= date) };
    const aside = setAside(data, date);
    // Переводим с одного счёта — больше, чем на нём, не отложить
    if (from) return { have: accountBalances(then).get(from.id), aside: 0 };
    const have = inCurrency(balance(then));
    return have === null ? null : { have, aside: inCurrency(aside) };
  };
  // null — вместе с записями на будущее: траты, записанные заранее, тоже занимают деньги
  const all = [end, today, null].map(at);
  if (all.includes(null)) return { free: null };
  const [was] = all;
  const [before, ...rest] = all.map((x) => x.have - x.aside);
  const after = Math.min(...rest);
  return { free: Math.max(0, Math.min(before, after)), have: was.have, aside: was.aside, end, less: after < before };
}

export function saveState(data, today) {
  const plan = savePlan(data);
  if (!plan) return null;
  const target = saveTarget(data, plan);
  const list = deposits(data, plan).filter((x) => x.date <= today);
  const month = monthOf(today);
  const saved = sum(list.filter((x) => monthOf(x.date) === month));
  const left = Math.max(0, plan.amount - saved);
  const date = lastDay(month);
  const rest = freeFor(data, month, today).free;
  // Потратили больше, чем получили: отложенное сюда не входит
  const m = monthRest(data, month);
  const over = Math.max(0, -(m.rest + m.saved));
  // Просрочен только закончившийся месяц, в котором план уже был
  const past = previousMonth(month);
  const short = plan.amount - sum(list.filter((x) => monthOf(x.date) === past));
  const missed = past >= (plan.since ?? FIRST) && short > 0 ? { date: lastDay(past), left: short } : null;
  const ending = left > 0 && rest > 0 && daysIn(month) - dayOf(today) < LAST_DAYS;
  // Идущий месяц ряд не прерывает: он ещё не закончился
  const months = new Set(list.filter((x) => x.amount > 0).map((x) => monthOf(x.date)));
  let streak = 0;
  for (let m = months.has(month) ? month : previousMonth(month); months.has(m); m = previousMonth(m)) streak += 1;
  return { ...target, plan, list, saved, left, date, late: Boolean(missed), missed, rest, over, ending, streak, year: sum(list.filter((x) => x.date.slice(0, 4) === today.slice(0, 4))) };
}

export function saveDraft(data, today) {
  const plan = savePlan(data);
  const s = plan && saveState(data, today);
  return {
    amount: plan ? moneyInput(plan.amount) : '',
    day: String(plan?.day ?? 1),
    to: s?.account ? `a:${s.account.id}` : s?.goal ? `g:${s.goal.id}` : '',
    accountId: plan?.accountId ?? '',
  };
}

// Окно «Отложить из остатка». how — откуда взялась сумма: весь остаток, план или своя
export function putDraft(data, today) {
  const draft = { amount: '', date: today, how: 'own', agreed: '' };
  const s = saveState(data, today);
  if (!s) return draft;
  const planned = s.left > 0 && (s.rest === null || s.left <= s.rest);
  draft.how = planned ? 'plan' : s.left && s.rest > 0 ? 'rest' : 'own';
  fillPut(data, draft, today);
  return draft;
}
export function putChoices(data, draft, today) {
  const s = saveState(data, today);
  const month = monthOf(draft.date || today);
  const { free, ...why } = freeFor(data, month, today);
  return { rest: free, ...why, left: month === monthOf(today) ? s.left : month === monthOf(s.missed?.date ?? '') ? s.missed.left : s.plan.amount, currency: s.currency };
}
export function fillPut(data, draft, today) {
  const { rest, left } = putChoices(data, draft, today);
  if (draft.how === 'rest') draft.amount = rest > 0 ? moneyInput(rest) : '';
  if (draft.how === 'plan') draft.amount = left > 0 ? moneyInput(left) : '';
  draft.agreed = '';
}

// Больше остатка — только со второго нажатия, осознанно
export function buildPut(data, draft, id, today) {
  need(isDate(draft.date), 'Проверьте дату.');
  const amount = positive(draft.amount);
  const { rest, currency } = putChoices(data, draft, today);
  const agreed = `${amount}/${monthOf(draft.date)}`;
  if (rest !== null && amount > rest && draft.agreed !== agreed) {
    draft.agreed = agreed;
    throw new FormError(`Свободно только ${formatMoney(rest, currency)}. Чтобы всё равно отложить ${formatMoney(amount, currency)}, нажмите ещё раз.`);
  }
  return { amount, currency, edit: putAside(data, amount, draft.date, id) };
}

// Отметки в списке операций: в самих операциях их нет, остаток на счетах они не меняют
export const savedMarks = (data) => (isOn(data, 'save') ? records(data, MARK) : []).map((m) => ({
  id: m.id, mark: true, type: 'transfer', date: m.date, amount: m.amount, currency: m.currency, base: 0,
  accountId: null, toAccountId: null, categoryId: null, note: ['Отложено', data.goals.find((g) => g.id === m.goalId)?.name].filter(Boolean).join(': '),
}));
export const markOf = (data, id) => records(data, MARK).find((m) => m.id === id) ?? null;
export const saveCurrency = (data, draft) => (draft.to.startsWith('a:') ? accountOf(data, draft.to.slice(2))?.currency
  : draft.to ? currencyOf(data.goals.find((g) => g.id === draft.to.slice(2))) : 'UAH') ?? 'UAH';
// Откуда переводить: счета в той же валюте
export const saveSources = (data, draft) => accountChoices(data, draft.accountId)
  .filter((a) => a.id !== draft.to.slice(2) && a.currency === saveCurrency(data, draft));

export function buildSave(data, draft, today) {
  const plan = savePlan(data);
  const account = draft.to.startsWith('a:');
  const amount = positive(draft.amount, 'сколько откладывать');
  if (account) {
    need(saveSources(data, draft).length, 'Нет второго счёта в этой валюте, чтобы переводить с него.');
    need(saveSources(data, draft).some((a) => a.id === draft.accountId), 'Выберите, с какого счёта.');
  }
  return {
    amount, day: Number(draft.day),
    since: plan ? plan.since ?? FIRST : monthOf(today),
    accountId: account ? draft.accountId : null,
    toAccountId: account ? draft.to.slice(2) : null,
    goalId: draft.to.startsWith('g:') ? draft.to.slice(2) : null,
  };
}

// Отложить: на счёт — переводом, в остальных случаях отметкой; цель при этом растёт
export function putAside(data, amount, date, id) {
  const plan = savePlan(data);
  need(plan, 'Сначала задайте, сколько откладывать.');
  const { account, goal, currency } = saveTarget(data, plan);
  if (account) {
    const from = accountOf(data, plan.accountId);
    need(from && from.id !== account.id && from.currency === currency, 'Выберите, с какого счёта переводить.');
    return put('operations', { id, type: 'transfer', date, amount, currency, base: baseOf(data, amount, currency), accountId: from.id, categoryId: null, toAccountId: account.id, note: 'Откладываю каждый месяц' });
  }
  const mark = putSetting(`${MARK}${id}`, { date, amount, currency, goalId: goal?.id ?? null });
  return (current) => mark(goal ? put('goals', { ...goal, saved: goal.saved + amount })(current) : current);
}

export const removeMark = (mark) => (data) => ({
  ...data,
  settings: data.settings.filter((s) => s.id !== mark.id),
  goals: data.goals.map((g) => (g.id === mark.goalId ? { ...g, saved: Math.max(0, g.saved - mark.amount) } : g)),
});

// --- Подушка безопасности ---

// Обычный расход: среднее за три последних законченных месяца, где были траты
export function usualSpend(data, today) {
  const past = [];
  for (let m = previousMonth(monthOf(today)); past.length < 3; m = previousMonth(m)) past.push(totals(inMonth(data, m)).expense);
  const used = past.filter(Boolean);
  return used.length ? Math.round(used.reduce((a, b) => a + b, 0) / used.length) : null;
}

export function cushionState(data, today) {
  const plan = raw(data, 'cushion');
  if (!plan) return null;
  const left = accountBalances({ ...data, operations: data.operations.filter((o) => o.date <= today) });
  const have = data.accounts.filter((a) => plan.accounts.includes(a.id)).reduce((total, a) => {
    const value = Math.max(0, left.get(a.id) + (a.gain ?? 0));
    return total + (a.currency === 'UAH' ? value : toBase(value, rateOf(data, a.currency) ?? 0));
  }, 0);
  const spend = plan.spend ?? usualSpend(data, today);
  const target = spend ? spend * plan.months : null;
  return { ...plan, have, spend, byHand: plan.spend !== null, target, covers: spend ? Math.floor(have / spend * 10) / 10 : null, left: target === null ? null : Math.max(0, target - have) };
}

const KEEPING = /накоп|копил|сбереж|запас|резерв|подушк/i;
export function cushionDraft(data) {
  const plan = raw(data, 'cushion');
  return {
    months: String(plan?.months ?? 3),
    spend: plan?.spend ? moneyInput(plan.spend) : '',
    accounts: plan ? plan.accounts.filter((id) => accountOf(data, id)) : accountChoices(data).filter((a) => KEEPING.test(a.name)).map((a) => a.id),
  };
}
export function buildCushion(draft) {
  need(draft.accounts.length, 'Отметьте хотя бы один счёт.');
  return { months: Number(draft.months), spend: draft.spend.trim() ? positive(draft.spend, 'расход в месяц') : null, accounts: [...draft.accounts] };
}

// --- Хочу купить ---

export const WAITS = [['0', 'Не ждать'], ['7', 'Неделю'], ['30', '30 дней']];
export const wishesOf = (data) => records(data, WISH).sort((a, b) => (a.state !== 'open') - (b.state !== 'open') || (a.added < b.added ? 1 : -1));
export const wishReady = (wish) => addDays(wish.added, wish.wait);
export const wishDraft = (wish) => ({ name: wish?.name ?? '', amount: wish ? moneyInput(wish.amount) : '', wait: String(wish?.wait ?? 30) });
export function buildWish(draft, original, today) {
  const name = draft.name.trim();
  need(name, 'Укажите, что хотите купить.');
  const { id, ...kept } = original ?? {};
  return { added: today, state: 'open', ...kept, name, amount: positive(draft.amount, 'сколько это стоит'), wait: Number(draft.wait) };
}

// --- Дни без трат ---

export function quietState(data, today) {
  const dates = new Set(data.operations.filter((o) => o.type === 'expense' && !o.debt && o.date <= today).map((o) => o.date));
  const first = data.operations.map((o) => o.date).filter((d) => d <= today).sort()[0];
  if (!first) return null;
  // Дни до первой записи не считаем: про них ничего не известно
  const days = (month, last) => Array.from({ length: last }, (_, i) => `${month}-${pad(i + 1)}`);
  const lost = unknownDays(data, today);
  const quiet = (d) => d >= first && !dates.has(d) && !lost(d);
  const month = monthOf(today);
  const past = previousMonth(month);
  const yesterday = addDays(today, -1);
  // Сегодняшний день считаем, только если человек сам сказал, что трат не было
  const done = quietDay(data, today) === 'done';
  let streak = done ? 1 : 0;
  for (let d = yesterday; quiet(d); d = addDays(d, -1)) streak += 1;
  return {
    days: days(month, daysIn(month)).map((d) => (d > today || d < first ? 'none' : dates.has(d) ? 'spent' : d === today ? done ? 'quiet' : 'now' : lost(d) ? 'unknown' : 'quiet')),
    unknown: days(month, dayOf(today) - 1).filter(lost).length,
    count: days(month, dayOf(today) - 1).filter(quiet).length + (done ? 1 : 0),
    today: !dates.has(today),
    done,
    streak,
    before: monthOf(first) <= past ? days(past, daysIn(past)).filter(quiet).length : null,
  };
}

// --- Сколько остаётся ---

// Законченные месяцы с доходом: доход минус расход
export function restState(data, today) {
  const list = [];
  for (let m = previousMonth(monthOf(today)), i = 0; i < 6; m = previousMonth(m), i += 1) {
    const ops = inMonth(data, m);
    const { income, expense } = totals(ops);
    if (income) list.push({ month: m, income, invested: investedIn(data, ops), rest: income - expense, share: Math.round((income - expense) / income * 100) });
  }
  if (!list.length) return null;
  const [income, rest] = ['income', 'rest'].map((k) => list.reduce((total, x) => total + x[k], 0));
  return { list, average: Math.round(rest / list.length), share: Math.round(rest / income * 100) };
}

export const savingReminders = (data, today, last) => {
  const plan = savePlan(data);
  if (!plan) return [];
  const { left, name } = saveState(data, today);
  const months = [...new Set(Array.from({ length: 4 }, (_, i) => monthOf(addDays(`${monthOf(today)}-01`, i * 31))))];
  return months.filter((m) => m !== monthOf(today) || left > 0).map((m) => saveDay(plan, m)).filter((d) => d >= today && d <= last).map((date) => ({ date, name }));
};
