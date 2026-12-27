// Кому подсказать про экран «Домой» и когда предложить загрузку из банка
import { addDays } from './dates.js';
import { isOn } from './features.js';
import { setting } from './settings.js';

export const HOME_KEY = 'iron-budget:home'; // подсказку закрыли на этом устройстве
export const BANK_KEY = 'iron-budget:bank-offer';

export const atHome = (win) => win.navigator.standalone === true || win.matchMedia('(display-mode: standalone)').matches;

export function homeHint(win) {
  const { userAgent = '', maxTouchPoints = 0 } = win.navigator;
  if (atHome(win)) return null;
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios';
  return /Android/.test(userAgent) ? 'android' : null;
}

const WEEK = 7;
const ENOUGH = 5;
// Новичок неделю записывал сам: теперь понятно, зачем нужна загрузка из банка
export function wantsBank(data, today) {
  const { operations } = data;
  return Boolean(setting(data, 'features').start) && isOn(data, 'bank') && operations.length >= ENOUGH
    && operations.some((o) => o.date <= addDays(today, -WEEK)) && !operations.some((o) => o.id.startsWith('mono:') || o.bank);
}
