// Строка, из которой получается сразу несколько записей: «такси 200 пополам с Олегом»,
// «netflix 349 каждый месяц», «отложил на отпуск 2000». Сам ничего не записывает:
// возвращает, что именно будет записано, и build — его запускают по кнопке.
import { addDays, dayLabel, dayOf, daysIn, monthOf, nextDate, shortDay } from './dates.js';
import { accountChoices, accountOf, buildOperation, categoryChoices, currencyOf, need, operationDraft, put } from './edit.js';
import { isOn } from './features.js';
import { formatMoney, moneyInput, parseMoney } from './money.js';
import { addToGoal, baseOf, buildDebt, buildLoan, buildPayment, goalState, recordPayment } from './plans.js';
import { parseQuick, same, split, takeAccounts, takeAmount, takeDate, wordsOf } from './quick.js';
import { putAside, saveTarget, savePlan } from './saving.js';
import { mainAccount } from './settings.js';
import { share, takePercent } from './reckon.js';
import { parseCap } from './cap.js';
import { parseCommand } from './command.js';
import { parseFix } from './fix.js';
import { parseSetup } from './setup.js';
import { takeComing } from './when.js';
import { spoken } from './spoken.js';
import { isInvest } from './stats.js';

const upper = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const joinRaw = (words) => words.map((w) => (w.end ? `${w.raw},` : w.raw)).join(' ');
const categoryName = (data, id) => data.categories.find((c) => c.id === id)?.name;

