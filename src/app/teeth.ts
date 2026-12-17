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
// ---------- Схема для PDF: зубы сбоку, как на бумажном бланке ----------

function sidePath(k: ToothKind, w: number, h: number): string {
  const P = (x: number, y: number) => `${(x * w).toFixed(1)},${(y * h).toFixed(1)}`;
  if (k === 'molar')
    return `M${P(0.12, 0.6)} L${P(0.14, 0.12)} Q${P(0.22, 0)} ${P(0.3, 0.12)} L${P(0.42, 0.44)} Q${P(0.5, 0.38)} ${P(0.58, 0.44)} L${P(0.7, 0.12)} Q${P(0.78, 0)} ${P(0.86, 0.12)} L${P(0.88, 0.6)} Q${P(0.98, 0.72)} ${P(0.93, 0.93)} Q${P(0.82, 1.02)} ${P(0.68, 0.95)} Q${P(0.5, 1.03)} ${P(0.32, 0.95)} Q${P(0.18, 1.02)} ${P(0.07, 0.93)} Q${P(0.02, 0.72)} ${P(0.12, 0.6)} Z`;
  if (k === 'pre')
    return `M${P(0.2, 0.6)} C${P(0.2, 0.3)} ${P(0.4, 0.02)} ${P(0.5, 0)} C${P(0.6, 0.02)} ${P(0.8, 0.3)} ${P(0.8, 0.6)} Q${P(0.94, 0.72)} ${P(0.88, 0.92)} Q${P(0.75, 1.02)} ${P(0.5, 0.94)} Q${P(0.25, 1.02)} ${P(0.12, 0.92)} Q${P(0.06, 0.72)} ${P(0.2, 0.6)} Z`;
  if (k === 'canine')
    return `M${P(0.2, 0.58)} C${P(0.18, 0.25)} ${P(0.4, 0)} ${P(0.5, 0)} C${P(0.6, 0)} ${P(0.82, 0.25)} ${P(0.8, 0.58)} Q${P(0.92, 0.78)} ${P(0.5, 1)} Q${P(0.08, 0.78)} ${P(0.2, 0.58)} Z`;
  return `M${P(0.22, 0.58)} C${P(0.22, 0.28)} ${P(0.42, 0.03)} ${P(0.5, 0.02)} C${P(0.58, 0.03)} ${P(0.78, 0.28)} ${P(0.78, 0.58)} L${P(0.84, 0.92)} Q${P(0.84, 1)} ${P(0.76, 1)} L${P(0.24, 1)} Q${P(0.16, 1)} ${P(0.16, 0.92)} Z`;
}

const SIDE_W: Record<ToothKind, number> = { molar: 44, pre: 36, canine: 36, lat: 33, cen: 35 };

/** Рисунок зубов для PDF (SVG-строка) с номерами. */
export function sideChart(marks: Map<number, Mark[]>, milk: boolean): { svg: string; width: number; height: number } {
  const width = 690; // 16 зубов: 676 и поля
  const H = milk ? 80 : 92;
  const gap = 4;
  const scale = milk ? 1.15 : 1;
  const rows = [
    { teeth: milk ? UPPER_MILK : UPPER, y: 18, flip: false },
    { teeth: milk ? LOWER_MILK : LOWER, y: H + 40, flip: true },
  ];
  const height = 2 * H + 58;
  let body = '';
  for (const { teeth, y, flip } of rows) {
    const need = teeth.reduce((s, n) => s + SIDE_W[toothKind(n)] * scale, 0) + gap * (teeth.length - 1);
    let x = (width - need) / 2;
    for (const n of teeth) {
      const k = toothKind(n);
      const w = SIDE_W[k] * scale;
      const tr = flip ? `translate(${x.toFixed(1)},${y + H}) scale(1,-1)` : `translate(${x.toFixed(1)},${y})`;
      body += `<path transform="${tr}" d="${sidePath(k, w, H)}" fill="#ffffff" stroke="#222222" stroke-width="1.3" stroke-linejoin="round"/>`;
      const crownY = flip ? y + H * 0.2 : y + H * 0.8;
      const cx = x + w / 2;
      for (const m of marks.get(n) ?? []) {
        const c = MARK_COLOR[m];
        if (m === 'fill') body += `<rect x="${cx - 6}" y="${crownY - 6}" width="12" height="12" fill="${c}"/>`;
        if (m === 'other') body += `<circle cx="${cx}" cy="${crownY}" r="5" fill="${c}"/>`;
        if (m === 'canal')
          body += `<path d="M${cx},${flip ? y + H * 0.42 : y + H * 0.08} L${cx},${flip ? y + H * 0.92 : y + H * 0.58}" stroke="${c}" stroke-width="4" stroke-linecap="round"/>`;
        if (m === 'crown')
          body += flip
            ? `<path d="M${x + 3},${y + H * 0.42} Q${cx},${y + H * 0.32} ${x + w - 3},${y + H * 0.42}" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/>`
            : `<path d="M${x + 3},${y + H * 0.6} Q${cx},${y + H * 0.7} ${x + w - 3},${y + H * 0.6}" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
        if (m === 'out')
          body += `<path d="M${x + 4},${y + 14} L${x + w - 4},${y + H - 14} M${x + w - 4},${y + 14} L${x + 4},${y + H - 14}" stroke="${c}" stroke-width="2.5"/>`;
      }
      body += `<text x="${cx.toFixed(1)}" y="${flip ? y + H + 15 : y - 5}" text-anchor="middle" font-size="12" font-weight="bold" fill="#222222">${n}</text>`;
      x += w + gap;
    }
  }
  body += `<path d="M${width / 2},6 L${width / 2},${height - 6}" stroke="#bbbbbb" stroke-width="1" stroke-dasharray="3 4"/>`;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`, width, height };
}
