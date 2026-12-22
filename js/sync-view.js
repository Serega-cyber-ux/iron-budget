// Перенос между устройствами через зашифрованный файл.
import { el } from './shell.js';
import { button, card, fact, text } from './ui.js';
import { field } from './forms.js';
import { MIN_PASSWORD } from './sync.js';

export function syncPage(doc, { sync }, actions) {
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
