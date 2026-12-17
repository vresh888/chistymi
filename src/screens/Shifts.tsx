// Экран «Смены»: врач отмечает рабочие дни месяца нажатием на число.

import { signal } from '@preact/signals';
import { monthOf, rub, shiftCost } from '../calc/calc';
import { toggleShift } from '../app/actions';
import { shortDate, todayIso } from '../app/dates';
import { monthGrid, monthTitle, repeatPreviousMonth, shiftMonth, shiftsIn } from '../app/month';
import { commit, data } from '../app/store';
import { IconLeft, IconRight } from '../ui/icons';
import { Sheet } from '../ui/Sheet';
import { useState } from 'preact/hooks';

const currentMonth = signal(monthOf(todayIso()));

const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function ShiftsScreen() {
  const d = data.value!;
  const month = currentMonth.value;
  const today = todayIso();
  const s = d.settings;
  const marked = new Set(shiftsIn(d, month));
  const withVisits = new Set(d.appointments.filter((a) => a.status !== 'no' && a.date.startsWith(month)).map((a) => a.date));
  const count = marked.size;
  const prevCount = shiftsIn(d, shiftMonth(month, -1)).length;
  const perShiftRent = shiftCost(s).rent;

  // Смена отмечается и снимается только после подтверждения в окне — без плашки «Отменить».
  const [ask, setAsk] = useState<string | 'repeat' | null>(null);
  const visitsOn = (date: string) => d.appointments.filter((a) => a.status !== 'no' && a.date === date).length;
  const repeatAdds = prevCount > 0 ? shiftsIn(repeatPreviousMonth(d, month), month).length - count : 0;

  return (
    <div class="screen">
      <div class="daybar">
        <button type="button" class="icon-btn" aria-label="Предыдущий месяц" onClick={() => (currentMonth.value = shiftMonth(month, -1))}>
          <IconLeft />
        </button>
        <div>
          <h1>{monthTitle(month)}{month.slice(0, 4) !== today.slice(0, 4) ? ' ' + month.slice(0, 4) : ''}</h1>
          <div class="daybar-sub">нажмите на день, чтобы отметить смену</div>
        </div>
        <button type="button" class="icon-btn" aria-label="Следующий месяц" onClick={() => (currentMonth.value = shiftMonth(month, 1))}>
          <IconRight />
        </button>
      </div>

      <section class="cal" aria-label={'Смены: ' + monthTitle(month)}>
        <div class="cal-week" aria-hidden="true">
          {WEEK.map((w, i) => (
            <span class={i > 4 ? 'weekend' : undefined}>{w}</span>
          ))}
        </div>
        <div class="cal-grid">
          {monthGrid(month).map((date) => {
            if (!date) return <span />;
            const on = marked.has(date);
            const cls = ['cal-day', on && (date < today ? 'on-past' : 'on'), !on && date < today && 'past', date === today && 'today']
              .filter(Boolean)
              .join(' ');
            const label =
              shortDate(date) + (on ? ', смена' : '') + (withVisits.has(date) ? ', есть записи' : '') + (date === today ? ', сегодня' : '');
            return (
              <button type="button" class={cls} aria-pressed={on} aria-label={label} onClick={() => setAsk(date)}>
                {/* Дни с записями — число в кружке (решил владелец 17.12.2026), раньше была точка. */}
                <span class={withVisits.has(date) ? 'cal-num ring' : 'cal-num'}>{Number(date.slice(8))}</span>
              </button>
            );
          })}
        </div>
        <div class="cal-legend" aria-hidden="true">
          <span><i style={{ background: 'var(--good)' }} />смена</span>
          <span><i style={{ background: '#cfe6d9' }} />прошла</span>
          <span><i class="ring" />сегодня</span>
          <span><i class="num-ring" />записи</span>
        </div>
      </section>

      <section class="hero" style={{ padding: '20px 22px' }} aria-label="Итог смен за месяц">
        <div style={{ fontSize: 15, fontWeight: 500 }}>Смен в этом месяце</div>
        <div class="hero-sum num" style={{ fontSize: 48, margin: '4px 0 12px' }}>{count}</div>
        <div class="rows">
          <div><span>Ассистент, {count} × {rub(s.assistantPerShift)}</span><b>{rub(count * s.assistantPerShift)}</b></div>
          <div><span>Аренда за месяц</span><b>{rub(s.rentMonthly)}</b></div>
        </div>
        <p class="hint" style={{ marginTop: 10, color: '#5a6679' }}>
          {count < s.rentShifts
            ? 'Смен меньше ' + s.rentShifts + ': часть аренды за месяц не покроется сменами, это будет видно в «Итогах».'
            : 'Аренда за смену ' + rub(perShiftRent) + '. Она не меняется, если убрать или добавить смену.'}
        </p>
      </section>

      {prevCount > 0 && (
        <div style={{ marginTop: 14 }}>
          <button type="button" class="btn btn-ghost btn-wide" onClick={() => setAsk('repeat')}>
            Отметить те же числа, что в прошлом месяце
          </button>
        </div>
      )}

      {ask === 'repeat' && (
        <Sheet
          title="Отметить те же числа, что в прошлом месяце?"
          subtitle={repeatAdds > 0 ? 'Добавится смен: ' + repeatAdds + '. Уже отмеченные останутся.' : 'Все эти числа уже отмечены.'}
          confirmLabel="Да, отметить"
          confirmDisabled={repeatAdds <= 0}
          onClose={() => setAsk(null)}
          onConfirm={() => {
            commit(repeatPreviousMonth(d, month), 'Смены отмечены: ' + repeatAdds, false);
            setAsk(null);
          }}
        />
      )}
      {ask && ask !== 'repeat' && (marked.has(ask) ? (
        <Sheet
          title={'Снять смену: ' + shortDate(ask) + '?'}
          confirmLabel="Да, снять"
          danger
          onClose={() => setAsk(null)}
          onConfirm={() => {
            commit(toggleShift(d, ask), 'Смена снята: ' + shortDate(ask), false);
            setAsk(null);
          }}
        >
          <p class="hint">
            {visitsOn(ask) > 0 ? 'Записи этого дня (' + visitsOn(ask) + ') останутся. ' : ''}
            Ассистент и доля аренды за этот день перестанут вычитаться.
          </p>
        </Sheet>
      ) : (
        <Sheet
          title={'Отметить смену: ' + shortDate(ask) + '?'}
          confirmLabel="Да, отметить"
          onClose={() => setAsk(null)}
          onConfirm={() => {
            commit(toggleShift(d, ask), 'Смена отмечена: ' + shortDate(ask), false);
            setAsk(null);
          }}
        >
          <p class="hint">
            В этот день вычтутся ассистент {rub(s.assistantPerShift)} и доля аренды {rub(perShiftRent)}.
          </p>
        </Sheet>
      ))}
    </div>
  );
}
