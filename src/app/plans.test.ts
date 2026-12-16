import { describe, expect, it } from 'vitest';
import type { AppData } from '../calc/types';
import { validateData, emptyData } from '../storage/validate';
import { acceptVisit, cancelVisit, moveVisit, reopenVisit } from './actions';
import {
  addPlan,
  addStep,
  bookStep,
  deletePlan,
  deleteStep,
  editPlan,
  moveStep,
  parseTeeth,
  planOfAppointment,
  planSummary,
  plansForecast,
  sortedPlans,
  stepState,
} from './plans';

// Вымышленные данные.
function base(): AppData {
  const d = emptyData();
  d.services = [
    { id: 'canal', name: 'Лечение канала', price: 5000, cost: 500, minutes: 60 },
    { id: 'emax', name: 'Коронка E-MAX', price: 33000, cost: 9000, minutes: 60 },
    { id: 'clean', name: 'Профгигиена', price: 7000, cost: 300, minutes: 60 },
  ];
  return d;
}

function withPlan() {
  let { data, id } = addPlan(base(), { patient: ' Дина С. ', phone: '+7 900 000-00-01' }, '2026-12-01');
  data = addStep(data, id, { serviceId: 'canal', teeth: '26', price: 5000 });
  data = addStep(data, id, { serviceId: 'emax', teeth: '26', price: 33000 });
  data = addStep(data, id, { serviceId: 'clean', teeth: 'весь рот', price: 7000 });
  const plan = data.plans[0]!;
  return { data, planId: id, steps: plan.steps.map((s) => s.id) as [string, string, string] };
}

describe('зубы', () => {
  it('номера по международной схеме и молочные', () => {
    expect(parseTeeth('26')).toEqual({ ok: true, value: '26' });
    expect(parseTeeth(' 31,32 41 ')).toEqual({ ok: true, value: '31, 32, 41' });
    expect(parseTeeth('55')).toEqual({ ok: true, value: '55' });
    expect(parseTeeth('Весь рот')).toEqual({ ok: true, value: 'весь рот' });
  });

  it('пусто и не зубы — ошибка', () => {
    expect(parseTeeth('  ').ok).toBe(false);
    expect(parseTeeth('19').ok).toBe(false);
    expect(parseTeeth('60').ok).toBe(false);
    expect(parseTeeth('26, 99').ok).toBe(false);
  });

  it('этап без зуба не добавляется', () => {
    const { data, id } = addPlan(base(), { patient: 'Дина С.' }, '2026-12-01');
    expect(() => addStep(data, id, { serviceId: 'canal', teeth: '', price: 5000 })).toThrow();
  });
});

describe('план и календарь', () => {
  it('новый план: всё впереди, ждёт записи', () => {
    const { data } = withPlan();
    const s = planSummary(data, data.plans[0]!);
    expect(s).toMatchObject({ total: 45000, paid: 0, remaining: 45000, done: 0, steps: 3, needsBooking: true, complete: false });
  });

  it('запись этапа создаёт обычную запись с ценой этапа и пометкой', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[1], '2026-12-22', '10:00');
    const a = r.data.appointments.find((x) => x.id === r.id)!;
    expect(a).toMatchObject({ patient: 'Дина С.', phone: '+7 900 000-00-01', serviceId: 'emax', price: 33000, cost: 9000, planStepId: steps[1], status: 'wait' });
    expect(stepState(r.data, steps[1]).kind).toBe('booked');
    expect(planOfAppointment(r.data, a)?.index).toBe(1);
    expect(planSummary(r.data, r.data.plans[0]!).needsBooking).toBe(false);
  });

  it('«Принял» отмечает этап сделанным, оплата идёт в план; долг остаётся в «осталось»', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[0], '2026-12-02', '10:00');
    const d = acceptVisit(r.data, r.id, { paid: 3000, cost: 500 }).data;
    expect(stepState(d, steps[0]).kind).toBe('done');
    expect(planSummary(d, d.plans[0]!)).toMatchObject({ done: 1, paid: 3000, remaining: 42000, needsBooking: true });
  });

  it('перенос виден в плане, отмена возвращает этап в «не записан»', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[0], '2026-12-02', '10:00');
    const moved = moveVisit(r.data, r.id, '2026-12-05', '12:00');
    const st = stepState(moved, steps[0]);
    expect(st.kind === 'booked' && st.a.date).toBe('2026-12-05');
    expect(stepState(cancelVisit(moved, r.id), steps[0]).kind).toBe('none');
  });

  it('«Вернуть в запланированные» после приёма — этап снова записан', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[0], '2026-12-02', '10:00');
    const d = reopenVisit(acceptVisit(r.data, r.id, { paid: 5000, cost: 500 }).data, r.id);
    expect(stepState(d, steps[0]).kind).toBe('booked');
  });

  it('все этапы сделаны — план завершён', () => {
    let { data, planId, steps } = withPlan();
    for (const s of steps) {
      const r = bookStep(data, planId, s, '2026-12-02', '10:00');
      data = acceptVisit(r.data, r.id, { paid: 99999, cost: 0 }).data;
    }
    expect(planSummary(data, data.plans[0]!)).toMatchObject({ complete: true, needsBooking: false, remaining: 0 });
  });

  it('удаление этапа или плана оставляет запись в календаре без пометки', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[0], '2026-12-22', '10:00');
    const d1 = deleteStep(r.data, planId, steps[0]);
    expect(d1.appointments.find((a) => a.id === r.id)?.planStepId).toBeUndefined();
    const d2 = deletePlan(r.data, planId);
    expect(d2.plans).toHaveLength(0);
    expect(d2.appointments).toHaveLength(1);
    expect(d2.appointments[0]!.planStepId).toBeUndefined();
  });

  it('смена имени меняет его и в будущих записях плана', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[0], '2026-12-22', '10:00');
    const d = editPlan(r.data, planId, { patient: 'Дина Сергеевна' });
    expect(d.appointments[0]).toMatchObject({ patient: 'Дина Сергеевна' });
    expect(d.appointments[0]!.phone).toBeUndefined();
  });

  it('порядок этапов меняется', () => {
    const { data, planId, steps } = withPlan();
    const d = moveStep(data, planId, steps[2], -1);
    expect(d.plans[0]!.steps.map((s) => s.id)).toEqual([steps[0], steps[2], steps[1]]);
  });
});

describe('прогноз и список', () => {
  it('сколько впереди: записано и не записано', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[1], '2026-12-22', '10:00');
    expect(plansForecast(r.data)).toEqual({ booked: 33000, unbooked: 12000, waiting: 0 });
    expect(plansForecast(data)).toEqual({ booked: 0, unbooked: 45000, waiting: 1 });
  });

  it('в списке сначала те, кто ждёт записи', () => {
    const { data, planId, steps } = withPlan();
    let d = bookStep(data, planId, steps[0], '2026-12-22', '10:00').data;
    d = addPlan(d, { patient: 'Павел Н.' }, '2026-12-01').data;
    const pavel = d.plans[1]!.id;
    d = addStep(d, pavel, { serviceId: 'canal', teeth: '36', price: 5000 });
    expect(sortedPlans(d).map((x) => x.plan.patient)).toEqual(['Павел Н.', 'Дина С.']);
  });

  it('планы проходят проверку данных и сохраняются в копии', () => {
    const { data, planId, steps } = withPlan();
    const d = bookStep(data, planId, steps[0], '2026-12-22', '10:00').data;
    expect(validateData(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  it('данные первой версии без планов открываются', () => {
    const old = JSON.parse(JSON.stringify(base()));
    delete old.plans;
    expect(validateData(old).plans).toEqual([]);
  });
});
