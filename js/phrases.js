// Что умеет строка быстрого ввода. Каждый пример проверяется тестом: правда работает.
import { isOn } from './features.js';

// needs — функция, без которой пример не сработает; kind — что строка в ответ покажет
export const PHRASES = [
  { title: 'Записать трату', items: [
    { line: 'такси 240 вчера', about: 'Дата словом или числом' },
    { line: 'пицца 200 и кола 50', about: 'Сложит: 250 ₴' },
    { line: '2 кофе по 85', about: 'Умножит: 170 ₴' },
    { line: 'куртка 2000 скидка 15%', about: 'Вычтет: 1 700 ₴' },
    { line: 'зарплата 30000', about: 'Доход поймёт сама' },
  ] },
  { title: 'С друзьями', items: [
    { line: 'такси 200 пополам с Олегом', about: 'Половина ваша, половину должен Олег', needs: 'debts', kind: 'split' },
    { line: 'обед 300 Олег заплатил', about: 'Расход ваш, деньги должны Олегу', needs: 'debts', kind: 'paid' },
  ] },
  { title: 'Каждый месяц и частями', items: [
    { line: 'netflix 349 каждый месяц', about: 'Запишет и напомнит через месяц', needs: 'payments', kind: 'repeat' },
    { line: 'телефон 12000 в рассрочку на 6 месяцев', about: '6 платежей по 2 000 ₴', needs: 'payments', kind: 'parts' },
  ] },
  { title: 'Накопления', items: [
    { line: 'отложил на отпуск 2000', about: 'Пополнит цель', needs: 'goals', kind: 'aside' },
    { line: 'отложил 10% от зарплаты', about: 'Посчитает от последней зарплаты', needs: 'goals', kind: 'aside' },
    { line: 'взял из отпуска 500', about: 'Уменьшит цель', needs: 'goals', kind: 'take' },
  ] },
  { title: 'Спросить', items: [
    { line: 'сколько потратил на кофе', about: 'За месяц и за год', kind: 'answer' },
    { line: 'сколько могу потратить до зарплаты', about: 'Без платежей и отложенного', kind: 'answer' },
    { line: 'когда накоплю на отпуск', about: 'По вашим взносам', needs: 'goals', kind: 'answer' },
    { line: 'на что я трачу больше всего', about: 'Пять главных категорий', kind: 'answer' },
    { line: 'сравни этот месяц с прошлым', about: 'Разница и что изменилось', kind: 'answer' },
  ] },
  { title: 'Поправить', items: [
    { line: 'отмени последнюю', about: 'Покажет запись и спросит', kind: 'drop' },
    { line: 'повтори вчера', about: 'Те же траты, но сегодня', kind: 'again' },
  ] },
];

export const phrasesFor = (data) => PHRASES
  .map((g) => ({ ...g, items: g.items.filter((x) => !x.needs || isOn(data, x.needs)) }))
  .filter((g) => g.items.length);
