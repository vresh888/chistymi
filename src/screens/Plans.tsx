// Вкладка «Планы»: планы лечения пациентов и запись этапов в календарь.

import { useState } from 'preact/hooks';
import { isShift, rub } from '../calc/calc';
import type { AppData, Plan, PlanStep } from '../calc/types';
import { findOverlap } from '../app/actions';
import { shortDate, todayIso, weekdayShort } from '../app/dates';
import { goToDay, openPlanId } from '../app/nav';
import {
  addPlan,
  addStep,
  bookStep,
  deletePlan,
  deleteStep,
  editPlan,
  editStep,
  JAWS,
  moveStep,
  parseTeeth,
  planSummary,
  sortedPlans,
  stepState,
  teethLabel,
} from '../app/plans';
import { commit, data } from '../app/store';
import { IconLeft, IconPlus } from '../ui/icons';
import { MoneyInput } from '../ui/MoneyInput';
import { Sheet } from '../ui/Sheet';

/** План, который только что создали: у него сразу открывается окно первого этапа. */
let addStepOnOpen: string | null = null;

const serviceName = (d: AppData, id: string) => d.services.find((s) => s.id === id)?.name ?? 'Услуга удалена';
const when = (date: string, time: string) => shortDate(date) + ', ' + time;

export function PlansScreen() {
  const d = data.value!;
  const plan = openPlanId.value ? d.plans.find((p) => p.id === openPlanId.value) : undefined;
  return plan ? <PlanDetail d={d} plan={plan} /> : <PlanList d={d} />;
}

// ---------- Список планов ----------

function PlanList({ d }: { d: AppData }) {
  const [creating, setCreating] = useState(false);
  const list = sortedPlans(d);
  return (
    <div class="screen">
      <div class="daybar" style={{ paddingLeft: 4 }}>
        <h1>Планы</h1>
        <button type="button" class="btn btn-primary" onClick={() => setCreating(true)}>
          <IconPlus />
          Новый план
        </button>
      </div>

      {list.length === 0 && (
        <div class="empty" style={{ marginTop: 6 }}>
          Планов пока нет. Создайте план пациенту: этапы лечения с зубами и ценами. Каждый этап потом записывается в календарь одной кнопкой.
        </div>
      )}

      <div class="list">
        {list.map(({ plan, sum }) => (
          <button
            type="button"
            class={'card plan-card' + (sum.complete ? ' done' : '')}
            onClick={() => (openPlanId.value = plan.id)}
            aria-label={'План: ' + plan.patient}
          >
            <span class="card-line">
              <b>{plan.patient}</b>
              {sum.complete ? <span class="pchip pchip-done">завершён</span> : <b class="num nowrap">осталось {rub(sum.remaining)}</b>}
            </span>
            {!sum.complete && (
              <span class="meter thin" style={{ display: 'block', margin: '10px 0 8px' }}>
                <i style={{ width: (sum.steps ? (sum.done / sum.steps) * 100 : 0) + '%' }} />
              </span>
            )}
            <span class="card-line" style={{ alignItems: 'center', marginTop: sum.complete ? 4 : 0 }}>
              <span class="card-sub">
                {sum.steps === 0 ? 'этапов пока нет' : sum.done + ' из ' + sum.steps + ' этапов'}
              </span>
              {sum.next && <span class="pchip pchip-next">{when(sum.next.date, sum.next.time)}</span>}
              {sum.needsBooking && <span class="pchip pchip-none">не записан</span>}
            </span>
          </button>
        ))}
      </div>

      {creating && (
        <PatientSheet
          onClose={() => setCreating(false)}
          onSave={(input) => {
            const r = addPlan(d, input, todayIso());
            commit(r.data, 'План создан: ' + input.patient.trim());
            setCreating(false);
            addStepOnOpen = r.id;
            openPlanId.value = r.id;
          }}
        />
      )}
    </div>
  );
}

// ---------- План пациента ----------

type SheetState =
  | { kind: 'patient' }
  | { kind: 'delete' }
  | { kind: 'step'; step?: PlanStep }
  | { kind: 'book'; step: PlanStep }
  | null;

