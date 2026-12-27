// Чек по категориям: одна покупка — несколько записей, вместе дают всю сумму
import { buildOperation, need, positive } from './edit.js';
import { calc, moneyInput } from './money.js';

export const emptyPart = () => ({ amount: '', categoryId: '' });
export const canSplit = (draft) => draft.type === 'expense' && draft.currency === 'UAH';
const filled = (draft) => (draft.parts ?? []).filter((p) => p.amount.trim() || p.categoryId);
export const isSplit = (draft) => canSplit(draft) && filled(draft).length > 0;

// Сколько остаётся на основную категорию; непонятный ввод — null
export function splitRest(draft) {
  const [all, ...parts] = [draft.amount, ...filled(draft).map((p) => p.amount || '0')].map(calc);
  return all > 0 && parts.every((x) => x >= 0) ? all - parts.reduce((a, b) => a + b, 0) : null;
}

export function buildSplit(data, draft, newId) {
  const total = positive(draft.amount, 'сумму', 'amount');
  const parts = filled(draft).map((p) => {
    const amount = positive(p.amount, 'сумму каждой части чека');
    need(p.categoryId, 'Выберите категорию для каждой части чека.');
    return { amount, categoryId: p.categoryId };
  });
  const rest = total - parts.reduce((s, p) => s + p.amount, 0);
  need(rest > 0, 'Части чека вместе больше, чем вся сумма. На первую категорию должно что-то остаться.');
  const split = newId();
  return [{ amount: rest, categoryId: draft.categoryId }, ...parts]
    .map((p) => ({ ...buildOperation(data, { ...draft, amount: moneyInput(p.amount), categoryId: p.categoryId }, null, newId()), split }));
}
