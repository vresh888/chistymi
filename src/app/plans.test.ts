import { describe, expect, it } from 'vitest';
import type { AppData } from '../calc/types';
import { shiftCost } from '../calc/calc';
import { validateData, emptyData, withTax } from '../storage/validate';
import { acceptVisit, cancelVisit, moveVisit, reopenVisit } from './actions';
import {
  addItem,
  addPlan,
  addStep,
  bookStep,
  deleteItem,
  deletePlan,
  deleteStep,
  editItem,
  editPlan,
  moveStep,
  parseTeeth,
  planOfAppointment,
  planSummary,
  plansForecast,
  sectionTotals,
  setStepSection,
  shortName,
  sortedPlans,
  stepState,
  stepTotal,
  teethCount,
} from './plans';
import { markOf, planMarks, teethNumbers } from './teeth';

// Вымышленные данные.
function base(): AppData {
  const d = emptyData();
  d.services = [
    { id: 'caries', name: 'Лечение кариеса, пломба', price: 7000, cost: 800, minutes: 60 },
    { id: 'canal', name: 'Лечение одного канала', price: 5000, cost: 500, minutes: 60 },
    { id: 'emax', name: 'Коронка E-MAX', price: 33000, cost: 9000, minutes: 60 },
    { id: 'clean', name: 'Профессиональная гигиена', price: 7000, cost: 300, minutes: 60 },
    { id: 'out', name: 'Удаление зуба, простое', price: 5000, cost: 200, minutes: 30 },
  ];
  return d;
}

const PATIENT = { lastName: ' Орлова ', firstName: 'марина', phone: '+7 900 000-00-01' };

/** Этап 1: кариес 16, 26 + каналы 46 ×3 = 29 000; этап 2: гигиена = 7 000; этап 3: удаление 38 = 5 000. */
function withPlan() {
  let { data, id, stepId } = addPlan(base(), PATIENT, '2026-12-01');
  data = addItem(data, id, stepId, { serviceId: 'caries', teeth: '26, 16', price: 7000, qty: 2 }).data;
  data = addItem(data, id, stepId, { serviceId: 'canal', teeth: '46', price: 5000, qty: 3 }).data;
  const s2 = addStep(data, id);
  data = addItem(s2.data, id, s2.id, { serviceId: 'clean', teeth: 'весь рот', price: 7000, qty: 1 }).data;
  const s3 = addStep(data, id);
  data = addItem(s3.data, id, s3.id, { serviceId: 'out', teeth: '38', price: 5000, qty: 1 }).data;
  return { data, planId: id, steps: [stepId, s2.id, s3.id] as [string, string, string] };
}

describe('зубы', () => {
  it('номера по международной схеме и молочные, по порядку', () => {
    expect(parseTeeth('26')).toEqual({ ok: true, value: '26' });
    expect(parseTeeth(' 41,32 31 ')).toEqual({ ok: true, value: '31, 32, 41' });
    expect(parseTeeth('55')).toEqual({ ok: true, value: '55' });
    expect(parseTeeth('Весь рот')).toEqual({ ok: true, value: 'весь рот' });
  });

  it('пусто и не зубы — ошибка', () => {
    expect(parseTeeth('  ').ok).toBe(false);
    expect(parseTeeth('19').ok).toBe(false);
    expect(parseTeeth('60').ok).toBe(false);
    expect(parseTeeth('26, 99').ok).toBe(false);
  });

  it('услуга без зуба не добавляется', () => {
    const { data, id, stepId } = addPlan(base(), PATIENT, '2026-12-01');
    expect(() => addItem(data, id, stepId, { serviceId: 'canal', teeth: '', price: 5000, qty: 1 })).toThrow();
  });

  it('количество по умолчанию — число зубов', () => {
    expect(teethCount('16, 26, 27')).toBe(3);
    expect(teethCount('верхняя челюсть')).toBe(1);
    expect(teethNumbers('весь рот')).toEqual([]);
  });

  it('метки по названию услуги', () => {
    expect(markOf('Лечение кариеса, пломба')).toBe('fill');
    expect(markOf('Лечение одного канала')).toBe('canal');
    expect(markOf('Коронка из циркония')).toBe('crown');
    expect(markOf('Удаление зуба мудрости, сложное')).toBe('out');
    expect(markOf('КЛКТ (3D-снимок челюсти)')).toBe('other');
    const { data } = withPlan();
    const m = planMarks(data, data.plans[0]!);
    expect(m.get(16)).toEqual(['fill']);
    expect(m.get(46)).toEqual(['canal']);
    expect(m.get(38)).toEqual(['out']);
    expect(m.has(11)).toBe(false);
  });
});