function PlanDetail({ d, plan }: { d: AppData; plan: Plan }) {
  const [sheet, setSheet] = useState<SheetState>(() => {
    if (addStepOnOpen !== plan.id) return null;
    addStepOnOpen = null;
    return { kind: 'step' };
  });
  const sum = planSummary(d, plan);
  const close = () => setSheet(null);
  const firstUnbooked = plan.steps.find((s) => stepState(d, s.id).kind === 'none')?.id;

  return (
    <div class="screen">
      <div class="daybar" style={{ justifyContent: 'space-between' }}>
        <button type="button" class="icon-btn" aria-label="Все планы" onClick={() => (openPlanId.value = null)}>
          <IconLeft />
        </button>
        <div style={{ flex: 1, minWidth: 0, textAlign: 'left', paddingLeft: 6 }}>
          <h1 style={{ fontSize: 22 }}>{plan.patient}</h1>
          {plan.phone && <div class="daybar-sub">{plan.phone}</div>}
        </div>
        <button type="button" class="btn" onClick={() => setSheet({ kind: 'patient' })}>Изменить</button>
      </div>

      <section class="hero" style={{ padding: '18px 20px' }} aria-label="Деньги по плану">
        <div style={{ fontSize: 15, fontWeight: 500 }}>{sum.complete && sum.remaining === 0 ? 'План завершён' : 'Осталось по плану'}</div>
        <div class="hero-sum num" style={{ fontSize: 'clamp(34px, 11vw, 44px)', margin: '4px 0 10px' }}>{rub(sum.remaining)}</div>
        <div class="rows">
          <div><span>Всего по плану</span><b>{rub(sum.total)}</b></div>
          <div><span>Оплачено</span><b>{rub(sum.paid)}</b></div>
        </div>
      </section>

      <div class="section-head">
        <h2>Этапы: {plan.steps.length}</h2>
        <button type="button" class="btn btn-primary" onClick={() => setSheet({ kind: 'step' })}>
          <IconPlus />
          Добавить этап
        </button>
      </div>

      {plan.steps.length === 0 && (
        <div class="empty">
          <p>Этапов пока нет. Каждый этап — это услуга, зуб и цена.</p>
          <button type="button" class="btn btn-primary btn-wide" style={{ marginTop: 12 }} onClick={() => setSheet({ kind: 'step' })}>
            Выбрать услугу и зуб
          </button>
        </div>
      )}

      <div class="list">
        {plan.steps.map((s, i) => {
          const st = stepState(d, s.id);
          const svcMissing = !d.services.some((x) => x.id === s.serviceId);
          return (
            <article class="card step-card">
              <span class={'step-num' + (st.kind === 'done' ? ' done' : st.kind === 'booked' ? ' next' : '')} aria-hidden="true">
                {st.kind === 'done' ? '✓' : i + 1}
              </span>
              <div style={{ minWidth: 0 }}>
                <button type="button" class="card-open" onClick={() => setSheet({ kind: 'step', step: s })} aria-label={'Изменить этап ' + (i + 1)}>
                  <span class="card-line">
                    <b>
                      {serviceName(d, s.serviceId)} <span class="dim-text">· {teethLabel(s.teeth)}</span>
                    </b>
                    <b class="num nowrap">{rub(s.price)}</b>
                  </span>
                </button>
                <div style={{ marginTop: 8 }}>
                  {st.kind === 'done' && <span class="pchip pchip-done">сделано {shortDate(st.a.date)}</span>}
                  {st.kind === 'booked' && (
                    <button type="button" class="pchip pchip-next" onClick={() => goToDay(st.a.date)}>
                      записан: {when(st.a.date, st.a.time)} ›
                    </button>
                  )}
                  {st.kind === 'none' &&
                    (svcMissing ? (
                      <span class="hint">Услуга удалена — выберите другую, чтобы записать.</span>
                    ) : (
                      <button type="button" class={'btn' + (s.id === firstUnbooked ? ' btn-primary' : '')} onClick={() => setSheet({ kind: 'book', step: s })}>
                        Записать
                      </button>
                    ))}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <button type="button" class="btn btn-ghost btn-wide plan-delete" onClick={() => setSheet({ kind: 'delete' })}>
        Удалить план
      </button>

      {sheet?.kind === 'patient' && (
        <PatientSheet
          plan={plan}
          onClose={close}
          onDelete={() => setSheet({ kind: 'delete' })}
          onSave={(input) => {
            commit(editPlan(d, plan.id, input), 'План изменён');
            close();
          }}
        />
      )}
      {sheet?.kind === 'delete' && (
        <Sheet
          title={'Удалить план: ' + plan.patient + '?'}
          subtitle="Записи в календаре останутся, только без пометки плана."
          confirmLabel="Да, удалить"
          onClose={close}
          onConfirm={() => {
            commit(deletePlan(d, plan.id), 'План удалён: ' + plan.patient);
            openPlanId.value = null;
          }}
        />
      )}
      {sheet?.kind === 'step' && (
        <StepSheet
          d={d}
          plan={plan}
          step={sheet.step}
          onClose={close}
          onSave={(next, message) => {
            commit(next, message);
            close();
          }}
        />
      )}
      {sheet?.kind === 'book' && (
        <BookSheet
          d={d}
          plan={plan}
          step={sheet.step}
          onClose={close}
          onBook={(date, time) => {
            commit(bookStep(d, plan.id, sheet.step.id, date, time).data, plan.patient + ': записан(а) на ' + when(date, time));
            close();
          }}
        />
      )}
    </div>
  );
}

// ---------- Пациент ----------

function PatientSheet({
  plan,
  onClose,
  onSave,
  onDelete,
}: {
  plan?: Plan;
  onClose: () => void;
  onSave: (input: { patient: string; phone: string }) => void;
  onDelete?: () => void;
}) {
  const [patient, setPatient] = useState(plan?.patient ?? '');
  const [phone, setPhone] = useState(plan?.phone ?? '');
  return (
    <Sheet
      title={plan ? 'Пациент' : 'Новый план лечения'}
      {...(plan ? {} : { subtitle: 'Шаг 1 из 2: пациент. Дальше — услуги и зубы.' })}
      confirmLabel={plan ? 'Сохранить' : 'Дальше'}
      confirmDisabled={!patient.trim()}
      focusFirstField={!plan}
      onClose={onClose}
      onConfirm={() => onSave({ patient, phone })}
    >
      <label class="field" for="pl-patient">
        Пациент
        <input id="pl-patient" autoComplete="off" value={patient} placeholder="Имя и первая буква фамилии" onInput={(e) => setPatient((e.target as HTMLInputElement).value)} />
      </label>
      <label class="field" for="pl-phone">
        Телефон для напоминаний
        <input id="pl-phone" type="tel" autoComplete="off" value={phone} placeholder="+7" onInput={(e) => setPhone((e.target as HTMLInputElement).value)} />
      </label>
      {plan && <p class="hint">Имя и телефон поменяются и в будущих записях по этому плану.</p>}
      {onDelete && (
        <button type="button" class="link-danger" onClick={onDelete}>
          Удалить план
        </button>
      )}
    </Sheet>
  );
}

// ---------- Этап ----------

function StepSheet({
  d,
  plan,
  step,
  onClose,
  onSave,
}: {
  d: AppData;
  plan: Plan;
  step?: PlanStep | undefined;
  onClose: () => void;
  onSave: (next: AppData, message: string) => void;
}) {
  const first = d.services[0];
  const [serviceId, setServiceId] = useState(step?.serviceId ?? first?.id ?? '');
  const [teeth, setTeeth] = useState(step?.teeth ?? '');
  const [price, setPrice] = useState(step?.price ?? first?.price ?? 0);
  const [touched, setTouched] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const check = parseTeeth(teeth);
  const svcOk = d.services.some((s) => s.id === serviceId);
  const index = step ? plan.steps.findIndex((s) => s.id === step.id) : -1;
  const booked = step ? stepState(d, step.id).kind !== 'none' : false;

  if (askDelete && step) {
    return (
      <Sheet
        title={'Удалить этап ' + (index + 1) + '?'}
        subtitle={serviceName(d, step.serviceId) + ' · ' + teethLabel(step.teeth)}
        confirmLabel="Да, удалить"
        onClose={() => setAskDelete(false)}
        onConfirm={() => onSave(deleteStep(d, plan.id, step.id), 'Этап удалён')}
      >
        {booked && <p class="hint">Запись в календаре останется, только без пометки плана.</p>}
      </Sheet>
    );
  }

  function save() {
    if (!check.ok || !svcOk) return;
    const input = { serviceId, teeth: check.value, price };
    onSave(step ? editStep(d, plan.id, step.id, input) : addStep(d, plan.id, input), step ? 'Этап изменён' : 'Этап добавлен');
  }

  return (
    <Sheet
      title={step ? 'Этап ' + (index + 1) : 'Этап ' + (plan.steps.length + 1) + ': услуга и зуб'}
      subtitle={plan.patient}
      confirmLabel={step ? 'Сохранить' : 'Добавить'}
      confirmDisabled={!check.ok || !svcOk}
      onClose={onClose}
      onConfirm={save}
    >
      <label class="field" for="st-service">
        Услуга
        <select
          id="st-service"
          value={serviceId}
          onChange={(e) => {
            const id = (e.target as HTMLSelectElement).value;
            setServiceId(id);
            const s = d.services.find((x) => x.id === id);
            if (s) setPrice(s.price);
          }}
        >
          {d.services.map((s) => (
            <option value={s.id}>{s.name} · {rub(s.price)}</option>
          ))}
          {!svcOk && <option value={serviceId}>Услуга удалена</option>}
        </select>
      </label>
      <label class="field" for="st-teeth">
        Зуб
        <input
          id="st-teeth"
          autoComplete="off"
          inputMode="text"
          value={teeth}
          placeholder="Например: 26 или 31, 32"
          aria-invalid={touched && !check.ok}
          onInput={(e) => {
            setTeeth((e.target as HTMLInputElement).value);
            setTouched(true);
          }}
        />
      </label>
      <div class="jaw-chips">
        {JAWS.map((j) => (
          <button type="button" class={'pchip' + (teeth === j ? ' pchip-next' : '')} aria-pressed={teeth === j} onClick={() => { setTeeth(j); setTouched(true); }}>
            {j}
          </button>
        ))}
      </div>
      {touched && !check.ok ? (
        <p class="warn-text">{check.error}</p>
      ) : (
        <p class="hint">Номер по международной схеме: 11–48, молочные 51–85. Несколько зубов — через запятую.</p>
      )}
      <MoneyInput id="st-price" label="Цена для этого пациента" value={price} onInput={setPrice} />
      {step && (
        <div class="btn-row">
          <button type="button" class="btn" disabled={index <= 0} onClick={() => onSave(moveStep(d, plan.id, step.id, -1), 'Этап перемещён выше')}>
            ↑ Выше
          </button>
          <button type="button" class="btn" disabled={index >= plan.steps.length - 1} onClick={() => onSave(moveStep(d, plan.id, step.id, 1), 'Этап перемещён ниже')}>
            ↓ Ниже
          </button>
        </div>
      )}
      {step && booked && <p class="hint">Цена в уже созданной записи не изменится — её можно поправить в самой записи на экране «День».</p>}
      {step && (
        <button type="button" class="link-danger" onClick={() => setAskDelete(true)}>
          Удалить этап
        </button>
      )}
    </Sheet>
  );
}

// ---------- Записать этап в календарь ----------

function BookSheet({
  d,
  plan,
  step,
  onClose,
  onBook,
}: {
  d: AppData;
  plan: Plan;
  step: PlanStep;
  onClose: () => void;
  onBook: (date: string, time: string) => void;
}) {
  const today = todayIso();
  const nextShift = d.shifts.find((s) => s >= today) ?? today;
  const [date, setDate] = useState(nextShift);
  const [time, setTime] = useState('10:00');
  const svc = d.services.find((s) => s.id === step.serviceId);
  const minutes = svc?.minutes ?? 60;
  const index = plan.steps.findIndex((s) => s.id === step.id);
  const clash = date && time ? findOverlap(d, date, time, minutes) : undefined;
  return (
    <Sheet
      title={'Записать: ' + serviceName(d, step.serviceId)}
      subtitle={plan.patient + ' · этап ' + (index + 1) + ' из ' + plan.steps.length + ' · ' + teethLabel(step.teeth) + ' · ' + rub(step.price) + ' · ' + minutes + ' мин'}
      confirmLabel="Да, записать"
      confirmDisabled={!date || !time || !svc}
      onClose={onClose}
      onConfirm={() => onBook(date, time)}
    >
      <div class="grid2">
        <label class="field" for="bk-date">
          Дата
          <input id="bk-date" type="date" min={today} value={date} onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field" for="bk-time">
          Время
          <input id="bk-time" type="time" step={300} value={time} onInput={(e) => setTime((e.target as HTMLInputElement).value)} />
        </label>
      </div>
      {date && (
        <p class="hint">
          {weekdayShort(date)}: {isShift(d, date) ? 'смена' : 'смены нет'}.{!clash && time ? ' В это время свободно.' : ''}
        </p>
      )}
      {clash && <p class="warn-text">Время пересекается: {clash.patient}, {clash.time}</p>}
    </Sheet>
  );
}
