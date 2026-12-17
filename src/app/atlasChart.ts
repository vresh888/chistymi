// Зубы из атласа Грея (atlasTeeth.ts): рисунок для PDF (sideChart) и расстановка для схемы в «Планах» (formulaTeeth).

import { type AtlasTooth, MILK_TEETH, PERM_TEETH } from './atlasTeeth';
import { type Mark, MARK_COLOR } from './teeth';

const INK = '#000000';
const LINE = 7; // толщина контура
const FONT = 72; // размер номеров
const GAP = 60; // промежуток между правой и левой половиной

/** Номер зуба с другой стороны челюсти: 18 → 28, 48 → 38, 61 → 51, 71 → 81. */
const mirrorNumber = (n: number) => {
  const q = Math.floor(n / 10);
  const other: Record<number, number> = { 1: 2, 2: 1, 3: 4, 4: 3, 5: 6, 6: 5, 7: 8, 8: 7 };
  return other[q]! * 10 + (n % 10);
};

interface Placed {
  n: number;
  t: AtlasTooth;
  /** x' = a + s·x, где s = 1 или −1 (зеркально). */
  a: number;
  s: 1 | -1;
  upper: boolean;
}

function marksSvg(p: Placed, marks: Mark[]): string {
  const [, , , , x0, y0, x1, y1, cx, cy, cw] = p.t;
  const X = (x: number) => (p.a + p.s * x).toFixed(0);
  const H = y1 - y0;
  const left = Math.min(+X(x0), +X(x1)), right = Math.max(+X(x0), +X(x1));
  const side = Math.max(60, Math.min(100, cw * 0.42));
  let s = '';
  for (const m of marks) {
    const c = MARK_COLOR[m];
    // Лечение — зелёный кружок (решил владелец), «другое» — пустое колечко.
    if (m === 'fill') s += `<circle cx="${X(cx)}" cy="${cy}" r="${(side * 0.55).toFixed(0)}" fill="${c}"/>`;
    if (m === 'other') s += `<circle cx="${X(cx)}" cy="${cy}" r="${(side * 0.45).toFixed(0)}" fill="none" stroke="${c}" stroke-width="16"/>`;
    if (m === 'canal') {
      const a = p.upper ? cy - side * 0.7 : cy + side * 0.7;
      const b = p.upper ? y0 + H * 0.12 : y1 - H * 0.12;
      s += `<path d="M${X(cx)},${a.toFixed(0)} L${X((x0 + x1) / 2)},${b.toFixed(0)}" stroke="${c}" stroke-width="18" stroke-linecap="round"/>`;
    }
    if (m === 'crown') {
      const h = H * 0.38;
      const top = p.upper ? y1 - h : y0;
      s += `<rect x="${left - 8}" y="${(top - 8).toFixed(0)}" width="${right - left + 16}" height="${(h + 16).toFixed(0)}" rx="40" fill="none" stroke="${c}" stroke-width="14"/>`;
    }
    if (m === 'out') {
      const a = p.upper ? y1 + 15 : y0 - 15;
      const b = p.upper ? y1 - H * 0.6 : y0 + H * 0.6;
      s += `<path d="M${left - 20},${a.toFixed(0)} L${right + 20},${b.toFixed(0)} M${right + 20},${a.toFixed(0)} L${left - 20},${b.toFixed(0)}" stroke="${c}" stroke-width="14"/>`;
    }
  }
  return s;
}

/** Линия внутри зуба, как на бланке: граница коронки и корня. */
function innerSvg(p: Placed, milk: boolean): string {
  return `<path d="${innerPath(p, milk)}" fill="none" stroke="${INK}" stroke-width="${LINE}"/>`;
}

function innerPath(p: Placed, milk: boolean): string {
  const [n, , , , x0, y0, x1, y1, , , cw, edges] = p.t;
  const d = n % 10;
  const molar = milk ? d >= 4 : d >= 6;
  const kind = molar ? 'molar' : !milk && d >= 4 ? 'pre' : d === 3 ? 'canine' : 'inc';
  const k = { molar: 2, pre: 4, canine: 3, inc: 5 }[kind]; // 32, 36, 34, 38 % длины
  const y = edges[k * 3]!, l = edges[k * 3 + 1]!, r = edges[k * 3 + 2]!;
  const H = y1 - y0;
  const toRoot = p.upper ? -1 : 1;
  const X = (v: number) => (p.a + p.s * v).toFixed(0);
  const mid = (l + r) / 2;
  // Развилку корней внутри верхних моляров владелец попросил убрать (17.12.2026).
  return `M${X(l)},${y} Q${X(mid)},${(y + toRoot * H * 0.07).toFixed(0)} ${X(r)},${y}`;
}

