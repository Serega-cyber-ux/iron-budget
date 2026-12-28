// Чек по QR-коду. Код читаем на самом устройстве: ни фото, ни ссылка никуда не уходят.
import { isDate } from './dates.js';
import { FormError } from './edit.js';
import { parseMoney } from './money.js';

const SIDES = [1000, 1600, 700, 2400]; // код бывает и во всё фото, и маленьким внизу длинного чека

// Налоговая кладёт в код ссылку …/cashregs/check?…&date=20260904&time=1130&sm=780.00
export function parseReceipt(text, today) {
  let params;
  try { params = new Map([...new URL(String(text).trim()).searchParams].map(([k, v]) => [k.toLowerCase(), v.trim()])); } catch { params = new Map(); }
  const sum = /^\d+([.,]\d{1,2})?$/.test(params.get('sm') ?? '') ? parseMoney(params.get('sm')) : null;
  if (!sum) throw new FormError('В этом коде нет суммы. Подходит код с кассового чека, где есть ссылка на сайт налоговой.');
  const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(params.get('date') ?? '');
  const date = m && `${m[1]}-${m[2]}-${m[3]}`;
  return { amount: sum, date: date && isDate(date) && date <= today ? date : today, dated: Boolean(date && isDate(date) && date <= today) };
}

const picture = (win, file) => new Promise((resolve, reject) => {
  const url = win.URL.createObjectURL(file);
  const image = new win.Image();
  const end = (act) => () => { win.URL.revokeObjectURL(url); act(image); };
  image.onload = end(resolve);
  image.onerror = end(() => reject(new FormError('Не получилось открыть фото. Попробуйте снять чек ещё раз.')));
  image.src = url;
});

export async function readReceipt(win, file) {
  const image = await picture(win, file);
  let find;
  try { ({ default: find } = await import('./vendor/jsqr.js')); } catch { throw new FormError('Чтение чеков ещё не скачалось. Подключитесь к интернету и попробуйте снова.'); }
  const canvas = win.document.createElement('canvas');
  const long = Math.max(image.naturalWidth, image.naturalHeight);
  const tried = new Set();
  for (const side of SIDES) {
    const scale = Math.min(1, side / long);
    if (tried.has(scale)) continue;
    tried.add(scale);
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; // прозрачная картинка стала бы чёрной
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const code = find(data, width, height);
    if (code?.data) return code.data;
    await new Promise((next) => { win.setTimeout(next); }); // экран не должен замирать
  }
  throw new FormError('Не вижу QR-код. Снимите его ближе, ровно и без бликов.');
}
