// Даты для экрана: «сегодня» по часам телефона и подписи по-русски.

import { addDays } from '../calc/calc';
import type { IsoDate } from '../calc/types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toIso(d: Date): IsoDate {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

export const todayIso = (): IsoDate => toIso(new Date());

function local(date: IsoDate): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

/** «среда, 16 декабря» */
export const longDate = (date: IsoDate): string =>
  local(date).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

/** «16 декабря» */
export const shortDate = (date: IsoDate): string =>
  local(date).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

/** «пт, 18 декабря» */
export const weekdayShort = (date: IsoDate): string =>
  local(date).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });

/** Сегодня / Завтра / Вчера / «16 декабря». */
export function dayTitle(date: IsoDate, today: IsoDate): string {
  if (date === today) return 'Сегодня';
  if (date === addDays(today, 1)) return 'Завтра';
  if (date === addDays(today, -1)) return 'Вчера';
  return shortDate(date);
}

/** «сегодня», «завтра», «в пятницу, 18 декабря» — для текста напоминания. */
export function whenPhrase(date: IsoDate, today: IsoDate): string {
  if (date === today) return 'сегодня';
  if (date === addDays(today, 1)) return 'завтра';
  return longDate(date);
}
