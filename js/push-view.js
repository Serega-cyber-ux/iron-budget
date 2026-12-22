// Страница «Уведомления».
import { el } from './shell.js';
import { button, card, text } from './ui.js';
import { chips, field, form } from './forms.js';
import { BEFORE, DAILY, NAMES, REPEATS } from './remind.js';

const PRIVACY = 'На ваш сервер уходят только время и текст напоминаний: названия платежей, имена в долгах. И технический адрес, по которому уведомление находит этот телефон. Суммы, счета и операции остаются на устройстве.';

function options(doc, draft, actions, lock) {
  const change = actions.onPushSetting;
  const time = (name, label) => field(doc, draft, name, label, { type: 'time' }, () => change());
  return card(doc, 'О чём напоминать',
    chips(doc, draft, 'before', 'Платежи и долги', BEFORE, change),
    time('time', 'Во сколько'),
    chips(doc, draft, 'daily', 'Вечером напоминать записать траты', DAILY, change),
    draft.daily === 'on' ? time('dailyTime', 'Во сколько вечером') : null,
    chips(doc, draft, 'repeat', 'Повторять, пока не откроете, каждые 10 минут', REPEATS, change),
    chips(doc, draft, 'names', 'Текст уведомления', NAMES, change),
    lock.on && draft.names === 'full' ? text(doc, 'Код на экран уведомления не прячет: названия видны на заблокированном телефоне.') : null);
}

export function pushPage(doc, { draft, push, lock }, actions, page) {
  if (push.on) {
    return [
      card(doc, 'Уведомления включены',
        push.error
          ? el(doc, 'p', { class: 'error', role: 'alert' }, `Последнее обновление не удалось: ${push.error}. Приложение повторит само.`)
          : text(doc, 'Приходят, даже когда приложение закрыто. Открывайте его хотя бы раз в два месяца: на столько вперёд рассчитаны напоминания.'),
        el(doc, 'p', { id: 'server' }, `Сервер: ${push.url.split('/').pop()}`),
        button(doc, 'Прислать проверку', actions.onPushTest),
        button(doc, 'Что на сервере', actions.onPushStatus, 'plain'),
        button(doc, 'Отключить', actions.onPushOff, 'plain')),
      options(doc, draft, actions, lock),
      card(doc, null, text(doc, PRIVACY)),
    ];
  }
  if (!push.supported) {
    return [card(doc, 'Здесь не получится', text(doc, 'Этот браузер не поддерживает уведомления. На iPhone откройте приложение значком с экрана «Домой», а не в Safari.'))];
  }
  return [
    options(doc, draft, actions, lock),
    form(doc, draft, actions.onPushOn, page.back,
      el(doc, 'h2', {}, 'Подключение'),
      text(doc, 'Подойдёт тот же сервер, что у WINTER ARC: ничего нового настраивать не нужно. Скопируйте оттуда адрес.'),
      field(doc, draft, 'url', 'Адрес сервера', { type: 'url', inputmode: 'url', autocapitalize: 'off', placeholder: 'имя.workers.dev' })),
    card(doc, null, text(doc, PRIVACY)),
  ];
}
