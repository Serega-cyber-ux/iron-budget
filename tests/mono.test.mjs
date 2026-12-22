import test from 'node:test';
import assert from 'node:assert/strict';
import { MONO_KEY, createMono, kyivMinute } from '../js/mono.js';
import { FormError } from '../js/edit.js';
import { applyReview, review } from '../js/bank.js';
import { emptyData } from '../js/data.js';

const TOKEN = 'u0000_test_token_not_real_000';
const START = Date.UTC(2026, 11, 21, 10) / 1000;
const CLIENT = { name: 'Не сохранять', accounts: [{ id: 'acc1', currencyCode: 980, creditLimit: 100000, maskedPan: ['444433******1111'], type: 'black' }, { id: 'acc2', currencyCode: 985, maskedPan: [] }] };
const op = (time, amount, rest = {}) => ({ id: `x${time}`, time, description: 'Shop', mcc: 5411, amount, balance: 200000, ...rest });

function bank(answer) {
  const calls = [];
  const kept = new Map();
  const local = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  let time = START * 1000;
  const win = { fetch: async (url, options) => {
    calls.push([url, options.headers]);
    const body = url.endsWith('client-info') ? CLIENT : answer(...url.split('/').slice(-2).map(Number), calls.length);
    return typeof body === 'number' ? { ok: false, status: body, json: async () => ({}) } : { ok: true, status: 200, json: async () => body };
  } };
  const mono = createMono({ win, local, now: () => time });
  return { mono, calls, kept, pass: (s) => { time += s * 1000; }, get now() { return time / 1000; } };
}
async function connected(answer, days = 0) {
  const env = bank(answer);
  await env.mono.connect(` ${TOKEN}\n`);
  env.mono.choose({ acc1: 'a2' }, START - days * 86400);
  return env;
}

test('подключение: чужие данные не храним, токен уходит только банку', async () => {
  const { mono, calls, kept } = await connected(() => []);
  assert.deepEqual(mono.accounts.map((a) => [a.id, a.currency, a.pan]), [['acc1', 'UAH', '1111']], 'валюты, которых нет в приложении, не показываем');
  assert.ok(!kept.get(MONO_KEY).includes('Не сохранять'));
  await mono.step(async () => {});
  for (const [url, headers] of calls) {
    assert.ok(url.startsWith('https://api.monobank.ua/personal/') && !url.includes(TOKEN));
    assert.deepEqual(headers, { 'X-Token': TOKEN });
  }
  await assert.rejects(mono.connect('коротко'), FormError);
  mono.disconnect();
  assert.equal(kept.size, 0);
});

test('не чаще раза в минуту и не больше 31 дня за запрос', async () => {
  const env = await connected(() => [], 70);
  const spans = [];
  for (let i = 0; i < 200; i++) {
    const before = env.calls.length;
    await env.mono.step(async () => {});
    if (env.calls.length > before) spans.push([env.now, ...env.calls.at(-1)[0].split('/').slice(-2).map(Number)]);
    env.pass(5);
  }
  assert.ok(spans.every(([, from, to]) => to - from <= 31 * 86400));
  assert.ok(spans.every(([at], i) => !i || at - spans[i - 1][0] >= 60));
  assert.ok(spans.some(([at, , to]) => at === to), 'дошли до сегодняшнего дня');
  spans.slice(1).forEach(([, from], i) => assert.ok(from <= spans[i][2], 'без пропусков'));
});

test('если операций больше 500, догружаем остальные', async () => {
  const all = Array.from({ length: 700 }, (_, i) => op(START - 60 - i * 60, -100 - i));
  const env = await connected((from, to) => all.filter((x) => x.time >= from && x.time <= to).slice(0, 500), 2);
  let data = emptyData();
  for (let i = 0; i < 3; i++) {
    await env.mono.step(async (items) => { data = applyReview(data, review(data, {}, items, 'a2')); });
    env.pass(61);
  }
  assert.equal(data.operations.length, 700);
});

test('ошибки: повтор позже, неверный токен больше не шлём, сбой записи не теряет операции', async () => {
  let answer = 429;
  const env = await connected(() => answer, 1);
  assert.equal(await env.mono.step(async () => {}), false);
  assert.match(env.mono.error, /подождать/);
  answer = [op(START - 100, -500)];
  env.pass(61);
  await env.mono.step(async () => { throw new Error('занято'); });
  env.pass(61);
  let got = [];
  await env.mono.step(async (items) => { got = items; });
  assert.deepEqual(got, [{ minute: '2026-12-21T11:58', amount: -500, note: 'Shop', mcc: 5411, balance: 100000 }]);
  assert.deepEqual([env.mono.error, env.mono.accounts[0].balance], ['', { date: '2026-12-21', amount: 100000 }]);
  answer = 403;
  env.pass(400);
  await env.mono.step(async () => {});
  assert.match(env.mono.error, /не принял токен/);
  const { length } = env.calls;
  env.pass(4000);
  await env.mono.step(async () => {});
  assert.equal(env.calls.length, length);
});

test('время операции — по Киеву, как в выписке', () => {
  assert.equal(kyivMinute(Date.UTC(2026, 11, 31, 22, 30) / 1000), '2027-01-01T00:30');
  assert.equal(kyivMinute(Date.UTC(2026, 6, 1, 9, 5) / 1000), '2026-07-01T12:05');
});
