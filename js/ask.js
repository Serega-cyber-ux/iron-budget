// Вопрос в строке быстрого ввода: «сколько потратил на кофе» — ответ сразу, без отчётов и фильтров.
import { MONTHS, addDays, dayLabel, daysIn, monthOf, previousMonth, shortDay } from './dates.js';
import { allowance, room } from './budget.js';
import { formatMoney } from './money.js';
import { isOn } from './features.js';
import { debtTotals, goalState } from './plans.js';
import { goalPace, inMonthWords, untilSalary } from './pace.js';
import { SALARY } from './regular.js';
import { accountOf, currencyOf } from './edit.js';
import { same, split, takeAmount, wordsOf } from './quick.js';
import { accountBalances, categoryOf, isKind, worth } from './stats.js';
import { bigAnswer } from './big.js';
import { knowAnswer } from './know.js';
import { dueAnswer } from './due.js';
import { lookAnswer } from './lookup.js';
import { purse } from './saving.js';
import { spoken } from './spoken.js';
import { NAMED, takeRange, weekend } from './when.js';

const HOW = /^(сколько|скільки)$/;
const SPENT = /^(потрат|витрат|трачу|тратим|ушло|ушел|уходит|пішло|расход|витрач|стоил)/;
const EARNED = /^(заработ|получил|пришло|доход|зароб|отрима)/;
const LEFT = /^(осталось|остаток|залишилось|денег|грошей|баланс)$/;
const CAN = /^(можно|можна|могу|можу|можем)$/;
const DEBT = /^(должен|должна|должны|винен|винна|винні)$/;
const STOP = /^(а|ну|я|ми|мы|мне|мені|у|меня|мене|на|за|в|во|с|со|из|з|по|и|та|і|всего|вообще|уже|вже|денег|грошей|гривен|гривень|мой|моя|был|было|рублей|это|этот|этом|эту|этой|цей|цьому|цього|год|году|года|годом|рік|році|року|роком|месяцем|місяцем|месяц|месяце|месяца|місяць|місяці|місяця|время|час|весь|всё|все)$/;
const CAP = /^(лимит|лімит|ліміт)/;
const LAST = /^(прошл|минул)/;
const MEAN = /^(средн|середн)/;

const nameOf = (month, today) => `${MONTHS[month.slice(5) - 1]}${month.slice(0, 4) === today.slice(0, 4) ? '' : ` ${month.slice(0, 4)}`}`;
const inMonth = (month, today) => [nameOf(month, today), (d) => monthOf(d) === month];
const inYear = (year) => [`${year} год`, (d) => d.slice(0, 4) === year];

// Названный срок убираем из слов. Не назван — месяц и год сразу
function periods(words, today) {
  const cut = (rule) => { const i = words.findIndex((w) => rule.test(w.low)); return i < 0 ? null : words.splice(i, 1)[0]; };
  const has = (rule) => words.some((w) => rule.test(w.low));
  if (cut(/^(сегодня|сьогодні)$/)) return [['Сегодня', (d) => d === today]];
  if (cut(/^(вчера|вчора)$/)) return [['Вчера', (d) => d === addDays(today, -1)]];
  const range = takeRange(words, today);
  if (range) return [range];
  // «за последние 3 месяца», «за 30 дней»
  cut(/^(последн|останн)/);
  const many = words.findIndex((w, i) => /^\d{1,3}$/.test(w.low) && /^(месяц|місяц|дн|день|недел|тижн)/.test(words[i + 1]?.low ?? ''));
  if (many >= 0) {
    const [count, unit] = words.splice(many, 2);
    const n = Number(count.low);
    let start = addDays(today, 1 - n * (/^(недел|тижн)/.test(unit.low) ? 7 : 1));
    if (/^(месяц|місяц)/.test(unit.low)) {
      let month = monthOf(today);
      for (let i = 0; i < n; i += 1) month = previousMonth(month);
      start = addDays(`${month}-${String(Math.min(Number(today.slice(8)), daysIn(month))).padStart(2, '0')}`, 1);
    }
    return [[`С ${start.slice(0, 4) === today.slice(0, 4) ? shortDay(start) : dayLabel(start)}`, (d) => d >= start]];
  }
  const last = cut(LAST);
  if (cut(/^(выходн|вихідн|уикенд|уік)/)) return [weekend(today, last)];
  if (cut(/^(недел|тижд|тижн)/)) {
    const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7) - (last ? 7 : 0));
    const sunday = addDays(monday, 6);
    return [[`${shortDay(monday)} – ${shortDay(sunday)}`, (d) => d >= monday && d <= sunday]];
  }
  const named = words.findIndex((w) => NAMED.some((m) => m.test(w.low)));
  if (named >= 0) {
    const n = String(NAMED.findIndex((m) => m.test(words[named].low)) + 1).padStart(2, '0');
    const given = words.findIndex((w) => /^20\d{2}$/.test(w.low));
    const year = given >= 0 ? words[given].low : null;
    words.splice(named, 1);
    if (year) words.splice(words.findIndex((w) => w.low === year), 1);
    // Без года — ближайший такой месяц, который уже был
    const month = `${year ?? (`${today.slice(0, 4)}-${n}` <= monthOf(today) ? today.slice(0, 4) : Number(today.slice(0, 4)) - 1)}-${n}`;
    return [inMonth(month, today)];
  }
  if (has(/^(год|году|года|рік|році|року)$/)) return [inYear(String(Number(today.slice(0, 4)) - (last ? 1 : 0)))];
  const year = cut(/^20\d{2}$/);
  if (year) return [inYear(year.low)];
  if (has(/^(месяц|месяце|месяца|місяць|місяці|місяця)$/)) return [inMonth(last ? previousMonth(monthOf(today)) : monthOf(today), today)];
  if (has(/^(время|час)$/)) return [['За всё время', () => true]];
  return [inMonth(monthOf(today), today), inYear(today.slice(0, 4))];
}

