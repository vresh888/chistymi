// Месяц для календаря смен: сетка с понедельника и перенос смен с прошлого месяца.

import type { AppData, IsoDate } from '../calc/types';

/** 'ГГГГ-ММ' */
export type Month = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function shiftMonth(m: Month, n: number): Month {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1);
}

export function daysInMonth(m: Month): number {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/** Ячейки календаря: сначала пустые до понедельника, потом даты месяца. */
export function monthGrid(m: Month): (IsoDate | null)[] {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const firstWeekday = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7; // пн = 0
  const cells: (IsoDate | null)[] = Array.from({ length: firstWeekday }, () => null);
  for (let d = 1; d <= daysInMonth(m); d++) cells.push(m + '-' + pad(d));
  return cells;
}

export function monthTitle(m: Month): string {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  const name = new Date(y, mo - 1, 1).toLocaleDateString('ru-RU', { month: 'long' });
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export const shiftsIn = (data: AppData, m: Month): IsoDate[] => data.shifts.filter((d) => d.startsWith(m + '-'));

/**
 * Отметить в месяце `m` смены в те же числа, что в прошлом месяце.
 * Уже отмеченные смены остаются; числа, которых нет в месяце (31-е), пропускаются.
 */
export function repeatPreviousMonth(data: AppData, m: Month): AppData {
  const prev = shiftMonth(m, -1);
  const max = daysInMonth(m);
  const add = shiftsIn(data, prev)
    .map((d) => Number(d.slice(8)))
    .filter((day) => day <= max)
    .map((day) => m + '-' + pad(day));
  const next = structuredClone(data);
  next.shifts = [...new Set([...data.shifts, ...add])].sort();
  return next;
}
