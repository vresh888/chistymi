// Экран «Итоги»: сколько заработано за неделю или месяц, покрыта ли аренда, что выгоднее, кто должен.

import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { compactRub, debt, debtors, monthCoverage, monthResult, period, rub, totalDebt, workRanking } from '../calc/calc';
import type { Appointment } from '../calc/types';
import { payDebt } from '../app/actions';
import { shortDate, todayIso } from '../app/dates';
import { monthTitle, shiftMonth } from '../app/month';
import { IconLeft, IconRight } from '../ui/icons';
import { MaterialsSheet, monthWord } from '../ui/MaterialsSheet';
import { openPlanId, tab } from '../app/nav';
import { plansForecast } from '../app/plans';
import { commit, data } from '../app/store';
import { MoneyInput } from '../ui/MoneyInput';
import { Sheet } from '../ui/Sheet';

const periodDays = signal<7 | 30>(7);

const weekday = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d).toLocaleDateString('ru-RU', { weekday: 'short' });
};

/** 200 → «3 ч 20 мин». */
function hours(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return (h ? h + ' ч' : '') + (h && m ? ' ' : '') + (m || !h ? m + ' мин' : '');
}

export function SummaryScreen() {
  const d = data.value!;
  const today = todayIso();
  const per = periodDays.value;
  const p = period(d, today, per);
  const max = Math.max(1, ...p.days.map((x) => Math.abs(x.net)));
  const cov = monthCoverage(d, today);
  const ranking = workRanking(d, today, 30);
  const topNet = Math.max(1, ...ranking.map((r) => r.revenue));
  const [month, setMonth] = useState(today.slice(0, 7));
  const [matOpen, setMatOpen] = useState<false | 'materials' | 'lab'>(false);
  const mr = monthResult(d, month, today);
  const owed = debtors(d);
  const forecast = plansForecast(d);
  const [paying, setPaying] = useState<Appointment | null>(null);
  const serviceName = (id: string) => d.services.find((s) => s.id === id)?.name ?? 'Услуга удалена';
  const coveredPct = cov.fixedMonthly > 0 ? Math.max(0, Math.min(100, (cov.earned / cov.fixedMonthly) * 100)) : 100;

  return (
    <div class="screen">
      <div class="daybar" style={{ paddingLeft: 4 }}>
        <h1>Итоги</h1>
        <div class="seg" role="group" aria-label="Период">
          {([7, 30] as const).map((n) => (
            <button type="button" aria-pressed={per === n} onClick={() => (periodDays.value = n)}>
              {n} дней
            </button>
          ))}
        </div>
      </div>

      <section class="hero" style={{ padding: 22 }} aria-label={'Итог за ' + per + ' дней'}>
        <div style={{ fontSize: 15, fontWeight: 500 }}>Итог за {per} дней</div>
        <div class="hero-sum num" style={{ fontSize: 'clamp(38px, 12vw, 50px)', margin: '6px 0' }}>{rub(p.total)}</div>
        <div style={{ fontSize: 15 }}>
          {p.shifts ? shiftsWord(p.shifts) + ' · в среднем ' + rub(p.avgPerShift) + ' за смену' : 'Смен за этот период не было'}
        </div>
        <div class={'bars' + (per === 30 ? ' bars-30' : '')} role="img" aria-label="Чистыми по дням">
          {p.days.map((x) => {
            const h = x.net === 0 ? 0 : Math.max(4, (Math.abs(x.net) / max) * 100);
            const cls = x.net < 0 ? 'neg' : x.date === today ? 'now' : '';
            return (
              <div class="bar" title={shortDate(x.date) + ': ' + rub(x.net)}>
                {per === 7 && x.net !== 0 && <span class="bar-val">{compactRub(x.net)}</span>}
                {x.net === 0 ? <i class="bar-zero" /> : <i class={cls} style={{ height: h + '%' }} />}
              </div>
            );
          })}
        </div>
        <div class={'bar-labels' + (per === 30 ? ' bars-30' : '')} aria-hidden="true">
          {p.days.map((x, i) => (
            <span class={x.date === today ? 'now' : undefined}>
              {per === 7
                ? x.date === today
                  ? 'сег.'
                  : weekday(x.date) + ' ' + Number(x.date.slice(8))
                : i % 5 === 4 || x.date === today
                  ? Number(x.date.slice(8))
                  : ''}
            </span>
          ))}
        </div>
        {p.days.some((x) => x.net < 0) && <p class="hint" style={{ marginTop: 8, color: '#5a6679' }}>Пустые столбики с обводкой — дни в минус.</p>}
      </section>

      <section class="panel">
        <h2>
          {cov.remaining > 0
            ? 'Аренда: осталось ' + rub(cov.remaining)
            : 'Аренда ' + monthTitle(today.slice(0, 7)).toLowerCase() + ' покрыта' + (cov.surplus > 0 ? ', сверху ' + rub(cov.surplus) : '')}
        </h2>
        <div class="meter"><i style={{ width: coveredPct + '%' }} /></div>
        <p class="hint">
          Заработано на аренду {rub(Math.max(0, cov.earned))} из {rub(cov.fixedMonthly)} за {shiftsWord(cov.shiftsDone)}{cov.materials === undefined ? ' (материалы месяца ещё не внесены)' : ''}.
          {cov.shiftsAhead > 0 ? ' Впереди ещё ' + shiftsWord(cov.shiftsAhead) + '.' : ''}
        </p>
      </section>

      <section class="panel" aria-label="Итог месяца">
        <div class="month-head">
          <button type="button" class="icon-btn" aria-label="Предыдущий месяц" onClick={() => setMonth(shiftMonth(month, -1))}>
            <IconLeft />
          </button>
          <h2>Итог: {monthWord(month)}</h2>
          <button type="button" class="icon-btn" aria-label="Следующий месяц" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>
            <IconRight />
          </button>
        </div>
        <div class="rows month-rows">
          <div><span>Получено</span><b>{rub(mr.received)}</b></div>
          <div><span>Ассистент, {shiftsWord(mr.shifts)}{mr.shiftsPlanned > mr.shifts ? ' из ' + mr.shiftsPlanned : ''}</span><b>{rub(-mr.assistant)}</b></div>
          <div><span>Аренда</span><b>{rub(-mr.rent)}</b></div>
          {mr.other > 0 && <div><span>Прочие расходы</span><b>{rub(-mr.other)}</b></div>}
          {mr.costs === undefined ? (
            <div>
              <span>Материалы и лаборатория</span>
              <button type="button" class="cost-btn cost-add" onClick={() => setMatOpen('materials')}><span class="cost-plus" aria-hidden="true">+</span>Внести</button>
            </div>
          ) : (
            <>
              <div>
                <span>Материалы</span>
                <button type="button" class="cost-btn num" aria-label={'Материалы ' + rub(mr.costs.materials) + ', добавить'} onClick={() => setMatOpen('materials')}>{rub(-mr.costs.materials)}<span class="cost-plus" aria-hidden="true">+</span></button>
              </div>
              <div>
                <span>Лаборатория</span>
                <button type="button" class="cost-btn num" aria-label={'Лаборатория ' + rub(mr.costs.lab) + ', добавить'} onClick={() => setMatOpen('lab')}>{rub(-mr.costs.lab)}<span class="cost-plus" aria-hidden="true">+</span></button>
              </div>
            </>
          )}
          <div class="month-total"><span>Итого за месяц</span><b>{rub(mr.net)}</b></div>
        </div>
        {mr.materials === undefined && (
          <p class="warn-text" style={{ marginTop: 8 }}>
            Материалы и лаборатория за {monthWord(month)} ещё не внесены — итог пока без них. Вносите покупки по мере трат — сумма сложится сама.
          </p>
        )}
      </section>
      {matOpen && <MaterialsSheet month={month} initialKind={matOpen} onClose={() => setMatOpen(false)} />}

      {forecast.booked + forecast.unbooked > 0 && (
        <section class="panel">
          <h2>По планам впереди {rub(forecast.booked + forecast.unbooked)}</h2>
          <div class="meter">
            <i style={{ width: (forecast.booked / (forecast.booked + forecast.unbooked)) * 100 + '%' }} />
          </div>
          <p class="hint">
            Записано на даты {rub(forecast.booked)}, ещё не записано {rub(forecast.unbooked)}
            {forecast.waiting > 0 ? ' — пациентов ждут записи: ' + forecast.waiting : ''}. В итог не входит, пока пациент не заплатил.
          </p>
          {forecast.waiting > 0 && (
            <button type="button" class="btn btn-ghost" style={{ marginTop: 10 }} onClick={() => { openPlanId.value = null; tab.value = 'plans'; scrollTo(0, 0); }}>
              Открыть планы
            </button>
          )}
        </section>
      )}

      <section class="panel">
        <h2>Что принесло больше всего за 30 дней</h2>
        <p class="hint">По принятым работам — по цене из самих записей, а не из прайса. Материалы и аренда сюда не входят: они считаются за месяц.</p>
        {ranking.length === 0 ? (
          <p class="hint" style={{ marginTop: 8 }}>За 30 дней ещё нет принятых работ. Нажмите «Принял» в записи — работа появится здесь.</p>
        ) : (
          <div style={{ marginTop: 6 }}>
            {ranking.map((r) => (
              <div class="rank">
                <div class="card-line">
                  <span>{r.name}</span>
                  <b class="num">{rub(r.revenue)}</b>
                </div>
                <div class="meter thin"><i style={{ width: Math.max(0, (r.revenue / topNet) * 100) + '%' }} /></div>
                <div class="card-sub rank-sub">
                  <span>
                    × {r.count} · {hours(r.minutes)}
                  </span>
                  {r.perHour > 0 && <span class="num">{rub(r.perHour)}/ч</span>}
                </div>
              </div>
            ))}
            {ranking.length > 1 && (
              <p class="hint" style={{ marginTop: 10 }}>
                Выгоднее всего за час: {[...ranking].sort((a, b) => b.perHour - a.perHour)[0]!.name} — <span class="num">{rub([...ranking].sort((a, b) => b.perHour - a.perHour)[0]!.perHour)}/ч</span>.
              </p>
            )}
          </div>
        )}
      </section>
      <section class="panel">
        <h2>{owed.length ? 'Долги пациентов: ' + rub(totalDebt(d)) : 'Долгов нет'}</h2>
        {owed.length === 0 && <p class="hint">Все пациенты расплатились.</p>}
        {owed.map((a) => (
          <div class="debt-row">
            <div>
              <div style={{ fontWeight: 600 }}>{a.patient}</div>
              <div class="hint" style={{ fontSize: 13 }}>{serviceName(a.serviceId)} · {shortDate(a.date)}</div>
            </div>
            <div class="debt-right">
              <b class="num" style={{ color: 'var(--warn)' }}>{rub(debt(a))}</b>
              <button type="button" class="btn" onClick={() => setPaying(a)}>Оплатил</button>
            </div>
          </div>
        ))}
      </section>

      {paying && (
        <PaySheet
          a={paying}
          service={serviceName(paying.serviceId)}
          onClose={() => setPaying(null)}
          onPay={(amount) => {
            commit(payDebt(d, paying.id, today, amount), paying.patient + ': +' + rub(amount) + ' в доход сегодня');
            setPaying(null);
          }}
        />
      )}
    </div>
  );
}

function shiftsWord(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  const w = m10 === 1 && m100 !== 11 ? 'смена' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'смены' : 'смен';
  return n + ' ' + w;
}

function PaySheet({ a, service, onClose, onPay }: { a: Appointment; service: string; onClose: () => void; onPay: (n: number) => void }) {
  const left = debt(a);
  const [amount, setAmount] = useState(left);
  const valid = amount > 0 && amount <= left;
  return (
    <Sheet
      title={a.patient + ': долг оплачен?'}
      subtitle={service + ' · ' + shortDate(a.date) + ' · долг ' + rub(left)}
      confirmLabel="Да, оплатил"
      confirmDisabled={!valid}
      onClose={onClose}
      onConfirm={() => onPay(amount)}
    >
      <MoneyInput id="pay-amount" label="Сколько заплатил сейчас" value={amount} onInput={setAmount} />
      {amount > left && <p class="warn-text">Больше долга: {rub(left)}</p>}
      {valid && amount < left && <p class="hint">Останется долг {rub(left - amount)}.</p>}
      <p class="hint">Деньги попадут в доход сегодняшнего дня.</p>
    </Sheet>
  );
}