// О чём вопрос: слова и категории, которые они называют
function topic(data, words, type) {
  const lows = words.flatMap((w) => wordsOf(w.low));
  const list = data.categories.filter((c) => c.type === type);
  const whole = lows.length ? list.find((c) => lows.every((x) => wordsOf(c.name).some((w) => same(w, x)))) : null;
  // «на еду и транспорт» — несколько категорий сразу
  const each = lows.map((x) => list.find((c) => wordsOf(c.name).some((w) => same(w, x))));
  const chosen = whole ? [whole] : lows.length && each.every(Boolean) ? [...new Set(each)] : [];
  return { lows, chosen };
}

// «на что трачу больше всего», «куда ушли деньги в ноябре»
const WHERE = /^(на (что|що)|куда|куди)\s/;
const MOST = /(больше всего|найбільше|уход|ушл|йде|йдуть|пішл|трач|трат|дел)/;
function mostOf(data, text, words, today) {
  const low = text.trim().toLowerCase();
  if (!WHERE.test(low) || !MOST.test(low)) return null;
  const [[label, inside]] = periods(words, today); // без срока — идущий месяц
  if (words.some((w) => /\d/.test(w.low))) return null;
  const sums = new Map();
  for (const o of data.operations) if (isKind(o, 'expense') && o.date <= today && inside(o.date)) sums.set(categoryOf(o), (sums.get(categoryOf(o)) ?? 0) + worth(o));
  const rows = data.categories.map((c) => [c.name, sums.get(c.id) ?? 0]).filter(([, sum]) => sum > 0).sort((a, b) => b[1] - a[1]);
  const all = rows.reduce((s, [, sum]) => s + sum, 0);
  return {
    kind: 'answer', title: `Больше всего: ${label}`, facts: rows.slice(0, 5).map(([name, sum]) => [name, formatMoney(sum)]),
    note: rows.length ? `Весь расход — ${formatMoney(all)}, на «${rows[0][0]}» ушло ${Math.round((rows[0][1] / all) * 100)}%.` : 'Расходов за это время нет.',
  };
}