// Общее для покупки пополам и платежа: остальная строка — обычная трата
function purchase(data, words, today, several = false) {
  const draft = parseQuick(data, joinRaw(words), today);
  if (!draft?.amount || !['expense', 'income'].includes(draft.type) || (draft.several && !several)) return null;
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

// На скольких делим: «пополам», «на троих». Слова убирает; 0 — не делим
function takeCrowd(words) {
  let people = 0;
  const half = words.findIndex((w) => HALF.test(w.low));
  if (half >= 0) { people = 2; words.splice(half, 1); }
  const crowd = words.findIndex((w, i) => words[i - 1]?.low === 'на' && CROWD.some(([rule]) => rule.test(w.low)));
  if (crowd >= 0) { people = CROWD.find(([rule]) => rule.test(words[crowd].low))[1]; words.splice(crowd - 1, 2); }
  return people;
}

// Имена после «с»: «с Олегом и Петей». «С карты» — это счёт
function takeNames(data, words) {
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
  return names;
}

function parseSplit(data, text, today) {
  if (!isOn(data, 'debts')) return null;
  const words = split(text);
  let people = takeCrowd(words);
  if (!people) return null;
  const names = takeNames(data, words);
  const draft = purchase(data, words, today);
  if (!draft || draft.type !== 'expense') return null;
  people = Math.max(people, names.length + 1);
  const total = parseMoney(draft.amount);
  const part = Math.floor(total / people);
  if (!part) return null;
  const friends = names.map((raw) => {
    const known = data.debts.find((d) => wordsOf(d.name).some((x) => wordsOf(raw).some((y) => same(x, y))));
    return { name: known?.name ?? whoIs(raw), amount: part };
  });
  // Имя назвали не всем: остальное — одной записью
  const others = part * (people - 1 - names.length);
  const own = total - part * (people - 1); // лишняя копейка — своя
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

// --- Заплатили за меня ---

const PAID = /^(заплатил|заплатила|оплатил|оплатила|заплатив|сплатив|сплатила)$/;
const RELATIVE = /^(мама|папа|мать|отец|жена|муж|брат|сестра|друг|подруга|дедушка|бабушка|дядя|тетя|сын|дочь|дочка|теща|тесть|свекровь|коллега|начальник|тато|батько|дружина|чоловік|донька|бабуся|дідусь|тітка|дядько|син)$/;
const NAMES = /^(аня|ася|инна|лиля|лариса|нина|надя|надежда|людмила|галина|серега|арина|александр|алексей|алина|алиса|алла|анастасия|андрей|анна|антон|артем|богдан|борис|вадим|валентин|валерий|валя|ваня|василий|вася|вера|вика|виктор|виктория|виталий|виталик|влад|владимир|вова|галя|глеб|григорий|даша|денис|дима|дмитрий|ева|евгений|екатерина|елена|женя|зоя|иван|игорь|илья|ира|ирина|катя|кирилл|коля|костя|кристина|ксюша|лена|леша|люба|люда|максим|макс|марина|мария|марк|маша|миша|михаил|назар|наташа|настя|никита|николай|оксана|олег|олена|олеся|ольга|оля|павел|паша|петя|петр|полина|рома|роман|рита|руслан|саша|светлана|света|сергей|сережа|слава|соня|софия|стас|степан|таня|тарас|татьяна|тимур|толя|федор|юлия|юля|юра|юрий|яна|ярослав|андрій|олексій|сергій|дмитро|микола|михайло|олександр|володимир|ігор|ілля|павло|петро|віктор|віка|іван|ірина|іра|юлія|євген)$/;

// «такси 200 Олег заплатил»: трата моя, а денег с моего счёта не ушло — я должен Олегу
function parsePaid(data, text, today) {
  if (!isOn(data, 'debts')) return null;
  const words = split(text);
  const at = words.findIndex((w) => PAID.test(w.low));
  if (at < 0 || words.some((w) => /^(я|мы|ми)$/.test(w.low))) return null;
  const me = words.findIndex((w, i) => /^(меня|мене|нас)$/.test(w.low) && words[i - 1]?.low === 'за');
  const known = (w) => data.debts.some((d) => wordsOf(d.name).includes(w.low));
  const person = (w) => Boolean(w) && (RELATIVE.test(w.low) || NAMES.test(w.low) || known(w));
  const some = (w) => Boolean(w) && /^\p{L}{2,}$/u.test(w.low) && !/^(за|на|в|во|с|со|по|и|та|уже|вже)$/.test(w.low);
  const [before, after] = [words[at - 1], words[at + 1]];
  // «Интернет оплатил 250»: слово с большой буквы в начале строки ещё не имя
  const who = [before, after].find(person) ?? (me >= 0 && some(before) ? before : me >= 0 && some(after) && !/[уюе]$/.test(after.low) ? after
    : at > 1 && some(before) && /^\p{Lu}\p{Ll}/u.test(before.raw) ? before : null);
  if (!who) return null;
  const gone = new Set([who, words[at], ...(me >= 0 ? [words[me - 1], words[me]] : [])]);
  const rest = words.filter((w) => !gone.has(w));
  const people = takeCrowd(rest);
  if (people) takeNames(data, rest);
  const draft = purchase(data, rest, today);
  if (!draft || draft.type !== 'expense') return null;
  const lows = (s) => wordsOf(s).filter((w) => !/^\d/.test(w)).join(' ');
  if (data.operations.some((o) => !o.debt && o.note && lows(o.note) === lows(text))) return null; // раньше записывал тратой
  const total = parseMoney(draft.amount);
  const own = people ? total - Math.floor(total / people) * (people - 1) : total;
  const name = data.debts.find((d) => wordsOf(d.name).includes(who.low))?.name ?? upper(who.raw);
  const sum = formatMoney(own, draft.currency);
  return {
    kind: 'paid',
    title: `${name}: вы должны ${sum}`,
    lines: [
      ...(people ? [`${formatMoney(total, draft.currency)} на ${people}, ваша часть — ${sum}.`] : []),
      `Расход ${sum}${draft.categoryId ? `, категория «${categoryName(data, draft.categoryId)}»` : ''}.`,
      'Остаток на счетах не изменится, пока не вернёте долг.',
    ],
    submit: 'Записать', draft, type: 'expense',
    needCategory: !draft.categoryId, offerCategory: '',
    build(current, x, newId) {
      const base = chosen(current, { ...x, offerAccount: draft.accountId }, 'expense');
      const operation = buildOperation(current, { ...base, amount: moneyInput(own) }, null, newId());
      const debt = buildDebt({ direction: 'owe', name, amount: moneyInput(own), date: '', note: base.note, currency: base.currency }, null, newId());
      const { edit } = buildLoan(current, { accountId: base.accountId }, debt, newId(), base.date);
      return { label: `Записано: расход ${sum}, долг — ${name}`, operation, edit: (d) => put('operations', operation)(edit(d)) };
    },
  };
}

// --- Рассрочка ---

const PARTS = /(^|\s)(?:(?:купил[аи]?|взял[аи]?|оплата|покупка)\s+)?(?:в\s+)?(рассрочк[аиуе]|розстрочк[аиуі]|частями|частинами)(?=[\s,.]|$)/i;
const COUNT = /(^|\s)(?:(?:на|в)\s+)?(\d{1,2})\s+(месяц[а-я]*|мес\.?|плат[её]ж[а-я]*|част[а-я]+|раза?|місяц[а-яіїє]*|платеж[а-яіїє]*|частин[а-яіїє]*)(?=[\s,.]|$)/i;
const BOUGHT = /(^|\s)(купил[аи]?|взял[аи]?|купив|взяв)(?=\s)/i;

function parseParts(data, text, today) {
  if (!isOn(data, 'payments') || !PARTS.test(text)) return null;
  let line = text.replace(PARTS, ' ').replace(BOUGHT, ' ');
  const given = COUNT.exec(line);
  if (given) line = line.replace(COUNT, ' ');
  // «по 2000 на 6 месяцев» — назван один платёж, а не вся цена
  const each = /(^|\s)по\s+(?=[\d$€₴])/i.test(line);
  if (each) line = line.replace(/(^|\s)по\s+(?=[\d$€₴])/i, ' ');
  const draft = purchase(data, split(line), today, true); // «iphone 15 pro 45000»: сумму видно на карточке
  if (!draft || draft.type !== 'expense') return null;
  const { currency } = draft;
  const price = parseMoney(draft.amount);
  const name = upper(draft.note) || categoryName(data, draft.categoryId) || 'Рассрочка';
  const count = given ? Number(given[2]) : null;
  if (count !== null && (count < 2 || count > 60)) return null;
  const one = (n) => (each ? price : Math.round(price / n));
  const later = nextDate(draft.date, 'month', dayOf(draft.date));
  const many = (n) => `${n} ${n >= 2 && n <= 4 || (n > 20 && n % 10 >= 2 && n % 10 <= 4) ? 'платежа' : n > 20 && n % 10 === 1 ? 'платёж' : 'платежей'}`;
  return {
    kind: 'parts',
    title: count ? `${name}, ${formatMoney(one(count) * count, currency)} в рассрочку` : name === 'Рассрочка' ? name : `${name} в рассрочку`,
    lines: [
      count ? `${many(count)} по ${formatMoney(one(count), currency)}, раз в месяц.` : `${formatMoney(price, currency)} поделю поровну, раз в месяц.`,
      'Каждый платёж попадёт в расходы своего месяца.',
    ],
    submit: 'Записать', draft, type: 'expense',
    needCategory: !draft.categoryId, offerCategory: '',
    needTimes: !count, offerTimes: '',
    offerAccount: draft.accountId,
    offerFirst: 'now', firsts: [['now', draft.date === today ? 'Сегодня' : shortDay(draft.date)], ['later', `Через месяц, ${shortDay(later)}`]],
    build(current, x, newId) {
      const n = count ?? Number((x.offerTimes ?? '').trim());
      need(Number.isInteger(n) && n >= 2 && n <= 60, 'На сколько платежей? Число от 2 до 60.');
      const base = chosen(current, x, 'expense');
      const amount = one(n);
      need(amount > 0, 'Слишком маленькая сумма для рассрочки.');
      const first = x.offerFirst === 'later' ? later : draft.date;
      const payment = { archived: false, id: newId(), type: 'expense', name, amount, accountId: base.accountId, categoryId: base.categoryId, every: 'month', next: first, day: dayOf(draft.date), times: n, ...(currency === 'UAH' ? {} : { currency }) };
      const label = `«${name}»: ${many(n)} по ${formatMoney(amount, currency)}`;
      if (x.offerFirst === 'later') return { label, edit: put('payments', payment) };
      const { operation, edit } = recordPayment(payment, today, newId(), current);
      return { label, operation, edit };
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
  const old = data.payments.find((p) => !p.archived && p.every !== 'once' && !p.times && plain(p.name) === plain(name) && p.type === type && currencyOf(p) === currency) ?? null;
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
const SMALL = /^(от|від|на|в|во|для|к|до|с|со|з|из|із|у|цель|ціль|копилку|копилка|скарбничку|денег|деньги|грошей|гроші)$/;

// От чего считать процент: { amount, currency, date }. Слова убирает
const INCOME = /^(зарплат|зп$|аванс|доход|дохід|доход|преми|премі|стипенд|заработ|заробіт|пенси|пенсі)/;
function takeIncome(data, words, today) {
  const from = words.findIndex((w) => /^(от|від|с|з|із)$/.test(w.low));
  const next = words[from + 1];
  if (from >= 0 && /^\d/.test(next?.low ?? '')) {
    const part = words.splice(from + 1);
    const sum = takeAmount(part);
    words.splice(from, 1, ...part);
    return sum && !sum.several ? { amount: sum.minor, currency: sum.currency ?? 'UAH' } : null;
  }
  const at = words.findIndex((w) => INCOME.test(w.low));
  const [named] = at >= 0 ? words.splice(at, 1) : [];
  const any = !named || /^(дох|зар[ао]б)/.test(named.low);
  const word = named?.low === 'зп' ? 'зарплата' : named?.low;
  const fits = (o) => any || [...wordsOf(o.note), ...wordsOf(categoryName(data, o.categoryId) ?? '')].some((w) => same(w, word));
  const list = data.operations.filter((o) => o.type === 'income' && !o.debt && !o.refund && o.amount && o.date <= today && o.date >= addDays(today, -45) && fits(o));
  return list.length ? list.reduce((a, b) => (b.date >= a.date ? b : a)) : null;
}

function parseAside(data, text, today) {
  const words = spoken(split(text));
  const at = words.findIndex((w) => DONE.test(w.low));
  if (at < 0) return null;
  words.splice(at, 1);
  const date = takeDate(words, today);
  // «10% от зарплаты», «10% от 5000», просто «10%» — от последнего дохода
  const percent = takePercent(words, true);
  const income = percent ? takeIncome(data, words, today) : null;
  if (percent && !income) return { kind: 'answer', title: `Отложить ${percent.text}`, facts: [], note: 'Не нашёл такой доход за последние 45 дней. Запишите его или назовите сумму: «отложил 10% от 40000».' };
  const sum = percent ? { minor: share(income.amount, percent.value), currency: income.currency } : takeAmount(words);
  const counted = percent ? `Это ${percent.text} от ${formatMoney(income.amount, income.currency)}${income.date ? `, доход за ${shortDay(income.date)}` : ''}.` : '';
  if (!sum?.minor || sum.several || words.some((w) => /^\d/.test(w.low))) return null;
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
      lines: [counted, `Отложить — это не потратить, поэтому в расходы не записываю. Создайте цель, и ${formatMoney(amount, sum.currency)} сразу попадут в неё.`].filter(Boolean),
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
    lines: [counted, line, goal?.accountId || byPlan?.account ? `Деньги перейдут на счёт «${(byPlan?.account ?? accountOf(data, goal.accountId)).name}».` : wait ? 'Деньги останутся на вашем счёте, в расходы не попадут.' : `${line ? 'Деньги останутся' : `Отмечу в плане «${byPlan?.name ?? ''}». Деньги останутся`} на вашем счёте, в расходы не попадут.`].filter(Boolean),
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
        const operation = moveOperation(current, { date, amount, currency: code, from: source, to: picked.accountId, note: `Отложено: ${picked.name}` }, newId(), today);
        return { label, operation, edit: put('operations', operation) };
      }
      // Входит в «Откладывать каждый месяц» — засчитываем и там
      if (planned && ((picked && planned.goal?.id === picked.id) || !picked)) return { label, edit: putAside(current, amount, date, newId()) };
      return { label, edit: put('goals', addToGoal(picked, amount, date)) };
    },
  };
}

// --- Взял из цели ---

const TOOK = /^(взял|взяла|взяв|снял|сняла|зняв|зняла|забрал|забрала|забрав|вынул|вынула)$/;

function parseTake(data, text, today) {
  if (!isOn(data, 'goals')) return null;
  const words = spoken(split(text));
  if (!TOOK.test(words[0]?.low ?? '')) return null;
  words.shift();
  const from = words.findIndex((w) => /^(с|со|из|з|із|зі)$/.test(w.low));
  if (from < 0) return null;
  const date = takeDate(words, today);
  const sum = takeAmount(words);
  const lows = words.filter((w) => !SMALL.test(w.low) && !/^цел[ьи]$/.test(w.low)).flatMap((w) => wordsOf(w.low));
  if (!sum || sum.several || !lows.length || takeAccounts(accountChoices(data), words.map((w) => ({ ...w })), 0, false).from) return null;
  const goal = data.goals.find((g) => (!g.accountId || accountOf(data, g.accountId)) && lows.every((x) => wordsOf(g.name).some((w) => same(w, x))));
  if (!goal) return null;
  const currency = currencyOf(goal.accountId ? accountOf(data, goal.accountId) : goal);
  if (sum.currency && sum.currency !== currency) return null;
  const { saved } = goalState(data, goal, today);
  const main = mainAccount(data);
  const others = accountChoices(data).filter((a) => a.id !== goal.accountId && a.currency === currency && !isInvest(a));
  const to = (others.find((a) => a.id === main?.id) ?? others[0])?.id ?? '';
  const label = `Взято ${formatMoney(sum.minor, currency)}: «${goal.name}»`;
  return {
    kind: 'take',
    title: `Взять ${formatMoney(sum.minor, currency)} из цели «${goal.name}»`,
    lines: [
      sum.minor > saved ? `В цели только ${formatMoney(saved, currency)}.` : `Сейчас ${formatMoney(saved, currency)}, останется ${formatMoney(saved - sum.minor, currency)}.`,
      goal.accountId ? 'Деньги вернутся на обычный счёт. Это не доход: запишите трату отдельно.' : 'Деньги и так на вашем счёте. Это не доход и не расход: трату запишите отдельно.',
    ],
    submit: 'Взять',
    ...(goal.accountId ? { offerAccount: to, accountLabel: 'На счёт', not: goal.accountId, currency } : {}),
    build(current, x, newId) {
      need(sum.minor <= saved, 'Нельзя взять больше, чем отложено.');
      if (!goal.accountId) return { label, edit: put('goals', addToGoal(goal, -sum.minor, date)) };
      need(accountOf(current, x.offerAccount), 'Нет второго счёта в этой валюте.');
      const operation = moveOperation(current, { date, amount: sum.minor, currency, from: goal.accountId, to: x.offerAccount, note: `Взято: ${goal.name}` }, newId(), today);
      return { label, operation, edit: put('operations', operation) };
    },
  };
}

const moveOperation = (data, { date, amount, currency, from, to, note }, id, today) => buildOperation(data, {
  ...operationDraft(data, null, today), type: 'transfer', date, amount: moneyInput(amount), currency, baseAuto: true, base: currency === 'UAH' ? '' : moneyInput(baseOf(data, amount, currency)),
  accountId: from, toAccountId: to, categoryId: '', note,
}, null, id);

// null — обычная запись
// --- Напомнить: будущий платёж ---

const REMIND = /^(напомни|напомните|напомнить|нагадай|нагадати|запланируй|запланировать|заплануй|запланувати)$/;
const FILLER = /^(мне|мені|оплатить|заплатить|оплату|сплатити|заплатити|оплатити|купить|купити|про|что|що|чтобы|надо|нужно|треба|потрібно|о|об|за)$/;

function parseRemind(data, text, today) {
  const words = spoken(split(text));
  if (!REMIND.test(words[0]?.low ?? '')) return null;
  const say = (note) => ({ kind: 'answer', title: 'Напомнить о платеже', facts: [], note });
  if (!isOn(data, 'payments')) return say('Включите «Регулярные платежи» в «Ещё» → «Функции приложения», и я запомню этот платёж.');
  words.splice(0, words.length, ...words.slice(1).filter((w) => !FILLER.test(w.low)));
  if (EVERY.some(([, rule]) => rule.test(joinRaw(words)))) return parseRepeat(data, joinRaw(words), today);
  const date = takeComing(words, today);
  if (!date) return say('Назовите день, например: «напомни интернет 300 5 января».');
  const draft = purchase(data, words, today);
  const name = draft && (upper(draft.note) || categoryName(data, draft.categoryId));
  if (!draft) return say('Назовите сумму, например: «напомни интернет 300 5 января».');
  if (!name) return say('Напишите, за что платить, например: «напомни интернет 300 5 января».');
  const { type, currency } = draft;
  const sum = formatMoney(parseMoney(draft.amount), currency);
  return {
    kind: 'plan', title: `Запланировать: ${name}, ${sum}`,
    lines: [
      `${upper(when(date, today))} приложение спросит, ${type === 'income' ? 'пришли ли деньги' : 'заплатили ли вы'}. Сейчас в ${type === 'income' ? 'доходы' : 'расходы'} ничего не запишется.`,
      ...(draft.categoryId ? [`Категория «${categoryName(data, draft.categoryId)}».`] : []),
    ],
    submit: 'Добавить',
    draft, type, needCategory: !draft.categoryId, offerAccount: draft.accountId, offerCategory: '',
    build(current, x, newId) {
      const base = chosen(current, x, type);
      const payment = buildPayment(current, { ...base, name, every: 'once', next: date, times: '' }, null, newId());
      return { label: `Запланировано: ${name}, ${sum}, ${shortDay(date)}`, edit: put('payments', payment) };
    },
  };
}
const when = (date, today) => (date === today ? 'сегодня' : date.slice(0, 4) === today.slice(0, 4) || date < addDays(today, 180) ? shortDay(date) : dayLabel(date));

// --- Цель одной строкой ---

const SAVE_UP = /^(накопить|накоплю|накопити|накопичити|коплю|копить|скопить|скоплю|назбирати|собрать|зібрати)$/;
const GOAL = /^(цель|ціль)$/;
const ON = /^(на|для)$/;
// «на машину» → «Машина»
const plainName = (words) => {
  const [one] = words;
  const raw = words.map((w) => w.raw).join(' ');
  return upper(words.length > 1 ? raw : /ию$/i.test(one.raw) ? raw.replace(/ю$/i, 'я') : /[бвгджзклмнпрстфхцчшщ]у$/i.test(one.raw) ? raw.replace(/у$/i, 'а') : raw);
};

function parseGoal(data, text, today) {
  const words = spoken(split(text));
  while (/^(хочу|надо|нужно|треба|моя|новая|нова)$/.test(words[0]?.low ?? '')) words.shift();
  const byName = GOAL.test(words[0]?.low ?? '');
  if (!isOn(data, 'goals') || !(byName || (SAVE_UP.test(words[0]?.low ?? '') && words.some((w) => ON.test(w.low)) && (!/^(собрать|зібрати)$/.test(words[0].low) || /^(на|для|\d.*)$/.test(words[1].low))))) return null;
  words.shift();
  const date = takeComing(words, today);
  const sum = takeAmount(words);
  const rest = words.filter((w) => !ON.test(w.low) && !SAVE_UP.test(w.low));
  const say = (note) => ({ kind: 'answer', title: 'Новая цель', facts: [], note });
  if (!rest.length) return say('Напишите, на что копите, например: «накопить 60000 на море до июня».');
  if (!(sum?.minor > 0) || sum.several) return say('Назовите сумму, например: «накопить 60000 на море до июня».');
  const lows = rest.flatMap((w) => wordsOf(w.low));
  const old = data.goals.find((g) => lows.length && lows.every((x) => wordsOf(g.name).some((w) => same(w, x)))) ?? null;
  const currency = old ? currencyOf(old.accountId ? accountOf(data, old.accountId) : old) : sum.currency ?? 'UAH';
  if (sum.currency && sum.currency !== currency) return say(`Цель «${old.name}» уже есть, но в другой валюте. Измените её в «Планах».`);
  const name = old?.name ?? plainName(rest);
  const goal = { ...old, id: old?.id ?? 'new', name, target: sum.minor, saved: old?.saved ?? 0, accountId: old?.accountId ?? null, date: date ?? old?.date ?? null, ...(currency === 'UAH' && !old?.currency ? {} : { currency }) };
  const s = goalState(data, goal, today);
  return {
    kind: 'goal', title: `Цель «${name}», ${formatMoney(sum.minor, currency)}`,
    lines: [
      goal.date ? s.perMonth ? `Чтобы успеть к ${dayLabel(goal.date)}, откладывайте по ${formatMoney(s.perMonth, currency)} в месяц.` : `Срок — ${dayLabel(goal.date)}.` : 'Без срока. Его можно назвать сразу: «до июня».',
      ...(old ? [`Такая цель уже есть (${formatMoney(old.target, currency)}): обновлю её, отложенное останется.`] : []),
    ],
    submit: old ? 'Обновить цель' : 'Создать цель',
    build: (current, x, newId) => ({ label: `Цель «${name}» сохранена`, edit: put('goals', { ...goal, id: old?.id ?? newId() }) }),
  };
}

export { parseSeveral } from './several.js';
const RULES = [parseCap, parseSetup, parseCommand, parseFix, parseRemind, parseGoal, parseTake, parseAside, parsePaid, parseSplit, parseParts, parseRepeat];
export function parseOffer(data, text, today) {
  for (const rule of RULES) {
    const found = rule(data, text, today);
    if (found) return found;
  }
  return null;
}
