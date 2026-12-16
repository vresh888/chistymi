// Окно «Материалы и лаборатория за месяц»: одна сумма в конце месяца вместо подсчёта по каждому приёму.

import { useState } from 'preact/hooks';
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
  const [amount, setAmount] = useState(current ?? 0);
  return (
    <Sheet
      title={'Материалы и лаборатория за ' + monthWord(month)}
      subtitle="Одна сумма за весь месяц: материалы, лаборатория, расходники."
      confirmLabel="Сохранить"
      focusFirstField
      onClose={onClose}
      onConfirm={() => {
        commit(setMonthMaterials(d, month, amount), 'Материалы за ' + monthWord(month) + ' внесены');
        onClose();
      }}
    >
      <MoneyInput id="mm-amount" label="Сколько потрачено за месяц" value={amount} onInput={setAmount} />
      <p class="hint">Сумма вычтется из итога месяца в «Итогах». Поменять можно в любой момент.</p>
      {current !== undefined && (
        <button
          type="button"
          class="link-danger"
          onClick={() => {
            commit(setMonthMaterials(d, month, null), 'Материалы за ' + monthWord(month) + ' убраны');
            onClose();
          }}
        >
          Убрать сумму
        </button>
      )}
    </Sheet>
  );
}

/**
 * Какой месяц пора закрыть: в последние 3 дня месяца — текущий, в первые 10 дней — прошлый,
 * если в нём были смены и сумма ещё не внесена.
 */
export function monthToClose(shifts: readonly string[], materials: Record<string, number> | undefined, today: string, daysInMonth: number, prevMonth: string): string | null {
  const month = today.slice(0, 7);
  const dayNum = Number(today.slice(8));
  const has = (m: string) => shifts.some((s) => s.startsWith(m + '-'));
  if (dayNum <= 10 && has(prevMonth) && materials?.[prevMonth] === undefined) return prevMonth;
  if (dayNum > daysInMonth - 3 && has(month) && materials?.[month] === undefined) return month;
  return null;
}