// «сравни ноябрь и октябрь», «сравни этот месяц с прошлым», «сравни 2025 и 2026»
const COMPARE = /^(сравни|сравнить|порівняй|порівняти)$/;
const signed = (n) => (n ? `${n > 0 ? '+' : '−'}${formatMoney(Math.abs(n))}` : formatMoney(0));
function compare(data, words, today) {
  const year = today.slice(0, 4);
  const found = [];
  const rest = [];
  for (let i = 1; i < words.length; i += 1) {
    const { low } = words[i];
    const at = NAMED.findIndex((m) => m.test(low));
    if (at >= 0) {
      const n = String(at + 1).padStart(2, '0');
      const given = /^20\d{2}$/.test(words[i + 1]?.low ?? '') ? words[i += 1].low : null;
      found.push(`${given ?? (`${year}-${n}` <= monthOf(today) ? year : Number(year) - 1)}-${n}`);
    } else if (/^20\d{2}$/.test(low)) found.push(low);
    else if (!LAST.test(low) && !STOP.test(low) && !/^(нынешн|текущ|поточн)/.test(low)) rest.push(words[i]);
  }
  if (rest.some((w) => /^\d/.test(w.low))) return null;
  const yearly = found.length ? found.every((x) => x.length === 4) : words.some((w) => /^(год|рік|рок)/.test(w.low));
  if (found.some((x) => (x.length === 4) !== yearly)) return null;
  const now = yearly ? year : monthOf(today);
  const before = yearly ? String(Number(year) - 1) : previousMonth(now);
  const pair = [...new Set([...found, ...(found.length < 2 && words.some((w) => LAST.test(w.low)) ? [before] : [])])];
  for (const extra of [now, before]) if (pair.length < 2 && !pair.includes(extra)) pair.push(extra);
  const [a, b] = pair.slice(0, 2).sort();
  if (b > now) return null;
  // Идущий месяц или год сравниваем по сегодняшнее число
  const cut = (d) => b !== now || d.slice(b.length) <= today.slice(b.length);
  const { lows, chosen } = topic(data, rest, 'expense');
  const fits = (o) => !lows.length || (chosen.length ? chosen.some((c) => c.id === categoryOf(o)) : lows.every((x) => wordsOf(o.note).some((w) => same(w, x))));
  const ops = data.operations.filter((o) => isKind(o, 'expense') && o.date <= today && cut(o.date) && fits(o));
  const sum = (period, id) => ops.filter((o) => o.date.startsWith(period) && (!id || categoryOf(o) === id)).reduce((s, o) => s + worth(o), 0);
  const label = (x) => (yearly ? `${x} год` : nameOf(x, today));
  const changes = lows.length ? [] : data.categories.filter((c) => c.type === 'expense').map((c) => [c.name, sum(b, c.id) - sum(a, c.id)]).filter(([, d]) => d).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 3);
  const about = chosen.map((c) => c.name).join(', ') || rest.map((w) => w.raw).join(' ');
  const title = `${label(a)} и ${label(b).toLowerCase()}`;
  const first = data.operations.map((o) => o.date).sort()[0];
  return {
    kind: 'answer',
    title: about ? `${about}: ${title.toLowerCase()}` : title,
    facts: [[label(a), formatMoney(sum(a))], [label(b), formatMoney(sum(b))], ['Разница', signed(sum(b) - sum(a))], ...changes.map(([name, d]) => [name, signed(d)])],
    note: [
      !ops.some((o) => o.date.startsWith(a) || o.date.startsWith(b)) ? 'Записей нет.' : '',
      b === now ? (yearly ? `${b} год ещё идёт, поэтому оба года — по ${shortDay(today)}.` : `${label(b)} ещё идёт, поэтому оба месяца — по ${Number(today.slice(8))}-е число.`) : '',
      first && first.slice(0, a.length) >= a && first !== `${a}${yearly ? '-01' : ''}-01` ? `Записи начались ${dayLabel(first)}, раньше сравнивать не с чем.` : '',
    ].filter(Boolean).join(' '),
  };
}

const WHEN = /^(когда|коли)$/;
const SAVE = /^(накоп|собер|соберу|зберу|хватит|вистач|скоп)/;
const ASIDE = /^(до|к|ко|ещё|еще|ще|осталось|остаток|залишилось|денег|грошей|баланс|копить|собрать|зібрати|цел[ьи]|цілі|ціль|дней|днів|счете|счету|рахунку|конца|кінця)$/;