/** Все зубы челюстей на своих местах: слева правая сторона пациента, как врач его видит. */
function placeAll(milk: boolean): { placed: Placed[]; mid: number } {
  const src = milk ? MILK_TEETH : PERM_TEETH;
  const X0 = Math.min(...src.map((t) => t[4]));
  const X1 = Math.max(...src.map((t) => t[6]));
  const half = X1 - X0;
  const mid = half + GAP / 2;
  const midY = (Math.min(...src.map((t) => t[5])) + Math.max(...src.map((t) => t[7]))) / 2;

  // Постоянные нарисованы правой стороной (моляры слева на листе), молочные — левой (резцы слева).
  const placed: Placed[] = [];
  for (const t of src) {
    const n = t[0];
    const upper = (t[5] + t[7]) / 2 < midY;
    if (!milk) {
      placed.push({ n, t, a: -X0, s: 1, upper });
      placed.push({ n: mirrorNumber(n), t, a: 2 * mid + X0, s: -1, upper });
    } else {
      placed.push({ n, t, a: mid + GAP / 2 - X0, s: 1, upper });
      placed.push({ n: mirrorNumber(n), t, a: mid - GAP / 2 + X0, s: -1, upper });
    }
  }
  return { placed, mid };
}

/** Зуб для схемы в приложении: контур, линия «коронка/корень», рамка и коронка (в единицах рисунка). */
export interface ChartTooth {
  n: number;
  upper: boolean;
  /** Контур и его transform. */
  d: string;
  transform: string;
  inner: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Середина коронки и её ширина — для меток. */
  cx: number;
  cy: number;
  cw: number;
}

/**
 * Зубы двумя строками, как зубная формула в медкарте (выбрал владелец 17.12.2026),
 * но настоящей формы — те же контуры атласа, что в PDF. rowGap — просвет между верхней и нижней строкой.
 */
export function formulaTeeth(milk: boolean, rowGap: number): { teeth: ChartTooth[]; mid: number } {
  const all = placeAll(milk).placed;
  // Ровные столбики, как в зубной формуле: каждый зуб по центру своего столбика, номера не слипаются.
  const k = milk ? 5 : 8;
  const col = Math.max(...all.map((p) => p.t[6] - p.t[4])) * 1.06;
  const half = col * 0.3; // просвет между правой и левой половиной
  const mid = k * col + half / 2;
  const centerOf = (p: Placed) => p.a + (p.s * (p.t[4] + p.t[6])) / 2;
  const placed: Placed[] = [];
  for (const upper of [true, false]) {
    const row = all.filter((p) => p.upper === upper).sort((a, b) => centerOf(a) - centerOf(b));
    row.forEach((p, i) => {
      const c = col * (i + 0.5) + (i >= k ? half : 0);
      placed.push({ ...p, a: c - (p.s * (p.t[4] + p.t[6])) / 2 });
    });
  }
  const teeth = placed.map((p): ChartTooth => {
    const [, d, x, y, x0, y0, x1, y1, cx, cy, cw] = p.t;
    const dy = p.upper ? 0 : rowGap;
    const tr = p.s === 1 ? `translate(${p.a + x},${y + dy})` : `translate(${p.a - x},${y + dy}) scale(-1,1)`;
    const l = p.a + p.s * x0, r = p.a + p.s * x1;
    return {
      n: p.n,
      upper: p.upper,
      d,
      transform: tr,
      inner: innerPath(p, milk),
      left: Math.min(l, r),
      right: Math.max(l, r),
      top: y0 + dy,
      bottom: y1 + dy,
      cx: p.a + p.s * cx,
      cy: cy + dy,
      cw,
    };
  });
  return { teeth, mid };
}

/** Рисунок зубов для PDF (SVG-строка) с номерами и метками работ. */
export function sideChart(marks: Map<number, Mark[]>, milk: boolean): { svg: string; width: number; height: number } {
  const { placed, mid } = placeAll(milk);

  let body = '';
  let minY = Infinity, maxY = -Infinity;
  for (const p of placed) {
    const [, d, x, y, x0, y0, x1, y1] = p.t;
    const tr = p.s === 1 ? `translate(${p.a + x},${y})` : `translate(${p.a - x},${y}) scale(-1,1)`;
    body += `<path transform="${tr}" d="${d}" fill="#ffffff" stroke="${INK}" stroke-width="${LINE}" stroke-linejoin="round"/>`;
    body += innerSvg(p, milk);
    body += marksSvg(p, marks.get(p.n) ?? []);
    const nx = p.a + (p.s * (x0 + x1)) / 2;
    const ny = p.upper ? y0 - 22 : y1 + FONT + 4;
    body += `<text x="${nx.toFixed(0)}" y="${ny}" text-anchor="middle" font-family="Arimo" font-size="${FONT}" font-weight="bold" fill="${INK}">${p.n}</text>`;
    minY = Math.min(minY, ny - FONT);
    maxY = Math.max(maxY, ny + 16);
  }
  const width = Math.round(2 * mid + 20), height = Math.round(maxY - minY);
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="-10 ${Math.round(minY)} ${width} ${height}">${body}</svg>`,
    width,
    height,
  };
}
