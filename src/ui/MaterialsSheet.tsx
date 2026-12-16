// Окно «Материалы и лаборатория за месяц»: одна сумма в конце месяца вместо подсчёта по каждому приёму.

import { useState } from 'preact/hooks';
import { rub } from '../calc/calc';
import type { MonthCosts } from '../calc/types';
import { setMonthMaterials } from '../app/actions';
import { monthTitle } from '../app/month';
import { commit, data } from '../app/store';
import { MoneyInput } from './MoneyInput';
import { Sheet } from './Sheet';

/** «декабрь» → «за декабрь». */
export const monthWord = (month: string) => monthTitle(month).toLowerCase();

export function MaterialsSheet({ month, onClose }: { month: string; onClose: () => void }) {
  const d = data.value!;
  const current = d.monthMaterials?.[month];
  const [materials, setMaterials] = useState(current?.materials ?? 0);
  const [lab, setLab] = useState(current?.lab ?? 0);
  return (
    <Sheet
      title={'Материалы и лаборатория за ' + monthWord(month)}
      subtitle="Суммы за весь месяц."
      confirmLabel="Сохранить"
      focusFirstField
      onClose={onClose}
      onConfirm={() => {
        commit(setMonthMaterials(d, month, { materials, lab }), 'Материалы и лаборатория за ' + monthWord(month) + ' внесены');
        onClose();
      }}
    >
      <div class="grid2">
        <MoneyInput id="mm-materials" label="Материалы" value={materials} onInput={setMaterials} />
        <MoneyInput id="mm-lab" label="Лаборатория" value={lab} onInput={setLab} />
      </div>
      <div class="pill" style={{ background: 'var(--tile)', marginTop: 0 }}>
        <span>Вместе вычтется из итога месяца</span>
        <b class="num">{rub(materials + lab)}</b>
      </div>
      <p class="hint">Поменять можно в любой момент в «Итогах».</p>
      {current !== undefined && (
        <button
          type="button"
          class="link-danger"
          onClick={() => {
            commit(setMonthMaterials(d, month, null), 'Материалы и лаборатория за ' + monthWord(month) + ' убраны');
            onClose();
          }}
        >
          Убрать суммы
        </button>
      )}
    </Sheet>
  );
}

/**
 * Какой месяц пора закрыть: в последние 3 дня месяца — текущий, в первые 10 дней — прошлый,
 * если в нём были смены и сумма ещё не внесена.
 */
export function monthToClose(shifts: readonly string[], materials: Record<string, MonthCosts> | undefined, today: string, daysInMonth: number, prevMonth: string): string | null {
  const month = today.slice(0, 7);
  const dayNum = Number(today.slice(8));
  const has = (m: string) => shifts.some((s) => s.startsWith(m + '-'));
  if (dayNum <= 10 && has(prevMonth) && materials?.[prevMonth] === undefined) return prevMonth;
  if (dayNum > daysInMonth - 3 && has(month) && materials?.[month] === undefined) return month;
  return null;
}
