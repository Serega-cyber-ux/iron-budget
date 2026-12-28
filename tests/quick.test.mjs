import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuick, quickHint } from '../js/quick.js';
import { emptyData } from '../js/data.js';
import { arrange } from '../js/settings.js';

const TODAY = '2026-12-21'; // понедельник
const op = (note, categoryId, rest = {}) => ({ id: note, type: 'expense', date: '2026-12-01', amount: 1, currency: 'UAH', base: 1, accountId: 'a2', categoryId, toAccountId: null, note, ...rest });
const make = (patch = {}) => ({ ...emptyData(), ...patch });
const parse = (text, data = make(), today = TODAY) => parseQuick(data, text, today);
// Коротко: вид, сумма, категория или счета, дата, комментарий
const show = (text, data = make()) => {
  const d = parse(text, data);
  const name = (list, id) => list.find((x) => x.id === id)?.name ?? '?';
  return [d.type, d.amount, d.type === 'transfer' ? `${name(data.accounts, d.accountId)}→${name(data.accounts, d.toAccountId)}` : name(data.categories, d.categoryId), d.date.slice(5), d.note].join('|');
};
const check = (rows, data) => { for (const [text, want] of rows) assert.equal(show(text, data), want, text); };

test('примеры из задания', () => check([
  ['кофе 85', 'expense|85|Еда|12-21|кофе'],
  ['зп 30000', 'income|30000|Зарплата|12-21|зп'],
  ['метро 8', 'expense|8|Транспорт|12-21|метро'],
  ['такси 240 вчера', 'expense|240|Транспорт|12-20|такси'],
  ['перевод 1000 на наличные', 'transfer|1000|Карта→Наличные|12-21|'],
]));

test('сумма: пробелы, копейки, тысячи, порядок слов', () => check([
  ['30 000 зп', 'income|30000|Зарплата|12-21|зп'],
  ['зп 30.000', 'income|30000|Зарплата|12-21|зп'],
  ['85,50 кофе', 'expense|85,50|Еда|12-21|кофе'],
  ['Кофе 85.5 грн', 'expense|85,50|Еда|12-21|Кофе'],
  ['аренда 1,5к', 'expense|1500|Дом|12-21|аренда'],
  ['аренда 12 тыс', 'expense|12000|Дом|12-21|аренда'],
  ['чехол 15 300грн', 'expense|15300|?|12-21|чехол'],
  ['iphone 15 30000', 'expense|30000|?|12-21|iphone 15'],
  ['картошка 2кг 60', 'expense|60|?|12-21|картошка 2кг'],
  ['+500 от мамы', 'income|500|?|12-21|мамы'],
  ['кофе', 'expense||Еда|12-21|кофе'],
  ['кофе 0,1 85', 'expense|85|Еда|12-21|кофе 0,1'],
  ['кофе 99999999999999999', 'expense||Еда|12-21|кофе 99999999999999999'],
]));

test('дата словами, числом и днём недели — всегда прошедшая', () => check([
  ['позавчера обед 120', 'expense|120|Еда|12-19|обед'],
  ['обед 120 3 дня назад', 'expense|120|Еда|12-18|обед'],
  ['обед 120 в пятницу', 'expense|120|Еда|12-18|обед'],
  ['обед 120 в понедельник', 'expense|120|Еда|12-21|обед'],
  ['обед 120 5 декабря', 'expense|120|Еда|12-05|обед'],
  ['5 декабря обед 120', 'expense|120|Еда|12-05|обед'],
  ['обед 120 21.12', 'expense|120|Еда|12-21|обед'],
  ['обед 21.12', 'expense|21,12|Еда|12-21|обед'],
  ['обед 120 31.02', 'expense|31,02|Еда|12-21|обед 120'],
]));

test('год: чужой, названный и високосный', () => {
  assert.equal(parse('обед 120 25.12').date, '2025-12-25');
  assert.equal(parse('обед 120 05.12.2024').date, '2024-12-05');
  assert.equal(parse('обед 120 5 декабря 2024').date, '2024-12-05');
  assert.equal(parse('обед 5 декабря 2024').amount, '2024');
  assert.equal(parse('обед 120 29 февраля').date, '2024-02-29');
  assert.equal(parse('обед 120 вчера', make(), '2027-01-01').date, '2026-12-31');
});

