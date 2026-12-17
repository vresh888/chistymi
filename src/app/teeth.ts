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

// ---------- «Рот» в приложении: две дуги ----------

const ARCH_SIZE: Record<ToothKind, [w: number, d: number]> = {
  molar: [33, 29],
  pre: [25, 25],
  canine: [24, 24],
  lat: [22, 19],
  cen: [25, 20],
};

export interface ArchTooth {
  n: number;
  x: number;
  y: number;
  /** Поворот вдоль дуги, градусы. */
  angle: number;
  w: number;
  d: number;
  /** Скругление углов. */
  r: number;
  lx: number;
  ly: number;
}

export const ARCH_W = 343;
export const ARCH_H = 400;

/**
 * Зубы «прямоугольником со срезанными углами» (выбрал владелец 17.12.2026): боковые зубы стоят
 * вертикальными столбиками, клыки на углах, передние — прямой линией. Верхняя челюсть сверху,
 * нижняя — зеркально снизу; слева правая сторона пациента, как врач его видит.
 */
const BOX_UPPER: Record<'perm' | 'milk', [number, number][]> = {
  perm: [[60, 192], [60, 86], [106, 38], [237, 38], [283, 86], [283, 192]],
  milk: [[84, 188], [84, 100], [124, 58], [219, 58], [259, 100], [259, 188]],
};

export function archLayout(milk: boolean): ArchTooth[] {
  const scale = milk ? 1.18 : 0.97;
  const out: ArchTooth[] = [];
  const upper = BOX_UPPER[milk ? 'milk' : 'perm'];
  const rows = [
    { teeth: milk ? UPPER_MILK : UPPER, line: upper, outward: -1 },
    { teeth: milk ? LOWER_MILK : LOWER, line: upper.map(([x, y]) => [x, ARCH_H - y] as [number, number]), outward: 1 },
  ];
  for (const { teeth, line, outward } of rows) {
    const segs: { x1: number; y1: number; x2: number; y2: number; len: number; from: number }[] = [];
    let total = 0;
    for (let i = 1; i < line.length; i++) {
      const [x1, y1] = line[i - 1]!;
      const [x2, y2] = line[i]!;
      const len = Math.hypot(x2 - x1, y2 - y1);
      segs.push({ x1, y1, x2, y2, len, from: total });
      total += len;
    }
    const widths = teeth.map((n) => ARCH_SIZE[toothKind(n)][0] * scale);
    const gap = (total - widths.reduce((a, w) => a + w, 0)) / (teeth.length + 1);
    let pos = gap;
    teeth.forEach((n, i) => {
      const k = toothKind(n);
      const w = widths[i]!;
      const d = ARCH_SIZE[k][1] * scale;
      const c = pos + w / 2;
      pos += w + gap;
      const sg = segs.find((g) => c <= g.from + g.len) ?? segs[segs.length - 1]!;
      const f = (c - sg.from) / sg.len;
      const x = sg.x1 + (sg.x2 - sg.x1) * f;
      const y = sg.y1 + (sg.y2 - sg.y1) * f;
      const angle = (Math.atan2(sg.y2 - sg.y1, sg.x2 - sg.x1) * 180) / Math.PI;
      // Номер — снаружи, по перпендикуляру к линии зубов.
      const nx = -Math.sin((angle * Math.PI) / 180);
      const ny = Math.cos((angle * Math.PI) / 180);
      const off = (d / 2 + 11) * outward;
      out.push({ n, x, y, angle, w, d, r: k === 'molar' ? 8 : 6, lx: x + nx * off, ly: y + ny * off });
    });
  }
  return out;
}
