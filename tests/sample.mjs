// Выдуманные данные для тестов.
const op = (id, type, date, amount, categoryId, rest = {}) => ({
  id, type, date, amount, currency: 'UAH', base: amount, accountId: 'a1', categoryId, note: '', ...rest,
});

export const sample = () => ({
  accounts: [{ id: 'a1', name: 'Общий', currency: 'UAH' }],
  categories: [
    { id: 'food', type: 'expense', name: 'Еда', limit: 100000 },
    { id: 'fun', type: 'expense', name: 'Кино', limit: 10000 },
    { id: 'other', type: 'expense', name: 'Другое', limit: null },
    { id: 'pay', type: 'income', name: 'Зарплата', limit: null },
  ],
  operations: [
    op('1', 'income', '2026-11-30', 500000, 'pay'),
    op('2', 'expense', '2026-12-01', 12345, 'food', { note: 'обед <b>дома</b>' }),
    op('3', 'expense', '2026-12-01', 25000, 'fun'),
    op('4', 'expense', '2026-12-31', 1000, 'other', { currency: 'EUR', base: 50000 }),
    op('5', 'expense', '2026-12-31', 0, 'food', { note: 'забыл сумму' }),
  ],
});
