// Что умеет строка быстрого ввода. Каждый пример проверяется тестом: правда работает.
import { isOn } from './features.js';

// needs — функция, без которой пример не сработает; kind — что строка в ответ покажет; maybe — ответ может быть пустым
export const PHRASES = [
  { title: 'Записать трату', items: [
    { line: 'такси 240 вчера', about: 'Дата словом или числом' },
    { line: 'пицца 200 и кола 50', about: 'Сложит: 250 ₴' },
    { line: 'атб 300 сильпо 200', about: 'Две отдельные записи', kind: 'several' },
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
    { line: 'напомни интернет 300 5 января', about: 'Спросит в этот день, заплатили ли вы', needs: 'payments', kind: 'plan' },
    { line: 'телефон 12000 в рассрочку на 6 месяцев', about: '6 платежей по 2 000 ₴', needs: 'payments', kind: 'parts' },
  ] },
  { title: 'Накопления', items: [
    { line: 'накопить 60000 на море до июня', about: 'Создаст цель и посчитает взнос', needs: 'goals', kind: 'goal' },
    { line: 'отложил на отпуск 2000', about: 'Пополнит цель', needs: 'goals', kind: 'aside' },
    { line: 'отложил 10% от зарплаты', about: 'Посчитает от последней зарплаты', needs: 'goals', kind: 'aside' },
    { line: 'взял из отпуска 500', about: 'Уменьшит цель', needs: 'goals', kind: 'take' },
  ] },
  { title: 'Спросить', items: [
    { line: 'сколько потратил на кофе', about: 'За месяц и за год', kind: 'answer' },
    { line: 'сколько потратил с 1 по 15 декабря', about: 'Или «за выходные», «в пятницу»', kind: 'answer' },
    { line: 'покажи кофе', about: 'Или «что купил вчера», «найди 300»', kind: 'answer' },
    { line: 'когда последний раз покупал кофе', about: 'Ещё «сколько раз», «как часто»', kind: 'answer' },
    { line: 'средний чек', about: 'Или «средний чек в атб»', kind: 'answer' },
    { line: 'что оплатить на этой неделе', about: 'Или «завтра», «в январе»', needs: 'payments', kind: 'answer', maybe: true },
    { line: 'какой лимит на еду', about: 'Сколько осталось и потрачено', needs: 'budget', kind: 'answer', maybe: true },
    { line: 'самая большая трата за год', about: 'Пять самых крупных', kind: 'answer' },
    { line: 'траты больше 1000 за год', about: 'Список и общая сумма', kind: 'answer', maybe: true },
    { line: 'в каком месяце потратил больше всего', about: 'За последние 12 месяцев', kind: 'answer' },
    { line: 'что подорожало', about: 'Подписки, которые стали дороже', kind: 'answer', maybe: true },
    { line: 'сколько могу потратить до зарплаты', about: 'Без платежей и отложенного', kind: 'answer' },
    { line: 'хватит ли денег до конца месяца', about: 'Если тратить как обычно', kind: 'answer', maybe: true },
    { line: 'сколько трачу в неделю', about: 'В среднем и сейчас', kind: 'answer', maybe: true },
    { line: '100 долларов в гривнах', about: 'По курсу приложения', needs: 'currency', kind: 'answer', maybe: true },
    { line: 'когда накоплю на отпуск', about: 'По вашим взносам', needs: 'goals', kind: 'answer' },
    { line: 'на что я трачу больше всего', about: 'Пять главных категорий', kind: 'answer' },
    { line: 'сравни этот месяц с прошлым', about: 'Разница и что изменилось', kind: 'answer' },
  ] },
  { title: 'Настроить', items: [
    { line: 'добавь категорию питомцы', about: 'Или «создай счёт приват»', kind: 'setup' },
    { line: 'переименуй еду в продукты', about: 'Категорию, счёт или цель', kind: 'setup' },
    { line: 'перенеси кофе в транспорт', about: 'Все такие записи сразу', kind: 'setup' },
  ] },
  { title: 'Поправить', items: [
    { line: 'исправь последнюю на 350', about: 'Покажет, что изменится', kind: 'fix' },
    { line: 'лимит на еду 5000', about: 'Задаст или изменит лимит', needs: 'budget', kind: 'cap' },
    { line: 'удали последнюю', about: 'Или «удали атб», «удали кофе за вчера»', kind: 'drop' },
    { line: 'отмени последнюю', about: 'Покажет запись и спросит', kind: 'drop' },
    { line: 'повтори вчера', about: 'Те же траты, но сегодня', kind: 'again' },
  ] },
];

export const phrasesFor = (data) => PHRASES
  .map((g) => ({ ...g, items: g.items.filter((x) => !x.needs || isOn(data, x.needs)) }))
  .filter((g) => g.items.length);
