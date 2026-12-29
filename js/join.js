// Объединить две категории: записи, платежи и шаблоны переходят в другую, лишняя исчезает. Отменяется одним нажатием.
import { need } from './edit.js';

export const joinTargets = (data, category) => (category.intoId ? [] : data.categories.filter((c) => c.id !== category.id && c.type === category.type && !c.archived && !c.intoId));

export function joinCategory(data, from, to) {
  const source = data.categories.find((c) => c.id === from);
  need(source && joinTargets(data, source).some((c) => c.id === to), 'Выберите, с какой категорией объединить.');
  const id = (x) => (x === from ? to : x);
  const moved = (x) => (x.categoryId === from || x.refund === from ? { ...x, categoryId: id(x.categoryId), ...(x.refund ? { refund: id(x.refund) } : {}) } : x);
  // «Не предлагать» и «это не мелочь» помнят категорию в начале ключа
  const key = (k) => (typeof k === 'string' && k.startsWith(`${from}|`) ? `${to}${k.slice(from.length)}` : k);
  const lists = (value) => Object.fromEntries(Object.entries(value).map(([name, v]) => {
    if (!Array.isArray(v)) return [name, v];
    const next = v.map(key).filter((x) => x !== from);
    return [name, next.length === v.length && next.every((x, i) => x === v[i]) ? v : next];
  }));
  return {
    ...data,
    categories: data.categories.filter((c) => c.id !== from),
    operations: data.operations.map(moved),
    payments: data.payments.map(moved),
    settings: data.settings.map((s) => {
      if (!s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return s;
      const value = lists(moved(s.value));
      return Object.keys(value).every((k) => value[k] === s.value[k]) ? s : { ...s, value };
    }),
  };
}