test('счёт: чем заплатили и куда перевели', () => {
  const account = (text, data = make()) => data.accounts.find((a) => a.id === parse(text, data).accountId).name;
  assert.equal(account('кофе 85'), 'Наличные');
  for (const x of ['кофе 85 картой', 'кофе 85 с карты', 'картой кофе 85', 'кофе 85 карта', 'зп 30000 на карту']) {
    assert.equal(account(x), 'Карта', x);
    assert.ok(!/карт/.test(parse(x).note), x);
  }
  assert.equal(account('кофе 85 налом', make({ operations: [op('x', 'e1')] })), 'Наличные');
  assert.equal(parse('подарочная карта 500').note, 'подарочная карта');
  check([
    ['перевод 1000 с карты на наличные', 'transfer|1000|Карта→Наличные|12-21|'],
    ['перевел 1000 на карту с накоплений вчера', 'transfer|1000|Накопления→Карта|12-20|'],
    ['перевод наличные карта 500', 'transfer|500|Наличные→Карта|12-21|'],
    ['перевод 500', 'transfer|500|Наличные→?|12-21|'],
    ['перевод маме 500', 'expense|500|?|12-21|перевод маме'],
  ]);
  const two = make();
  two.accounts = [{ ...two.accounts[0] }, { ...two.accounts[1], name: 'Карта monobank' }];
  assert.equal(show('перевод 500', two), 'transfer|500|Наличные→Карта monobank|12-21|');
  assert.equal(show('перевод 500 с моно', two), 'transfer|500|Карта monobank→Наличные|12-21|');
  assert.equal(show('кофе 85 карта monobank', two), 'expense|85|Еда|12-21|кофе');
});

test('категория: прошлые записи важнее словаря, первое слово важнее остальных', () => {
  const data = make({ operations: [op('кофе', 'e9'), op('шаурма', 'e1'), op('Оля', 'i3', { type: 'income' })] });
  check([
    ['кофе 85', 'expense|85|Развлечения|12-21|кофе'],
    ['шаурма вечером 150', 'expense|150|Еда|12-21|шаурма вечером'],
    ['оля 200', 'income|200|Родные|12-21|оля'],
    ['такси домой 200', 'expense|200|Транспорт|12-21|такси домой'],
    ['еда 100', 'expense|100|Еда|12-21|'],
    ['подарки 100', 'expense|100|Подарки|12-21|'],
    ['ерунда 100', 'expense|100|?|12-21|ерунда'],
  ], data);
  assert.equal(parse('+100 подарки', data).categoryId, 'i4');
  const hidden = make({ operations: [op('кофе', 'e9')] });
  hidden.categories = hidden.categories.map((c) => (c.id === 'e9' ? { ...c, archived: true } : c));
  assert.equal(show('кофе 85', hidden), 'expense|85|Еда|12-21|кофе', 'скрытую не предлагаем');
});

test('валюта: названная, со счёта в валюте, без подходящего счёта', () => {
  const data = make();
  data.accounts.push({ id: 'usd', name: 'Доллары', currency: 'USD', start: 0, archived: false });
  assert.deepEqual([parse('steam 20$', data).currency, parse('steam $20', data).amount], ['USD', '20']);
  const only = make({ operations: [op('x', 'e1', { accountId: 'usd' })] });
  only.accounts = data.accounts;
  const d = parse('обед 100 грн', only);
  assert.deepEqual([d.currency, d.accountId], ['UAH', 'a1']);
  assert.equal(parse('обед 100', only).currency, 'USD');
});

test('пусто — ничего, непонятное названо в подсказке', () => {
  for (const x of ['', '   ', '...']) assert.equal(parse(x), null);
  assert.equal(quickHint(parse('ерунда')), 'Не понял сумму и категорию — укажите в форме.');
  assert.equal(quickHint(parse('перевод 500')), 'Не понял счёт, на который переводите — укажите в форме.');
  assert.match(quickHint(parse('кофе 85')), /Категория «Еда» — по слову\. Проверьте/);
});

test('новый блок встаёт за остатком и у тех, кто менял порядок', () => {
  const items = [{ id: 'balance' }, { id: 'quick', after: 'balance' }, { id: 'month' }];
  assert.deepEqual(arrange(items, ['month', 'balance']).map((x) => x.id), ['month', 'balance', 'quick']);
  assert.deepEqual(arrange(items, ['balance', 'month']).map((x) => x.id), ['balance', 'quick', 'month']);
});

