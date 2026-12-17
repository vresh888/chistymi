// Окно «Материалы и лаборатория за месяц»: покупки за месяц, суммы складываются сами, без подсчёта по каждому приёму.

import { useState } from 'preact/hooks';
import { rub } from '../calc/calc';
import type { CostItem, MonthCosts } from '../calc/types';
import { addMonthCost, costItems, removeMonthCost, setMonthMaterials } from '../app/actions';
import { shortDate, todayIso } from '../app/dates';
import { daysInMonth, monthTitle } from '../app/month';
import { commit, data } from '../app/store';
import { MoneyInput } from './MoneyInput';
import { Sheet } from './Sheet';

/** «декабрь» → «за декабрь». */
export const monthWord = (month: string) => monthTitle(month).toLowerCase();

const KIND_WORD = { materials: 'Материалы', lab: 'Лаборатория' } as const;

/**
 * Каждая покупка добавляется отдельно («+ Добавить»), суммы месяца складываются сами (решено 17.12.2026).
 * Внизу список покупок с датами, ошибочную можно убрать.
 */
export function MaterialsSheet({ month, onClose, initialKind = 'materials' }: { month: string; onClose: () => void; initialKind?: CostItem['kind'] }) {
  const d = data.value!;
  const current = d.monthMaterials?.[month];
  const items = costItems(current);
  const [kind, setKind] = useState<CostItem['kind']>(initialKind);
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  // Что убрать — спрашиваем «Да, убрать»; плашки «Отменить» нет (решил владелец 17.12.2026).
  const [ask, setAsk] = useState<CostItem | 'all' | null>(null);
  const today = todayIso();
  // Покупку в текущем месяце датируем сегодня, в прошлом — последним днем того месяца.
  const date = today.startsWith(month) ? today : month + '-' + String(daysInMonth(month)).padStart(2, '0');
  const add = () => {
    if (!amount) return;
    commit(addMonthCost(d, month, { date, kind, amount, note }), KIND_WORD[kind] + ': добавлено ' + rub(amount));
    setAmount(0);
    setNote('');
  };
  return (
    <>
    <Sheet title={'Материалы и лаборатория за ' + monthWord(month)} subtitle="Вносите каждую покупку — сумма за месяц сложится сама." onClose={onClose}>
      <div class="grid2">
        <div class="pill" style={{ background: 'var(--tile)', margin: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
          <span>Материалы</span>
          <b class="num">{rub(current?.materials ?? 0)}</b>
        </div>
        <div class="pill" style={{ background: 'var(--tile)', margin: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
          <span>Лаборатория</span>
          <b class="num">{rub(current?.lab ?? 0)}</b>
        </div>
      </div>
      <div class="pill" style={{ background: 'var(--tile)', marginTop: 0 }}>
        <span>Вместе вычтется из итога месяца</span>
        <b class="num">{rub((current?.materials ?? 0) + (current?.lab ?? 0))}</b>
      </div>

      <h3 class="sheet-h3">Добавить расход</h3>
      <div class="seg" role="group" aria-label="Что добавить">
        {(['materials', 'lab'] as const).map((k) => (
          <button key={k} type="button" style={{ flex: 1 }} aria-pressed={kind === k} onClick={() => setKind(k)}>
            {KIND_WORD[k]}
          </button>
        ))}
      </div>
      <div class="grid2">
        <MoneyInput id="mm-amount" label="Сумма" value={amount} onInput={setAmount} />
        <label class="field" for="mm-note">
          Что (необязательно)
          <input id="mm-note" type="text" value={note} placeholder="Например, композит" onInput={(e) => setNote((e.currentTarget as HTMLInputElement).value)} />
        </label>
      </div>
      <button type="button" class="btn btn-primary" style={{ width: '100%' }} disabled={!amount} onClick={add}>
        + Добавить{amount ? ' ' + rub(amount) : ''}
      </button>

      {items.length > 0 && (
        <>
          <h3 class="sheet-h3">Внесено за {monthWord(month)}</h3>
          <div class="cost-list">
            {[...items].reverse().map((i) => (
              <div key={i.id} class="cost-row">
                <div>
                  <div>{KIND_WORD[i.kind]}{i.note ? ' · ' + i.note : ''}</div>
                  <div class="hint" style={{ margin: 0 }}>{i.date ? shortDate(i.date) : 'внесено раньше'}</div>
                </div>
                <b class="num">{rub(i.amount)}</b>
                <button
                  type="button"
                  class="cost-del"
                  aria-label={'Убрать ' + KIND_WORD[i.kind].toLowerCase() + ' ' + rub(i.amount)}
                  onClick={() => setAsk(i)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {current !== undefined && (
        <button
          type="button"
          class="link-danger"
          onClick={() => setAsk('all')}
        >
          Убрать все суммы за месяц
        </button>
      )}
    </Sheet>
    {ask && (
      <Sheet
        title={ask === 'all' ? 'Убрать все суммы за ' + monthWord(month) + '?' : 'Убрать ' + KIND_WORD[ask.kind].toLowerCase() + ' ' + rub(ask.amount) + '?'}
        subtitle={ask === 'all' ? 'Материалы ' + rub(current?.materials ?? 0) + ' и лаборатория ' + rub(current?.lab ?? 0) + ' пропадут, месяц снова будет «не внесён».' : (ask.date ? shortDate(ask.date) : 'Внесено раньше') + (ask.note ? ' · ' + ask.note : '') + '. Сумма за месяц уменьшится.'}
        confirmLabel="Да, убрать"
        danger
        onClose={() => setAsk(null)}
        onConfirm={() => {
          if (ask === 'all') {
            commit(setMonthMaterials(data.value!, month, null), 'Материалы и лаборатория за ' + monthWord(month) + ' убраны', false);
            setAsk(null);
            onClose();
          } else {
            commit(removeMonthCost(data.value!, month, ask.id), 'Убрано: ' + KIND_WORD[ask.kind].toLowerCase() + ' ' + rub(ask.amount), false);
            setAsk(null);
          }
        }}
      />
    )}
    </>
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
