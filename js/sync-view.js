// Перенос между устройствами через зашифрованный файл.
import { el } from './shell.js';
import { button, card, fact, text } from './ui.js';
import { chips, field } from './forms.js';
import { formatMoney } from './money.js';
import { MIN_PASSWORD } from './sync.js';

const PRIVACY = 'Записи шифруются на устройстве, код на сервер не уходит. Сервер видит только сколько записей, их размер и когда они менялись. Ключ monobank и код на экран не передаются.';

function cloudCards(doc, { cloud, cloudForm: f, push }, actions) {
  if (cloud.on) {
    const at = cloud.at && new Date(cloud.at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    return [
      card(doc, 'Автоматически: включено',
        cloud.error ? el(doc, 'p', { class: 'error', role: 'alert' }, `Не получилось: ${cloud.error}.`)
          : el(doc, 'p', { id: 'cloud-at' }, at ? `Сверено ${at}.` : 'Отправляю записи…'),
        text(doc, 'Пока приложение открыто, правки уходят сразу, а чужие приходят раз в минуту.'),
        button(doc, 'Сверить сейчас', actions.onCloudNow),
        button(doc, 'Отключить на этом устройстве', actions.onCloudOff, 'plain')),
      card(doc, 'Код для другого устройства',
        f.shown ? el(doc, 'p', { class: 'code', id: 'cloud-code' }, cloud.code) : null,
        text(doc, 'Введите его там же, в «Синхронизации». С этим кодом видны все ваши финансы: никому его не показывайте. Сохраните код: восстановить его нельзя.'),
        button(doc, f.shown ? 'Скрыть код' : 'Показать код', actions.onCloudShow, 'plain'),
        f.shown ? button(doc, 'Скопировать код', actions.onCloudCopy, 'plain') : null),
      card(doc, null, text(doc, PRIVACY),
        f.wipe ? text(doc, 'Записи на сервере удалятся, синхронизация остановится на всех устройствах. На самих устройствах всё останется.') : null,
        button(doc, f.wipe ? 'Да, удалить с сервера' : 'Удалить данные с сервера', actions.onCloudWipe, 'plain')),
    ];
  }
  if (f.check) {
    const { added, changed, removed, before, after } = f.check;
    return [card(doc, 'Подключить к этим данным?',
      el(doc, 'dl', { class: 'facts' },
        fact(doc, 'Добавится записей', String(added), 'cloud-added'),
        fact(doc, 'Изменится', String(changed), 'cloud-changed'),
        fact(doc, 'Удалится', String(removed), 'cloud-removed'),
        fact(doc, 'Остаток сейчас', formatMoney(before)),
        fact(doc, 'Остаток станет', formatMoney(after), 'cloud-after')),
      text(doc, 'Показано для этого устройства. Прежние данные можно будет вернуть в «Ещё».'),
      button(doc, 'Подключить', actions.onCloudStart),
      button(doc, 'Отмена', actions.onCloudCancel, 'plain'))];
  }
  if (!f.open) {
    return [card(doc, 'Автоматически',
      text(doc, 'Записи сами появляются на всех ваших устройствах через ваш собственный сервер. Это для опытных: сервер нужно один раз настроить с компьютера. Без него переносите записи файлом — ниже.'),
      button(doc, 'Настроить', actions.onCloudOpen, 'plain'))];
  }
  if (!f.url && push.url) f.url = push.url.split('/').pop();
  return [el(doc, 'form', { class: 'card', novalidate: '', submit: (e) => { e.preventDefault(); actions.onCloudStart(); } },
    el(doc, 'h2', {}, 'Автоматически'),
    field(doc, f, 'url', 'Адрес вашего сервера — тот же, что у уведомлений', { id: 'cloud-url', type: 'url', inputmode: 'url', autocapitalize: 'off', placeholder: 'Вставьте адрес целиком' }),
    chips(doc, f, 'how', 'Это устройство', [['create', 'Первое'], ['join', 'Есть код']], actions.onCloudDraw),
    f.how === 'join' ? field(doc, f, 'code', 'Код с другого устройства', { id: 'cloud-join', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', placeholder: 'IB-XXXX-XXXX-XXXX-XXXX-XXXX' }) : null,
    f.how === 'join' ? text(doc, 'Записи с обоих устройств объединятся. Прежние данные можно будет вернуть в «Ещё».') : null,
    f.error ? el(doc, 'p', { class: 'error', role: 'alert' }, f.error) : null,
    el(doc, 'button', { class: 'button', type: 'submit' }, 'Включить'),
    text(doc, PRIVACY))];
}

export function syncPage(doc, state, actions) {
  const { sync } = state;
  if (sync.pending) {
    const { added, changed, removed } = sync.pending.count;
    return [card(doc, 'Объединить с этим файлом?',
      el(doc, 'dl', { class: 'facts' },
        fact(doc, 'Добавится записей', String(added), 'added'),
        fact(doc, 'Изменится', String(changed), 'changed'),
        fact(doc, 'Удалится', String(removed), 'removed')),
      text(doc, 'Если запись меняли на обоих устройствах, останется более поздняя правка. Прежние данные можно будет вернуть в «Ещё».'),
      button(doc, 'Объединить', actions.onSyncMerge),
      button(doc, 'Отмена', actions.onSyncCancel, 'plain'))];
  }
  const input = el(doc, 'input', { type: 'file', id: 'sync-file', accept: '.json,application/json', change: (e) => actions.onSyncFile(e.target.files[0]) });
  return [
    ...cloudCards(doc, state, actions),
    el(doc, 'h2', { class: 'group' }, 'Через файл'),
    card(doc, 'Пароль',
      field(doc, sync, 'password', `Одинаковый на всех устройствах, от ${MIN_PASSWORD} знаков`,
        { type: sync.visible ? 'text' : 'password', autocapitalize: 'off', spellcheck: 'false' }),
      button(doc, sync.visible ? 'Скрыть пароль' : 'Показать пароль', actions.onSyncVisible, 'plain'),
      text(doc, 'Приложение не хранит пароль. Если забыть его, файл открыть не получится, но данные на устройстве останутся.')),
    card(doc, '1. Взять с другого устройства',
      text(doc, 'Откройте файл, который сохранили там. Записи объединятся.'),
      el(doc, 'label', { class: 'button plain' }, 'Открыть файл', input)),
    card(doc, '2. Передать на другое устройство',
      text(doc, 'Сохраните файл в iCloud или отправьте себе: без пароля его не прочитать.'),
      button(doc, 'Сохранить зашифрованный файл', actions.onSyncSave)),
  ];
}