test('«спорт» внутри «транспорт» не путается; картка; несколько чисел названы в подсказке', () => {
  check([
    ['зал 500', 'expense|500|Спорт|12-21|зал'],
    ['мак 230 карткой', 'expense|230|Еда|12-21|мак'],
    ['мороженое 45', 'expense|45|Еда|12-21|мороженое'],
  ]);
  assert.match(quickHint(parse('айфон 15 30000')), /Чисел несколько, сумма — 30000\./);
  assert.doesNotMatch(quickHint(parse('кофе 85')), /несколько/);
});

test('число с пробелами и копейками собирается целиком', () => {
  check([
    ['продукты 1 240,50 сб', 'expense|1240,50|Еда|12-19|продукты'],
    ['аренда 12 500.00', 'expense|12500|Дом|12-21|аренда'],
    ['машина 1 250 000,50', 'expense|1250000,50|?|12-21|машина'],
    ['продукты 1\u00a0240,50 сб', 'expense|1240,50|Еда|12-19|продукты'],
    ['продукты 1\u202f240,50₴ сб', 'expense|1240,50|Еда|12-19|продукты'],
    ['продукты 1 240,50 ₴', 'expense|1240,50|Еда|12-21|продукты'],
    ['продукты 1 240,5грн', 'expense|1240,50|Еда|12-21|продукты'],
    ['продукты ₴1 240,50', 'expense|1240,50|Еда|12-21|продукты'],
    ['ремонт 12 500', 'expense|12500|?|12-21|ремонт'],
    ['ноутбук 30 000 вчера', 'expense|30000|?|12-20|ноутбук'],
    ['кофе 2 85', 'expense|85|Еда|12-21|кофе 2'],
    ['айфон 15 30000', 'expense|30000|?|12-21|айфон 15'],
    ['абонемент в зал 900 10.12', 'expense|900|Спорт|12-10|абонемент в зал'],
  ]);
  assert.equal(parse('продукты 1 240,50 сб', make(), '2026-12-19').date, '2026-12-19', 'в субботу — сегодня');
});

test('сразу записываем, только когда однозначны сумма, категория и счёт', () => {
  const data = make({ operations: [op('кофе', 'e1'), op('обед', 'e1', { accountId: 'a1' }), op('обед', 'e1'), op('шаурма', 'e1'), op('шаурма', 'e9')] });
  const sure = (text, d = data) => parse(text, d).sure;
  for (const x of ['кофе 85', 'кофе 85 вчера', 'кофе 85 картой', 'обед 120 налом', 'еда 100 картой', 'кофе 30 000 картой', 'кофе 85 грн', 'кофе 85 5 декабря', 'такси 240 картой']) assert.equal(sure(x), true, x);
  const why = {
    'обед 120': 'платили и картой, и наличными',
    'шаурма 90 картой': 'раньше были разные категории',
    'кофе с собой 85': 'совпало только первое слово',
    'еду 100 картой': 'слово лишь похоже на название',
    'еда бензин 100 картой': 'слова из разных категорий',
    'кофе 2 85': 'два числа',
    'кофе 15 300': 'может быть 15 и 300',
    'кофе 85 10.12': '10.12 может быть суммой',
    'кофе': 'нет суммы',
    'ерунда 100 картой': 'нет категории',
    'еда 100': 'счёт не назван',
    'кофе 20$': 'другая валюта',
    'перевод 100 на карту': 'перевод',
  };
  for (const [x, reason] of Object.entries(why)) assert.equal(sure(x), false, `${x}: ${reason}`);
  const one = make();
  one.accounts = [one.accounts[0]];
  assert.equal(sure('такси 240'), false, 'слово знакомо, а счёт не назван');
  assert.equal(sure('еда 100', one), true, 'счёт один');
  const cards = make();
  cards.accounts = [{ ...cards.accounts[0], name: 'Карта mono' }, { ...cards.accounts[1], name: 'Карта privat' }];
  assert.equal(sure('еда 100 картой', cards), false, 'карт две');
  const into = make({ operations: [op('кофе', 'e1')] });
  into.categories = into.categories.map((c) => (c.id === 'e1' ? { ...c, intoId: 'a1' } : c));
  assert.equal(sure('кофе 85', into), false, 'категория-вложение станет переводом');
});

test('валюта без курса: подсказка сразу просит сумму в гривне', () => {
  assert.match(quickHint(parse('25 долларов книга')), /Не понял .*сумму в гривне/);
});