function salaryAnswer(data, today) {
  const s = untilSalary(data, today);
  if (!s) return { kind: 'answer', title: 'До зарплаты', facts: [], note: 'Не знаю, когда зарплата. Запишите её два месяца подряд или добавьте в «Планах» регулярный платёж с видом «Доход».' };
  const a = isOn(data, 'budget') ? allowance(data, today) : null;
  const less = (n) => `−${formatMoney(n)}`;
  return {
    kind: 'answer', title: `До зарплаты ${s.days} ${s.days % 10 === 1 && s.days % 100 !== 11 ? 'день' : s.days % 10 >= 2 && s.days % 10 <= 4 && (s.days % 100 < 12 || s.days % 100 > 14) ? 'дня' : 'дней'}`,
    facts: [
      ['Можно потратить', formatMoney(Math.max(0, s.free))], ['Это в день', formatMoney(s.perDay)],
      ...(s.bills ? [['Платежи до зарплаты', less(s.bills)]] : []), ...(s.aside ? [['Отложено на цели', less(s.aside)]] : []),
      ...(a ? [['По лимиту сегодня', formatMoney(a.today)]] : []),
    ],
    note: `${s.free < 0 ? `⚠ Не хватает ${formatMoney(-s.free)}. ` : ''}Зарплата — ${shortDay(s.date)}.${s.bills || s.aside ? ' Платежи и отложенное уже вычтены.' : ''}`,
  };
}

// Цель, о которой спросили; when — вопрос «когда накоплю»
function goalAnswer(data, words, today, when = false) {
  const lows = words.filter((w) => !STOP.test(w.low) && !ASIDE.test(w.low) && !SAVE.test(w.low)).flatMap((w) => wordsOf(w.low));
  const goal = lows.length ? data.goals.find((g) => lows.every((x) => wordsOf(g.name).some((w) => same(w, x)))) : when && data.goals.length === 1 ? data.goals[0] : null;
  if (!goal) return when ? { kind: 'answer', title: 'Когда накопите', facts: [], note: lows.length ? `Цели «${lows.join(' ')}» нет. Добавьте её в «Планах».` : data.goals.length ? 'Назовите цель, например: «когда накоплю на отпуск».' : 'Целей ещё нет. Добавьте первую в «Планах».' } : null;
  const s = goalState(data, goal, today);
  const sum = (n) => formatMoney(n, s.currency);
  const pace = goalPace(data, goal, today);
  return {
    kind: 'answer', title: `Цель «${goal.name}»`,
    facts: [
      ['Осталось накопить', sum(s.left)], ['Уже есть', `${sum(s.saved)} из ${sum(goal.target)}`],
      ...(pace ? [['Такими темпами', nameOf(pace.month, '').toLowerCase()]] : []), ...(s.perMonth ? [['Чтобы успеть, в месяц', sum(s.perMonth)]] : []),
    ],
    note: !s.left ? 'Вся сумма накоплена!' : pace ? `В среднем вы откладываете ${sum(pace.perMonth)} в месяц, значит, накопите ${inMonthWords(pace.month)}.${pace.late ? ' Это позже срока.' : ''}` : 'Отложите хотя бы раз, и я скажу, когда накопится вся сумма.',
  };
}

// «Сколько осталось»: на цель, по лимиту, на счёте — или всего денег
function leftAnswer(data, words, today) {
  const kind = 'answer';
  const cap = words.some((w) => CAP.test(w.low));
  if (cap && !isOn(data, 'budget')) return { kind, title: 'Лимит на месяц', facts: [], note: '«Бюджет» выключен. Включите его в «Ещё» → «Функции приложения».' };
  const goal = !cap && isOn(data, 'goals') && goalAnswer(data, words, today);
  if (goal) return goal;
  const now = { ...data, operations: data.operations.filter((o) => o.date <= today) };
  const rest = words.filter((w) => !STOP.test(w.low) && !ASIDE.test(w.low) && !SAVE.test(w.low) && !(cap && (CAP.test(w.low) || LEFT.test(w.low) || SPENT.test(w.low) || /^(какой|який|от|від|до|мой)$/.test(w.low))));
  const lows = rest.flatMap((w) => wordsOf(w.low));
  const fits = (name) => lows.length > 0 && lows.every((x) => wordsOf(name).some((w) => same(w, x)));
  const budget = isOn(data, 'budget') && room(data, today);
  const limit = budget && budget.list.find((x) => fits(x.category.name));
  if (limit) return { kind, title: `Лимит «${limit.category.name}»`, facts: [['Осталось', formatMoney(limit.left)], ['Потрачено', `${formatMoney(limit.spent)} из ${formatMoney(limit.limit ?? limit.category.limit)}`]], note: '' };
  if (cap) {
    const title = 'Лимит на месяц';
    if (rest.length) {
      const named = data.categories.find((c) => !c.archived && c.type === 'expense' && fits(c.name))?.name;
      return { kind, title, facts: [], note: named ? `У категории «${named}» лимита нет. Задать: «лимит ${named.toLowerCase()} 5000».` : `Категории «${rest.map((w) => w.raw).join(' ')}» нет.` };
    }
    const { total } = budget;
    return total ? { kind, title, facts: [['Осталось', formatMoney(total.left)], ['Потрачено', `${formatMoney(total.limit - total.left)} из ${formatMoney(total.limit)}`]], note: '' }
      : { kind, title, facts: [], note: 'Лимитов пока нет. Задать: «лимит 20000» или «лимит на еду 5000».' };
  }
  const account = data.accounts.find((a) => !a.archived && fits(a.name));
  if (account) return { kind, title: account.name, facts: [['Сейчас', formatMoney(accountBalances(now).get(account.id), currencyOf(accountOf(data, account.id)))]], note: '' };
  const { all, aside, free } = purse(now);
  return { kind, title: 'Остаток', facts: aside ? [['Свободно', formatMoney(free)], ['Отложено', formatMoney(aside)], ['Всего на счетах', formatMoney(all)]] : [['Сейчас', formatMoney(all)]], note: rest.length ? `Цели, лимита или счёта «${rest.map((w) => w.raw).join(' ')}» нет, поэтому показываю все деньги.` : '' };
}

