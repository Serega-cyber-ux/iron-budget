// Страница «Уведомления».
import { el } from './shell.js';
import { button, card, text } from './ui.js';
import { isOn } from './features.js';
import { chips, field, form } from './forms.js';
import { BEFORE, DAILY, LIMITS, MONTHLY, NAMES, REPEATS } from './remind.js';

const PRIVACY = 'На ваш сервер уходят только время и текст напоминаний: названия платежей, имена в долгах, а если вы это выбрали — категория лимита и суммы за месяц. И технический адрес, по которому уведомление находит этот телефон. Счета и операции остаются на устройстве.';

function options(doc, draft, actions, lock, budget) {
  const change = actions.onPushSetting;
  const time = (name, label) => field(doc, draft, name, label, { type: 'time' }, () => change());
  return card(doc, 'О чём напоминать',
    chips(doc, draft, 'before', 'Платежи и долги', BEFORE, change),
    time('time', 'Во сколько'),
    chips(doc, draft, 'daily', 'Вечером напоминать записать траты', DAILY, change),
    draft.daily === 'on' ? time('dailyTime', 'Во сколько вечером') : null,
    chips(doc, draft, 'monthly', 'Итоги месяца 1-го числа', MONTHLY, change),
    draft.monthly === 'sums' ? text(doc, 'Суммы — на момент, когда вы последний раз открывали приложение.') : null,
    budget ? chips(doc, draft, 'limits', 'Лимит категории на исходе — утром следующего дня', LIMITS, change) : null,
    chips(doc, draft, 'repeat', 'Платежи и долги: повторять, пока не откроете, каждые 10 минут', REPEATS, change),
    chips(doc, draft, 'names', 'Платежи и долги: текст уведомления', NAMES, change),
    lock.on && (draft.names === 'full' || draft.limits === 'full' || draft.monthly === 'sums') ? text(doc, 'Код на экран уведомления не прячет: названия и суммы видны на заблокированном телефоне.') : null);
}

export function pushPage(doc, { data, draft, push, lock }, actions, page) {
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
      options(doc, draft, actions, lock, isOn(data, 'budget')),
      card(doc, null, text(doc, PRIVACY)),
    ];
  }
  if (!push.supported) {
    return [card(doc, 'Здесь не получится', text(doc, 'Этот браузер не поддерживает уведомления. На iPhone откройте приложение значком с экрана «Домой», а не в Safari.'))];
  }
  return [
    el(doc, 'section', { class: 'card', id: 'push-honest' }, el(doc, 'h2', {}, 'Для опытных: нужен свой сервер'),
      text(doc, 'Сам телефон не умеет напоминать, пока приложение закрыто: сообщение должен прислать сервер. Общего сервера у Iron Budget нет, чтобы ваши данные никому не достались.'),
      text(doc, 'Свой сервер настраивают один раз с компьютера, в бесплатном аккаунте Cloudflare. Если он уже работает для WINTER ARC, подойдёт он же.'),
      text(doc, 'Без сервера ничего не теряется: сроки платежей и долгов видны на «Обзоре», когда вы открываете приложение.')),
    form(doc, draft, actions.onPushOn, page.back,
      el(doc, 'h2', {}, 'Подключение'),
      text(doc, 'Вставьте адрес своего сервера, и уведомления включатся.'),
      field(doc, draft, 'url', 'Адрес сервера', { type: 'url', inputmode: 'url', autocapitalize: 'off', placeholder: 'Вставьте адрес целиком' })),
    options(doc, draft, actions, lock, isOn(data, 'budget')),
    card(doc, null, text(doc, PRIVACY)),
  ];
}