describe('пациент', () => {
  it('короткое имя для календаря', () => {
    expect(shortName('Орлова', 'марина')).toBe('Орлова М.');
    expect(shortName('Орлова', '')).toBe('Орлова');
    expect(shortName('', '')).toBe('Без имени');
    const { data } = withPlan();
    expect(data.plans[0]).toMatchObject({ patient: 'Орлова М.', lastName: 'Орлова', firstName: 'марина' });
  });

  it('смена ФИО меняет имя и в будущих записях плана', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[0], '2026-12-22', '10:00');
    const d = editPlan(r.data, planId, { lastName: 'Петрова', firstName: 'Марина', middleName: 'Ивановна' });
    expect(d.appointments[0]).toMatchObject({ patient: 'Петрова М.' });
    expect(d.appointments[0]!.phone).toBeUndefined();
    expect(d.plans[0]!.middleName).toBe('Ивановна');
  });
});

describe('план и календарь', () => {
  it('новый план: всё впереди, ждёт записи', () => {
    const { data } = withPlan();
    expect(stepTotal(data.plans[0]!.steps[0]!)).toBe(29000);
    const s = planSummary(data, data.plans[0]!);
    expect(s).toMatchObject({ total: 41000, paid: 0, remaining: 41000, done: 0, steps: 3, needsBooking: true, complete: false });
  });

  it('пустой этап не считается', () => {
    const { data, planId } = withPlan();
    const d = addStep(data, planId).data;
    expect(planSummary(d, d.plans[0]!).steps).toBe(3);
  });

  it('запись этапа: одна запись на весь этап, цена и материалы — суммы', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[0], '2026-12-22', '10:00');
    const a = r.data.appointments.find((x) => x.id === r.id)!;
    expect(a).toMatchObject({
      patient: 'Орлова М.',
      phone: '+7 900 000-00-01',
      serviceId: 'caries',
      price: 29000,
      cost: 800 * 2 + 500 * 3,
      minutes: 120,
      planStepId: steps[0],
      status: 'wait',
    });
    expect(a.comment).toBe('Лечение кариеса, пломба × 2 (16, 26); Лечение одного канала × 3 (46)');
    expect(stepState(r.data, steps[0]).kind).toBe('booked');
    expect(planOfAppointment(r.data, a)?.index).toBe(0);
    expect(planSummary(r.data, r.data.plans[0]!).needsBooking).toBe(false);
  });

  it('пустой этап записать нельзя', () => {
    const { data, planId } = withPlan();
    const s = addStep(data, planId);
    expect(() => bookStep(s.data, planId, s.id, '2026-12-22', '10:00')).toThrow();
  });

  it('«Принял» отмечает этап сделанным, оплата идёт в план; долг остаётся в «осталось»', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[1], '2026-12-02', '10:00');
    const d = acceptVisit(r.data, r.id, { paid: 3000, cost: 300 }).data;
    expect(stepState(d, steps[1]).kind).toBe('done');
    expect(planSummary(d, d.plans[0]!)).toMatchObject({ done: 1, paid: 3000, remaining: 38000, needsBooking: true });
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

  it('правка и удаление услуги в этапе', () => {
    const { data, planId, steps } = withPlan();
    const item = data.plans[0]!.steps[0]!.items[1]!;
    let d = editItem(data, planId, steps[0], item.id, { serviceId: 'canal', teeth: '46', price: 4000, qty: 2 });
    expect(stepTotal(d.plans[0]!.steps[0]!)).toBe(14000 + 8000);
    d = deleteItem(d, planId, steps[0], item.id);
    expect(d.plans[0]!.steps[0]!.items).toHaveLength(1);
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

  it('порядок этапов меняется', () => {
    const { data, planId, steps } = withPlan();
    const d = moveStep(data, planId, steps[2], -1);
    expect(d.plans[0]!.steps.map((s) => s.id)).toEqual([steps[0], steps[2], steps[1]]);
  });
});

describe('налог в расходах', () => {
  it('новый телефон: налог 13 000 ₽ в месяц уже в прочих расходах, смена стоит дороже на 13 000 / 12', () => {
    const d = emptyData();
    expect(d.settings.otherMonthly).toEqual([{ id: 'tax', name: 'Налог', amount: 13000 }]);
    const c = shiftCost(d.settings);
    expect(c.other).toBeCloseTo(13000 / 12);
    expect(c.total).toBeCloseTo(6000 + 7500 + 13000 / 12);
  });

  it('у тех, кто уже пользуется: налог добавляется один раз и не дублируется', () => {
    const d = emptyData();
    d.settings.otherMonthly = [{ id: 'x', name: 'Бухгалтер', amount: 3000 }];
    const once = withTax(d);
    expect(once.settings.otherMonthly.map((e) => e.name)).toEqual(['Бухгалтер', 'Налог']);
    expect(withTax(once)).toBe(once);
    const own = emptyData();
    own.settings.otherMonthly = [{ id: 'y', name: 'Налог УСН', amount: 9000 }];
    expect(withTax(own)).toBe(own);
  });
});

