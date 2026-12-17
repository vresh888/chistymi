// Схема зубов: номера по международной схеме (FDI), виды зубов, метки работ,
// расположение на «рту» в приложении и рисунок для PDF.

import type { AppData, Plan } from '../calc/types';

export const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
export const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
export const UPPER_MILK = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
export const LOWER_MILK = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];

export const isMilk = (n: number) => n >= 51;

export type ToothKind = 'molar' | 'pre' | 'canine' | 'lat' | 'cen';

export function toothKind(n: number): ToothKind {
  const d = n % 10;
  if (isMilk(n)) return d >= 4 ? 'molar' : d === 3 ? 'canine' : d === 2 ? 'lat' : 'cen';
  return d >= 6 ? 'molar' : d >= 4 ? 'pre' : d === 3 ? 'canine' : d === 2 ? 'lat' : 'cen';
}

/** '16, 26' → [16, 26]; «весь рот» и челюсти — пусто (на отдельных зубах метки нет). */
export function teethNumbers(teeth: string): number[] {
  return teeth
    .split(/[\s,;.]+/)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 10);
}

/** Сортировка в порядке чтения номеров: 11, 12 … 48, потом молочные. */
export const sortTeeth = (list: number[]) => [...new Set(list)].sort((a, b) => a - b);

// ---------- Метки работ ----------

export type Mark = 'fill' | 'canal' | 'crown' | 'out' | 'other';

export const MARK_COLOR: Record<Mark, string> = {
  fill: '#20a35a',
  canal: '#8b3fd9',
  crown: '#e0a100',
  out: '#e0262b',
  other: '#9a7a80',
};

export const MARK_LABEL: Record<Mark, string> = {
  fill: 'лечение',
  canal: 'каналы',
  crown: 'коронка',
  out: 'удаление',
  other: 'другое',
};

/** Вид метки по названию услуги. */
export function markOf(serviceName: string): Mark {
  const s = serviceName.toLowerCase();
  if (/удален/.test(s)) return 'out';
  if (/канал/.test(s)) return 'canal';
  if (/коронк|винир|накладк/.test(s)) return 'crown';
  if (/кариес|пломб|реставрац|восстановлен|герметиз/.test(s)) return 'fill';
  return 'other';
}

/** Метки всех этапов плана по зубам. */
export function planMarks(data: AppData, plan: Plan): Map<number, Mark[]> {
  const m = new Map<number, Mark[]>();
  for (const step of plan.steps)
    for (const it of step.items) {
      const name = data.services.find((s) => s.id === it.serviceId)?.name ?? '';
      const mark = markOf(name);
      for (const n of teethNumbers(it.teeth)) {
        const list = m.get(n) ?? [];
        if (!list.includes(mark)) list.push(mark);
        m.set(n, list);
      }
    }
  return m;
}

// Схема «рот» в приложении — Mouth.tsx и formulaTeeth в atlasChart.ts (зубы двумя строками, контуры атласа).