// Похоже на вопрос, но ответа нет: честно говорим, а не открываем пустую форму траты
const QUESTION = /^(сколько|скільки|какой|какая|какое|какие|який|яка|яке|які|когда|коли|где|де|почему|чому|зачем|навіщо|как|як|что|що|кто|хто|чи|можно|можна|хватит|вистачить|куда|куди)$/;
export function unclear(data, text, today) {
  const words = spoken(split(text));
  const asked = /\?\s*$/.test(text);
  if (!words.length || (!QUESTION.test(words[0].low) && (!asked || takeAmount(words))) || (!asked && takeAmount(words))) return null;
  return { kind: 'answer', title: 'Не понял вопрос', facts: [], help: true, note: `Ничего не записал. Спросите иначе, например: «сколько потратил на еду» или «хватит ли денег до конца месяца».` };
}

// null — это не вопрос. Иначе { title, facts: [[что, сколько]], note, filter }
export function parseAsk(data, text, today) {
  const words = split(text);
  if (COMPARE.test(words[0]?.low ?? '')) return compare(data, words, today);
  const due = dueAnswer(data, [...words], today);
  if (due) return due;
  const most = mostOf(data, text, [...words], today);
  if (most) return most;
  const big = bigAnswer(data, words, today, { periods, topic, SPENT, STOP, same, wordsOf });
  if (big) return big;
  const look = lookAnswer(data, words, today, { periods, topic, SPENT, EARNED, STOP, same, wordsOf });
  if (look) {
    // «покажи остаток» — это вопрос, а не поиск
    const rest = look.facts.length ? [] : words.slice(1).map((w) => w.raw);
    const other = rest.length && /^(покажи|покажіть)$/.test(words[0].low) && (parseAsk(data, `сколько ${rest.join(' ')}`, today) ?? (/^(долг|борг)/.test(words[1].low) ? parseAsk(data, 'кто должен', today) : null));
    return other || look;
  }
  const known = knowAnswer(data, words, today, { topic, SPENT, STOP, MEAN, LAST, same, wordsOf });
  if (known) return known;
  if (words.some((w) => /^(хватит|вистачить)$/.test(w.low)) && words.some((w) => SALARY.test(w.low))) return salaryAnswer(data, today);
  if (WHEN.test(words[0]?.low ?? '')) {
    if (words.slice(1).every((w) => SALARY.test(w.low) || STOP.test(w.low)) && words.some((w) => SALARY.test(w.low))) return salaryAnswer(data, today);
    return words.some((w) => SAVE.test(w.low)) && isOn(data, 'goals') ? goalAnswer(data, words.slice(1), today, true) : null;
  }
  // «какой остаток», «кто мне должен» — то же, что «сколько…»
  const like = /^(какой|який)$/.test(words[0]?.low ?? '') ? new RegExp(`${LEFT.source}|${CAP.source}`) : /^(кто|хто|кому)$/.test(words[0]?.low ?? '') ? DEBT : null;
  const at = like && words.some((w) => like.test(w.low)) ? 0 : words.findIndex((w) => HOW.test(w.low));
  if (at < 0 || at > 1) return null;
  words.splice(at, 1);
  const has = (rule) => words.some((w) => rule.test(w.low));
  const kind = 'answer';
  // «потратил до зарплаты» — о прошлом, «потратить до зарплаты» — о будущем
  if (words.some((w, i) => SALARY.test(w.low) && words[i - 1]?.low === 'до') && !words.some((w) => SPENT.test(w.low) && !/т[ьи]$/.test(w.low))) return salaryAnswer(data, today);
  if (has(CAP)) return leftAnswer(data, words, today);
  if (has(CAN)) {
    const a = isOn(data, 'budget') && allowance(data, today);
    return a ? { kind, title: 'Можно потратить', facts: [['Сегодня', formatMoney(a.today)], ...(a.next === null ? [] : [['Дальше в день', formatMoney(a.next)]])], note: '' }
      : { kind, title: 'Сколько можно потратить', facts: [], note: 'Задайте лимит на месяц в «Бюджете», и я посчитаю сумму на день. Или спросите «сколько могу потратить до зарплаты».' };
  }
  if (has(DEBT) && isOn(data, 'debts')) {
    const { owe, owed } = debtTotals(data);
    return { kind, title: 'Долги', facts: [['Вам должны', formatMoney(owed)], ['Вы должны', formatMoney(owe)]], note: '' };
  }
  const type = has(EARNED) ? 'income' : 'expense';
  if (!has(EARNED) && !has(SPENT)) return has(LEFT) ? leftAnswer(data, words, today) : null;

  const about = words.filter((w) => !SPENT.test(w.low) && !EARNED.test(w.low));
  // «сколько трачу в месяц» — это про обычный месяц
  const usual = about.length < words.length && words.some((w) => /^(трачу|тратим|уходит|витрачаю|витрачаємо)$/.test(w.low)) && words.some((w) => /^(месяц|місяць)$/.test(w.low)) && !words.some((w) => LAST.test(w.low) || /^(этот|цей)$/.test(w.low) || /\d/.test(w.low));
  const mean = usual ? about.findIndex((w) => /^(месяц|місяць)$/.test(w.low)) : about.findIndex((w) => MEAN.test(w.low));
  if (mean >= 0) about.splice(mean, 1);
  const when = mean >= 0 ? [] : periods(about, today);
  const what = about.filter((w) => !STOP.test(w.low));
  const { lows, chosen } = topic(data, what, type);
  const category = chosen.length > 0;
  const fits = (o) => !lows.length || (category ? chosen.some((c) => c.id === categoryOf(o)) : lows.every((x) => wordsOf(o.note).some((w) => same(w, x))));
  const ops = data.operations.filter((o) => isKind(o, type) && o.date <= today && fits(o));
  const named = what.map((w) => w.raw).join(' ');
  const sum = (some) => some.reduce((s, o) => s + worth(o), 0);
  const title = [type === 'income' ? 'Доход' : 'Расход', chosen.map((c) => c.name).join(', ') || named].filter(Boolean).join(': ');
  if (mean >= 0) {
    // Только целые месяцы: первый мог начаться с середины, нынешний ещё идёт. Не больше года
    const first = data.operations.map((o) => o.date).sort()[0];
    const full = [];
    for (let m = previousMonth(monthOf(today)); first && full.length < 12 && (m > monthOf(first) || `${m}-01` === first); m = previousMonth(m)) full.push(m);
    return full.length ? { kind, title, facts: [['В среднем за месяц', formatMoney(Math.round(sum(ops.filter((o) => full.includes(monthOf(o.date)))) / full.length))]], note: `Целых месяцев с записями: ${full.length}.` }
      : { kind, title, facts: [], note: 'Среднее появится, когда закончится первый целый месяц с записями.' };
  }
  const within = ops.filter((o) => when.some(([, inside]) => inside(o.date)));
  return {
    kind,
    title,
    facts: when.map(([label, inside]) => [label, formatMoney(sum(ops.filter((o) => inside(o.date))))]),
    note: !within.length ? (named && !category ? `Записей со словом «${named}» нет.` : 'Записей нет.') : `Записей: ${within.length}.${lows.length && !category ? ' Искал по комментариям.' : ''}`,
    ...(within.length && chosen.length < 2 ? { filter: { type, ...(when.length === 1 ? { period: 'dates', dates: { label: when[0][0], inside: (d) => d <= today && when[0][1](d) } } : { period: 'all' }), ...(category ? { categoryId: chosen[0].id } : { text: named }) } } : {}),
  };
}