describe('прогноз, список, хранение', () => {
  it('сколько впереди: записано и не записано', () => {
    const { data, planId, steps } = withPlan();
    const r = bookStep(data, planId, steps[0], '2026-12-22', '10:00');
    expect(plansForecast(r.data)).toEqual({ booked: 29000, unbooked: 12000, waiting: 0 });
    expect(plansForecast(data)).toEqual({ booked: 0, unbooked: 41000, waiting: 1 });
  });

  it('в списке сначала те, кто ждёт записи', () => {
    const { data, planId, steps } = withPlan();
    let d = bookStep(data, planId, steps[0], '2026-12-22', '10:00').data;
    const p = addPlan(d, { lastName: 'Носов', firstName: 'Павел' }, '2026-12-01');
    d = addItem(p.data, p.id, p.stepId, { serviceId: 'canal', teeth: '36', price: 5000, qty: 1 }).data;
    expect(sortedPlans(d).map((x) => x.plan.patient)).toEqual(['Носов П.', 'Орлова М.']);
  });

  it('планы проходят проверку данных и сохраняются в копии', () => {
    const { data, planId, steps } = withPlan();
    const d = bookStep(data, planId, steps[0], '2026-12-22', '10:00').data;
    d.settings.planConsent = 'Согласен.';
    expect(validateData(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  it('данные первой версии без планов открываются', () => {
    const old = JSON.parse(JSON.stringify(base()));
    delete old.plans;
    expect(validateData(old).plans).toEqual([]);
  });

  it('планы прежнего вида (этап = одна услуга) переносятся, связь с календарём сохраняется', () => {
    const old = JSON.parse(JSON.stringify(base()));
    old.plans = [{ id: 'p1', patient: 'Дина С.', created: '2026-12-01', steps: [{ id: 's1', serviceId: 'emax', teeth: '26', price: 33000 }] }];
    old.appointments = [
      { id: 'a1', date: '2026-12-22', time: '10:00', minutes: 60, patient: 'Дина С.', serviceId: 'emax', price: 33000, cost: 9000, status: 'wait', payments: [], planStepId: 's1' },
    ];
    const d = validateData(old);
    expect(d.plans[0]).toEqual({
      id: 'p1',
      patient: 'Дина С.',
      lastName: 'Дина С.',
      firstName: '',
      created: '2026-12-01',
      steps: [{ id: 's1', items: [{ id: 's1-1', serviceId: 'emax', teeth: '26', price: 33000, qty: 1 }] }],
    });
    expect(stepState(d, 's1').kind).toBe('booked');
  });
});

describe('разделы плана', () => {
  it('новый план: первый этап в выбранном разделе', () => {
    const r = addPlan(base(), PATIENT, '2026-12-01', 'orth');
    expect(r.data.plans[0]!.steps[0]).toMatchObject({ id: r.stepId, section: 'orth' });
    expect(addPlan(base(), PATIENT, '2026-12-01').data.plans[0]!.steps[0]!.section).toBeUndefined();
  });

  it('новый этап встаёт в свой раздел, номера сквозные, суммы по разделам', () => {
    const { data, planId, steps } = withPlan();
    const o = addStep(data, planId, 'orth');
    let d = addItem(o.data, planId, o.id, { serviceId: 'emax', teeth: '36', price: 33000, qty: 1 }).data;
    const s = addStep(d, planId, 'surg');
    d = s.data;
    const p = d.plans[0]!;
    expect(p.steps.map((x) => x.id)).toEqual([...steps, s.id, o.id]);
    expect(sectionTotals(p)).toMatchObject([
      { id: 'ther', steps: 3, total: 41000 },
      { id: 'surg', steps: 1, total: 0 },
      { id: 'orth', steps: 1, total: 33000 },
    ]);
  });

  it('перенос в другой раздел и порядок внутри раздела', () => {
    const { data, planId, steps } = withPlan();
    let d = setStepSection(data, planId, steps[2], 'surg');
    expect(d.plans[0]!.steps.map((x) => x.section)).toEqual([undefined, undefined, 'surg']);
    d = setStepSection(d, planId, steps[0], 'orth');
    expect(d.plans[0]!.steps.map((x) => x.id)).toEqual([steps[1], steps[2], steps[0]]);
    // Через границу раздела этап не двигается.
    expect(moveStep(d, planId, steps[2], 1).plans[0]!.steps.map((x) => x.id)).toEqual([steps[1], steps[2], steps[0]]);
    d = setStepSection(d, planId, steps[0], 'ther');
    expect(d.plans[0]!.steps[1]!.section).toBeUndefined();
    // Раздел сохраняется при чтении данных.
    const back = validateData(JSON.parse(JSON.stringify(setStepSection(d, planId, steps[1], 'orth'))));
    expect(back.plans[0]!.steps.map((x) => x.section ?? 'ther')).toEqual(['ther', 'surg', 'orth']);
  });
});