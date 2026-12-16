// Календарь для выбора дня на экране «День»: месяц и год списком или стрелками, число — нажатием.

import { useState } from 'preact/hooks';
import type { AppData } from '../calc/types';
import { shortDate } from '../app/dates';
import { monthGrid, monthTitle, shiftMonth } from '../app/month';
import { IconLeft, IconRight } from './icons';
import { Sheet } from './Sheet';

const WEEK = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const MONTHS = Array.from({ length: 12 }, (_, i) => monthTitle('2026-' + String(i + 1).padStart(2, '0')));

export function DatePickerSheet({
  d,
  value,
  today,
  onPick,
  onClose,
}: {
  d: AppData;
  value: string;
  today: string;
  onPick: (date: string) => void;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(value.slice(0, 7));
  const year = Number(month.slice(0, 4));
  const mo = Number(month.slice(5, 7));
  const thisYear = Number(today.slice(0, 4));
  const years: number[] = [];
  for (let y = Math.min(thisYear - 2, year); y <= Math.max(thisYear + 2, year); y++) years.push(y);

  // Сколько записей в каждый день месяца (отменённые не считаем).
  const visits = new Map<string, number>();
  for (const a of d.appointments) if (a.status !== 'no' && a.date.startsWith(month)) visits.set(a.date, (visits.get(a.date) ?? 0) + 1);
  const shifts = new Set(d.shifts);
  const set = (y: number, m: number) => setMonth(y + '-' + String(m).padStart(2, '0'));

  return (
    <Sheet title="Выберите день" onClose={onClose}>
      <div class="dp-head">
        <button type="button" class="icon-btn" aria-label="Предыдущий месяц" onClick={() => setMonth(shiftMonth(month, -1))}>
          <IconLeft />
        </button>
        <select aria-label="Месяц" value={String(mo)} onChange={(e) => set(year, Number((e.target as HTMLSelectElement).value))}>
          {MONTHS.map((name, i) => (
            <option value={String(i + 1)}>{name}</option>
          ))}
        </select>
        <select aria-label="Год" value={String(year)} onChange={(e) => set(Number((e.target as HTMLSelectElement).value), mo)}>
          {years.map((y) => (
            <option value={String(y)}>{y}</option>
          ))}
        </select>
        <button type="button" class="icon-btn" aria-label="Следующий месяц" onClick={() => setMonth(shiftMonth(month, 1))}>
          <IconRight />
        </button>
      </div>

      <div class="cal-week" aria-hidden="true">
        {WEEK.map((w, i) => (
          <span class={i > 4 ? 'weekend' : undefined}>{w}</span>
        ))}
      </div>
      <div class="cal-grid">
        {monthGrid(month).map((date) => {
          if (!date) return <span />;
          const n = visits.get(date) ?? 0;
          const cls = ['cal-day', 'dp-day', date === value && 'on', shifts.has(date) && date !== value && 'dp-shift', date === today && 'today']
            .filter(Boolean)
            .join(' ');
          const label =
            shortDate(date) + (date === today ? ', сегодня' : '') + (shifts.has(date) ? ', смена' : '') + (n ? ', записей: ' + n : '');
          return (
            <button type="button" class={cls} aria-label={label} aria-current={date === value ? 'date' : undefined} onClick={() => onPick(date)}>
              {Number(date.slice(8))}
              {n > 0 && <i class="cal-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div class="cal-legend" aria-hidden="true">
        <span><i style={{ background: 'var(--tile)', boxShadow: 'inset 0 0 0 1.5px var(--navy2)' }} />смена</span>
        <span><i class="ring" />сегодня</span>
        <span><i class="dot" />есть записи</span>
      </div>
      {value !== today && (
        <button type="button" class="btn btn-ghost btn-wide" style={{ marginTop: 14 }} onClick={() => onPick(today)}>
          Сегодня
        </button>
      )}
    </Sheet>
  );
}
