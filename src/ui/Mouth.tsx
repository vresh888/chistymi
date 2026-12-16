// «Рот»: две дуги зубов, как врач видит их у пациента. Нажатие на зуб выбирает его или снимает выбор.
// На зубах — метки работ из плана.

import { ARCH_H, ARCH_W, archLayout, type Mark, MARK_COLOR } from '../app/teeth';

interface Props {
  milk: boolean;
  selected: number[];
  marks: Map<number, Mark[]>;
  onToggle?: (n: number) => void;
  /** Уменьшенная схема без нажатий. */
  compact?: boolean;
}

export function Mouth({ milk, selected, marks, onToggle, compact }: Props) {
  const teeth = archLayout(milk);
  const cx = ARCH_W / 2;
  return (
    <svg
      class="mouth-svg"
      viewBox={`0 0 ${ARCH_W} ${ARCH_H}`}
      width="100%"
      style={compact ? { maxHeight: 250 } : undefined}
      role="group"
      aria-label={milk ? 'Молочные зубы' : 'Зубы'}
    >
      <text x={cx} y={180} class="mouth-cap">верхняя</text>
      <path d={`M${cx - 60},198 H${cx + 60}`} stroke="#c9d3e3" stroke-dasharray="3 4" />
      <text x={cx} y={228} class="mouth-cap">нижняя</text>
      <text x={12} y={202} class="mouth-side">П</text>
      <text x={ARCH_W - 20} y={202} class="mouth-side">Л</text>
      {teeth.map((t) => {
        const sel = selected.includes(t.n);
        const m = marks.get(t.n) ?? [];
        const dots = m.filter((k) => k !== 'crown' && k !== 'out');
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
            <g transform={`translate(${t.x},${t.y}) rotate(${t.angle})`}>
              {/* Невидимая увеличенная область нажатия. */}
              <rect x={-t.w / 2 - 2} y={-t.d / 2 - 6} width={t.w + 4} height={t.d + 12} fill="transparent" />
              <rect class="tooth-body" x={-t.w / 2} y={-t.d / 2} width={t.w} height={t.d} rx={t.r} />
              {t.w > 26 && <path class="tooth-groove" d={`M${-t.w / 2 + 6},0 H${t.w / 2 - 6}`} />}
              {m.includes('crown') && (
                <rect x={-t.w / 2 + 1.5} y={-t.d / 2 + 1.5} width={t.w - 3} height={t.d - 3} rx={t.r} fill="none" stroke={MARK_COLOR.crown} stroke-width={3} />
              )}
              {dots.map((k, i) => {
                const ox = dots.length > 1 ? (i - (dots.length - 1) / 2) * 9 : 0;
                return k === 'fill' ? (
                  <rect x={ox - 4.5} y={-4.5} width={9} height={9} rx={2} fill={MARK_COLOR.fill} />
                ) : (
                  <circle cx={ox} cy={0} r={4.5} fill={MARK_COLOR[k]} />
                );
              })}
              {m.includes('out') && <path d="M-7,-7 L7,7 M7,-7 L-7,7" stroke={MARK_COLOR.out} stroke-width={3} stroke-linecap="round" />}
            </g>
            <text x={t.lx} y={t.ly + 3.5} class="tooth-num">
              {t.n}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
