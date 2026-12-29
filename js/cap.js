// Лимит одной строкой: «лимит на еду 5000», «лимит 20000», «убери лимит на еду».
import { need, put } from './edit.js';
import { isOn } from './features.js';
import { formatMoney } from './money.js';
import { limitTotal, periodOf, withLimits, within } from './period.js';
import { same, split, takeAmount, wordsOf } from './quick.js';
import { putSetting, setting } from './settings.js';
import { spoken } from './spoken.js';
import { categoryOf, isKind, totals, worth } from './stats.js';

const CAP = /^(лимит|лімит|ліміт)$/;
const SET = /^(поставь|поставить|задай|задать|установи|сделай|измени|новый|постав|встанови|зміни|новий|мой)$/;
const OFF = /^(убери|убрать|удали|отмени|сними|прибери|видали|скасуй)$/;
const SMALL = /^(на|для|в|у|по|за|до|месяц|месяца|місяць|все|всё|всего|общий|загальний|это|этот)$/;

export function parseCap(data, text, today) {
  const words = spoken(split(text));
  const off = OFF.test(words[0]?.low ?? '');
  if (off || SET.test(words[0]?.low ?? '')) words.shift();
  if (SET.test(words[0]?.low ?? '')) words.shift();
  if (words[0] && /^общий$/.test(words[0].low)) words.shift();
  if (!CAP.test(words[0]?.low ?? '')) return null;
  words.shift();
  const say = (note, facts = []) => ({ kind: 'answer', title: 'Лимит на месяц', facts, note });
  if (!isOn(data, 'budget')) return say('«Бюджет» выключен. Включите его в «Ещё» → «Функции приложения».');
  const sum = takeAmount(words);
  const rest = words.filter((w) => !SMALL.test(w.low));
  const lows = rest.flatMap((w) => wordsOf(w.low));
  const named = rest.map((w) => w.raw).join(' ');
  const called = lows.length ? data.categories.filter((c) => !c.archived && lows.every((x) => wordsOf(c.name).some((w) => same(w, x)))) : [];
  const category = called.find((c) => c.type === 'expense') ?? null;
  if (rest.length && !category) return say(called.length ? `«${called[0].name}» — это доход, лимит бывает только у расходов.` : `Категории «${named}» нет. Её можно добавить в «Ещё» → «Категории».`);
  const period = periodOf(data, today);
  const ops = within(data, period).filter((o) => o.date <= today);
  const spent = category ? ops.filter((o) => isKind(o, 'expense') && categoryOf(o) === category.id).reduce((s, o) => s + worth(o), 0) : totals(ops).expense;
  const old = category ? category.limit : setting(data, 'budget').total;
  const title = category ? `«${category.name}»` : 'Всего на месяц';
  if (!off && !sum) return say('Чтобы задать, назовите сумму, например: «лимит на еду 5000».', old ? [[title, formatMoney(old)], ['Потрачено', formatMoney(spent)]] : []);
  if (off && !old) return say(`${title}: лимита и так нет.`);
  if (sum && (sum.several || (sum.currency && sum.currency !== 'UAH') || sum.minor <= 0)) return say('Лимит — это одна сумма в гривне, например: «лимит на еду 5000».');
  const limit = off ? null : sum.minor;
  return {
    kind: 'cap', title: off ? 'Убрать лимит?' : `Лимит ${category ? `на «${category.name}»` : 'на все траты'}, ${formatMoney(limit)}`,
    lines: [
      off ? `${title}: ${formatMoney(old)} → без лимита.` : old ? `${title}: ${formatMoney(old)} → ${formatMoney(limit)}.` : 'На каждый месяц, пока не измените.',
      ...(off ? [] : [`${spent > limit ? '⚠ ' : ''}В этом месяце уже потрачено ${formatMoney(spent)}.`]),
      ...(!off && category && !setting(data, 'budget').total && !limitTotal(data, period) ? ['Сумма на день будет только про эту категорию. Чтобы учесть все траты: «лимит 20000».'] : []),
    ],
    submit: off ? 'Убрать' : old ? 'Изменить' : 'Задать',
    build(current) {
      const now = category && current.categories.find((c) => c.id === category.id);
      need(!category || now, 'Этой категории уже нет.');
      const edit = category ? put('categories', { ...now, limit }) : putSetting('budget', { ...setting(current, 'budget'), total: limit });
      return { label: off ? `Лимит убран: ${title}` : `Лимит ${title}: ${formatMoney(limit)}`, edit: withLimits(edit, today) };
    },
  };
}
