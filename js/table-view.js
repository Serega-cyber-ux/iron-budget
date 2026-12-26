// Страница «Таблица операций».
import { card, text } from './ui.js';
import { dateField, form, select } from './forms.js';
import { monthLabel } from './dates.js';

export function tablePage(doc, { draft, today }, actions, page) {
  const own = draft.period === 'own';
  return [
    form(doc, draft, actions.onTable, page.back,
      select(doc, draft, 'period', 'Период', [['month', monthLabel(draft.month)], ['year', `${today.slice(0, 4)} год`], ['all', 'Всё время'], ['own', 'Свой период']], () => actions.onStartDraw('period')),
      own ? dateField(doc, draft, 'from', 'С какого дня', today) : null,
      own ? dateField(doc, draft, 'to', 'По какой день', today) : null,
      select(doc, draft, 'decimal', 'Язык Excel на компьютере', [['comma', 'Русский, украинский'], ['dot', 'Английский']])),
    card(doc, null, text(doc, 'Файл откроется в Excel или Numbers. Если столбцы слиплись или суммы выглядят странно, выберите другой язык: от него зависит запись копеек (1240,50 или 1240.50). Загрузить таблицу обратно нельзя: для этого есть резервная копия.')),
  ];
}
