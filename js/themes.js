// Готовые шаблоны оформления: это просто наборы настроек, дальше их можно менять.
import { ACCENT, DEFAULTS } from './settings.js';

const { name: _, size: __, ...USUAL } = DEFAULTS.look;
const own = (background, accent, accent2, rest = {}) => ({ ...USUAL, theme: 'own', background, accent, accent2, ...rest });

// [номер, название, тёмный, настройки]
export const TEMPLATES = [
  ['iron', 'Железо', true, { ...USUAL }],
  ['midnight', 'Полночь', true, own('#0a0f1f', '#5b7cfa', '#b07cff')],
  ['aurora', 'Северное сияние', true, own('#060b14', '#38e1b0', '#7b8cff', { fx: 'aurora', cards: 'glass', corners: 'extra', font: 'rounded', head: 'rounded' })],
  ['glass', 'Стекло', true, own('#0a1022', '#8ec5ff', '#c79bff', { fx: 'aurora', cards: 'glass', corners: 'extra', shadow: 'deep' })],
  ['luxury', 'Тёмная роскошь', true, own('#0b0a08', '#d4af37', '#b8860b', { head: 'serif', corners: 'soft', shadow: 'deep' })],
  ['ocean', 'Океан', true, own('#04141c', '#2bb3d9', '#4fd1c5')],
  ['forest', 'Лес', true, own('#0b120e', '#6fcf7f', '#d9b45a', { head: 'serif' })],
  ['sunset', 'Закат', true, own('#140a10', '#ff7a59', '#ff4f8b', { corners: 'extra', fx: 'gradient' })],
  ['rose', 'Розовое золото', true, own('#141012', '#e8a49c', '#d4af8f', { head: 'serif' })],
  ['cyber', 'Киберпанк', true, own('#05030c', '#00f0ff', '#ff2bd6', { fx: 'grid', corners: 'sharp', shadow: 'glow', font: 'mono', head: 'mono', motion: 'lively' })],
  ['terminal', 'Терминал', true, own('#030803', '#39ff6a', '#b6ff3b', { fx: 'lines', corners: 'sharp', shadow: 'none', font: 'mono', head: 'mono' })],
  ['graphite', 'Графит', true, own('#121315', '#a3b1c6', '#6c7a8f', { fx: 'plain', corners: 'soft', shadow: 'none', motion: 'calm' })],
  ['classic', 'Прежнее', true, own('#080808', '#b51f2b', '#b51f2b', { fx: 'plain', shadow: 'none' })],
  ['light', 'Светлый', false, { ...USUAL, theme: 'light', accent: ACCENT }],
  ['paper', 'Бумага', false, own('#f4efe6', '#b5562b', '#2f6b5e', { head: 'serif', corners: 'soft', fx: 'plain' })],
  ['mint', 'Мята', false, own('#eef8f4', '#0f8568', '#3b82f6', { font: 'rounded', head: 'rounded' })],
  ['sakura', 'Сакура', false, own('#fff1f5', '#d13f72', '#9b7bea', { font: 'rounded', head: 'rounded', corners: 'extra' })],
  ['sky', 'Небо', false, own('#eef4fe', '#2360e8', '#00a3b8', { fx: 'gradient' })],
  ['sand', 'Песок', false, own('#f7f1e8', '#99640f', '#7a9a4a', { fx: 'dots' })],
  ['nordic', 'Север', false, own('#eceff4', '#4b6d99', '#88c0d0', { corners: 'soft', motion: 'calm' })],
];

export const isTemplate = (look, template) => Object.entries(template).every(([key, value]) => look[key] === value);
