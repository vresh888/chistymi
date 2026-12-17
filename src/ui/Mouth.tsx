// «Рот»: зубы двумя строками, как зубная формула в медкарте (выбрал владелец 17.12.2026),
// но настоящей формы — контуры из атласа Грея, те же, что в PDF. Слева правая сторона пациента.
// Нажатие на зуб выбирает его или снимает выбор. На зубах — метки работ из плана.

import { formulaTeeth } from '../app/atlasChart';
import { type Mark, MARK_COLOR } from '../app/teeth';

interface Props {
  milk: boolean;
  selected: number[];
  marks: Map<number, Mark[]>;
  onToggle?: (n: number) => void;
  /** Уменьшенная схема без нажатий. */
  compact?: boolean;
}

/** Ширина схемы на экране телефона, px: по ней считаются размеры номеров и меток. */
const SCREEN_W = 343;
const ROW_GAP = 150; // просвет между верхней и нижней строкой, в единицах рисунка

export function Mouth({ milk, selected, marks, onToggle, compact }: Props) {
  const { teeth, mid } = formulaTeeth(milk, ROW_GAP);
  const sidePx = 16; // место под «П» и «Л»
  const u = (2 * mid) / (SCREEN_W - 2 * sidePx); // единиц рисунка в одном пикселе
  const font = 10.5 * u;
  const up = teeth.filter((t) => t.upper);
  const lo = teeth.filter((t) => !t.upper);
  const upTop = Math.min(...up.map((t) => t.top));
  const upBottom = Math.max(...up.map((t) => t.bottom));
  const loTop = Math.min(...lo.map((t) => t.top));
  const loBottom = Math.max(...lo.map((t) => t.bottom));
  const midY = (upBottom + loTop) / 2;
  const upNumY = upTop - 6 * u;
  const loNumY = loBottom + 6 * u + font;
  const x0 = -sidePx * u;
  const y0 = upNumY - font - 4 * u;
  const w = 2 * mid + 2 * sidePx * u;
  const h = loNumY + 6 * u - y0;

  return (
    <svg
      class="mouth-svg"
      viewBox={`${x0} ${y0} ${w} ${h}`}
      width="100%"
      style={compact ? { maxHeight: 160 } : undefined}
      role="group"
      aria-label={milk ? 'Молочные зубы' : 'Зубы'}
    >
      <path d={`M0,${midY} H${2 * mid}`} class="mouth-line" />
      <path d={`M${mid},${upTop} V${loBottom}`} class="mouth-line" />
      <text x={x0 + 3 * u} y={midY + font * 0.35} class="mouth-side" style={{ fontSize: font }}>П</text>
      <text x={2 * mid + 4 * u} y={midY + font * 0.35} class="mouth-side" style={{ fontSize: font }}>Л</text>
      {teeth.map((t) => {
        const sel = selected.includes(t.n);
        const m = marks.get(t.n) ?? [];
        const dots = m.filter((k) => k !== 'crown' && k !== 'out');
        const crownH = (t.bottom - t.top) * 0.38;
        const crownTop = t.upper ? t.bottom - crownH : t.top;
        const s = 9 * u; // размер метки
        return (
          <g
            key={t.n}
            class={'tooth' + (sel ? ' sel' : '')}
            role={onToggle ? 'button' : undefined}
            aria-pressed={onToggle ? sel : undefined}
            aria-label={onToggle ? 'Зуб ' + t.n : undefined}
            tabIndex={onToggle ? 0 : undefined}
            onClick={onToggle ? () => onToggle(t.n) : undefined}
            onKeyDown={
              onToggle
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onToggle(t.n);
                    }
                  }
                : undefined
            }
          >
            {/* Невидимая увеличенная область нажатия: весь столбик с номером. */}
            <rect
              x={t.left - 3 * u}
              y={t.upper ? upNumY - font : midY}
              width={t.right - t.left + 6 * u}
              height={t.upper ? midY - upNumY + font : loNumY - midY}
              fill="transparent"
            />
            <path class="tooth-body" transform={t.transform} d={t.d} />
            <path class="tooth-line" d={t.inner} />
            {m.includes('crown') && (
              <rect
                x={t.left - u}
                y={crownTop - u}
                width={t.right - t.left + 2 * u}
                height={crownH + 2 * u}
                rx={4 * u}
                fill="none"
                stroke={MARK_COLOR.crown}
                stroke-width={2.5}
                vector-effect="non-scaling-stroke"
              />
            )}
            {dots.map((k, i) => {
              const ox = t.cx + (dots.length > 1 ? (i - (dots.length - 1) / 2) * s : 0);
              return k === 'fill' ? (
                <rect x={ox - s / 2} y={t.cy - s / 2} width={s} height={s} rx={2 * u} fill={MARK_COLOR.fill} />
              ) : (
                <circle cx={ox} cy={t.cy} r={s / 2} fill={MARK_COLOR[k]} />
              );
            })}
            {m.includes('out') && (
              <path
                d={`M${t.cx - 6 * u},${t.cy - 6 * u} L${t.cx + 6 * u},${t.cy + 6 * u} M${t.cx + 6 * u},${t.cy - 6 * u} L${t.cx - 6 * u},${t.cy + 6 * u}`}
                stroke={MARK_COLOR.out}
                stroke-width={3}
                stroke-linecap="round"
                vector-effect="non-scaling-stroke"
              />
            )}
            <text x={(t.left + t.right) / 2} y={t.upper ? upNumY : loNumY} class="tooth-num" style={{ fontSize: font }}>
              {t.n}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
