import { describe, expect, it } from 'vitest';
import {
  addDays,
  compactRub,
  day,
  debt,
  debtors,
  monthCoverage,
  period,
  rub,
  monthResult,
  workRanking,
  shiftCost,
  totalDebt,
} from './calc';
import type { AppData, Appointment, IsoDate, Service } from './types';

// ---------- Вымышленные данные ----------

const services: Service[] = [
  { id: 'caries', name: 'Лечение кариеса', price: 6000, cost: 900, minutes: 60 },
  { id: 'clean', name: 'Профгигиена', price: 5000, cost: 600, minutes: 60 },
  { id: 'crown', name: 'Коронка', price: 25000, cost: 8500, minutes: 90 },
  { id: 'canal', name: 'Лечение каналов', price: 12000, cost: 1800, minutes: 90 },
  { id: 'extract', name: 'Удаление зуба', price: 4000, cost: 400, minutes: 30 },
  { id: 'consult', name: 'Консультация', price: 1500, cost: 100, minutes: 20 },
];

let n = 0;
function appt(
  date: IsoDate,
  serviceId: string,
  status: Appointment['status'],
  paidAmount?: number,
): Appointment {
  const s = services.find((x) => x.id === serviceId)!;
  const amount = paidAmount ?? (status === 'done' ? s.price : 0);
  return {
    id: 'a' + ++n,
    date,
    time: '10:00',
    minutes: s.minutes,
    patient: 'Пациент ' + n,
    serviceId,
    price: s.price,
    cost: s.cost,
    status,
    payments: amount ? [{ date, amount }] : [],
  };
}

function data(appointments: Appointment[], shifts: IsoDate[], other = 0): AppData {
  return {
    settings: {
      rentMonthly: 90000,
      rentShifts: 12,
      assistantPerShift: 6000,
      otherMonthly: other ? [{ id: 'o1', name: 'Связь', amount: other }] : [],
    },
    services,
    appointments,
    shifts,
    plans: [], patientInfo: {}, monthMaterials: {},
  };
}

const decShifts = (days: number[]): IsoDate[] =>
  days.map((d) => '2026-12-' + String(d).padStart(2, '0'));

// ---------- Смена ----------

describe('стоимость смены', () => {
  it('ассистент 6 000 + аренда 90 000 ÷ 12 = 13 500', () => {
    const c = shiftCost(data([], []).settings);
    expect(c.assistant).toBe(6000);
    expect(c.rent).toBe(7500);
    expect(c.total).toBe(13500);
  });

  it('прочие месячные расходы делятся на смены аренды', () => {
    const c = shiftCost(data([], [], 2400).settings);
    expect(c.other).toBe(200);
    expect(c.total).toBe(13700);
  });

  it('доля аренды не зависит от числа смен в календаре', () => {
    const ten = data([], decShifts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
    const fourteen = data([], decShifts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]));
    expect(day(ten, '2026-12-05').rent).toBe(7500);
    expect(day(fourteen, '2026-12-05').rent).toBe(7500);
  });
});

// ---------- День ----------

describe('чистыми за день', () => {
  it('контрольный пример из CLAUDE.md: получено 30 000 → 30 000 − 6 000 − 7 500 = 16 500; материалы записи не вычитаются', () => {
    const a = appt('2026-12-16', 'caries', 'done', 30000);
    a.price = 30000;
    a.cost = 5000; // старые данные: материалы в записи больше не учитываются
    const r = day(data([a], ['2026-12-16']), '2026-12-16');
    expect(r.received).toBe(30000);
    expect(r.net).toBe(16500);
  });

  it('три приёма, один с долгом → 16 500, если примут всех 34 500', () => {
    const d = '2026-12-16';
    const list = [
      appt(d, 'caries', 'done'),
      appt(d, 'clean', 'done'),
      appt(d, 'crown', 'done', 19000),
      appt(d, 'caries', 'ok'),
      appt(d, 'canal', 'wait'),
    ];
    const r = day(data(list, [d]), d);
    expect(r.received).toBe(30000);
    expect(r.net).toBe(16500);
    expect(r.ifAllAccepted).toBe(16500 + 6000 + 12000);
    expect(r.debts).toBe(6000);
  });

  it('смена без пациентов: расходы смены всё равно вычитаются', () => {
    const d = '2026-12-16';
    const r = day(data([appt(d, 'caries', 'no')], [d]), d);
    expect(r.net).toBe(-13500);
  });

  it('день без смены: расходов нет', () => {
    const r = day(data([], []), '2026-12-17');
    expect(r.isShift).toBe(false);
    expect(r.net).toBe(0);
  });

  it('отменённый визит не даёт дохода', () => {
    const d = '2026-12-16';
    const r = day(data([appt(d, 'crown', 'no')], [d]), d);
    expect(r.received).toBe(0);
    expect(r.ifAllAccepted).toBe(r.net);
  });
});

// ---------- Долги ----------

describe('долги', () => {
  it('цена − оплачено = долг', () => {
    expect(debt(appt('2026-12-09', 'canal', 'done', 8500))).toBe(3500);
  });

  it('у неоказанного приёма долга нет', () => {
    expect(debt(appt('2026-12-20', 'canal', 'wait'))).toBe(0);
  });

  it('переплата не превращается в отрицательный долг', () => {
    expect(debt(appt('2026-12-09', 'consult', 'done', 2000))).toBe(0);
  });

  it('оплата долга идёт в доход дня, когда её получили', () => {
    const a = appt('2026-12-09', 'canal', 'done', 8500);
    a.payments.push({ date: '2026-12-16', amount: 3500 });
    const dd = data([a], ['2026-12-09', '2026-12-16']);
    expect(day(dd, '2026-12-09').received).toBe(8500);
    expect(day(dd, '2026-12-16').received).toBe(3500);
    expect(debt(a)).toBe(0);
  });

  it('оплата долга в день без смены — доход без расходов', () => {
    const a = appt('2026-12-09', 'canal', 'done', 8500);
    a.payments.push({ date: '2026-12-13', amount: 3500 });
    expect(day(data([a], ['2026-12-09']), '2026-12-13').net).toBe(3500);
  });

  it('список должников и общая сумма', () => {
    const dd = data(
      [
        appt('2026-12-16', 'crown', 'done', 19000),
        appt('2026-12-09', 'canal', 'done', 8500),
        appt('2026-12-10', 'clean', 'done'),
      ],
      [],
    );
    expect(totalDebt(dd)).toBe(9500);
    expect(debtors(dd).map((a) => a.date)).toEqual(['2026-12-09', '2026-12-16']);
  });

  it('новая цена услуги не меняет прошлую запись', () => {
    const a = appt('2026-12-09', 'canal', 'done');
    services.find((s) => s.id === 'canal')!.price = 15000;
    try {
      expect(a.price).toBe(12000);
      expect(debt(a)).toBe(0);
    } finally {
      services.find((s) => s.id === 'canal')!.price = 12000;
    }
  });
});

// ---------- Период ----------

describe('итоги за период', () => {
  it('7 дней: сумма, число смен и среднее за смену', () => {
    const list = [
      appt('2026-12-11', 'crown', 'done'), // 25 000
      appt('2026-12-14', 'canal', 'done'), // 12 000
      appt('2026-12-14', 'clean', 'done'), // 5 000
    ];
    const p = period(data(list, ['2026-12-11', '2026-12-14']), '2026-12-16', 7);
    expect(p.days.map((d) => d.date)).toEqual([
      '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16',
    ]);
    expect(p.shifts).toBe(2);
    expect(p.total).toBe(25000 + 12000 + 5000 - 2 * 13500);
    expect(p.avgPerShift).toBe(p.total / 2);
  });

  it('без смен среднее равно нулю, а не делению на ноль', () => {
    expect(period(data([], []), '2026-12-16', 7).avgPerShift).toBe(0);
  });

  it('30 дней переходят через границу месяца', () => {
    const p = period(data([], []), '2027-01-05', 30);
    expect(p.days[0]!.date).toBe('2026-12-07');
    expect(p.days.at(-1)!.date).toBe('2027-01-05');
  });
});

// ---------- Месяц ----------

describe('покрытие аренды месяца', () => {
  it('аренда за месяц полная при 10 сменах', () => {
    const shifts = decShifts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const list = shifts.map((d) => appt(d, 'crown', 'done')); // по 25 000
    const dd = data(list, shifts);
    dd.monthMaterials = { '2026-12': { materials: 60000, lab: 25000 } };
    const m = monthCoverage(dd, '2026-12-31');
    expect(m.fixedMonthly).toBe(90000);
    expect(m.shiftsDone).toBe(10);
    expect(m.materials).toBe(85000);
    expect(m.earned).toBe(10 * (25000 - 6000) - 85000);
    expect(m.surplus).toBe(105000 - 90000);
    expect(m.remaining).toBe(0);
  });

  it('аренда за месяц полная и при 14 сменах', () => {
    const shifts = decShifts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    const m = monthCoverage(data([], shifts), '2026-12-31');
    expect(m.fixedMonthly).toBe(90000);
    expect(m.shiftsDone).toBe(14);
    expect(m.earned).toBe(-14 * 6000);
    expect(m.remaining).toBe(90000 + 84000);
  });

  it('середина месяца: прошедшие и будущие смены считаются отдельно', () => {
    const shifts = decShifts([2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25, 28]);
    const m = monthCoverage(data([appt('2026-12-02', 'crown', 'done')], shifts), '2026-12-16');
    expect(m.shiftsDone).toBe(7);
    expect(m.shiftsAhead).toBe(5);
    expect(m.earned).toBe(25000 - 7 * 6000);
    expect(m.materials).toBeUndefined();
  });

  it('дни прошлого месяца и будущие дни не попадают', () => {
    const list = [appt('2026-11-30', 'crown', 'done'), appt('2026-12-20', 'crown', 'done')];
    const m = monthCoverage(data(list, []), '2026-12-16');
    expect(m.earned).toBe(0);
  });

  it('прочие расходы добавляются к аренде месяца', () => {
    expect(monthCoverage(data([], [], 2400), '2026-12-16').fixedMonthly).toBe(92400);
  });
});

describe('итог месяца с материалами и лабораторией одной суммой', () => {
  it('получено − ассистент за смены − аренда и прочие целиком − материалы месяца', () => {
    const a = appt('2026-12-16', 'caries', 'done', 30000);
    a.payments.push({ date: '2027-01-05', amount: 1000 }); // январская оплата — в январь
    const dd = data([a], decShifts([2, 16]), 13000);
    let m = monthResult(dd, '2026-12');
    expect(m.materials).toBeUndefined();
    expect(m).toMatchObject({ received: 30000, shifts: 2, assistant: 12000, rent: 90000, other: 13000, net: 30000 - 12000 - 90000 - 13000 });
    dd.monthMaterials = { '2026-12': { materials: 3000, lab: 2000 } };
    m = monthResult(dd, '2026-12');
    // Видны раздельно, вычитаются вместе.
    expect(m.costs).toEqual({ materials: 3000, lab: 2000 });
    expect(m.materials).toBe(5000);
    expect(m.net).toBe(30000 - 12000 - 90000 - 13000 - 5000);
    expect(monthResult(dd, '2027-01').received).toBe(1000);
    // Середина месяца: ассистент только за прошедшие смены.
    expect(monthResult(dd, '2026-12', '2026-12-10')).toMatchObject({ shifts: 1, shiftsPlanned: 2, assistant: 6000 });
  });
});

// ---------- Услуги ----------

describe('что принесли проделанные работы за месяц', () => {
  it('считает по принятым записям с их ценой, а не по прайсу; сортирует по заработанному', () => {
    const crown = { ...appt('2026-12-10', 'crown', 'done'), price: 30000 }; // цена в записи выше прайса
    const list = [
      crown,
      appt('2026-12-12', 'caries', 'done'),
      appt('2026-12-14', 'caries', 'done'),
      appt('2026-12-15', 'caries', 'wait'), // не принят — не считается
      appt('2026-12-15', 'extract', 'no'), // отменён — не считается
      appt('2026-11-10', 'canal', 'done'), // раньше 30 дней — не считается
    ];
    const r = workRanking(data(list, []), '2026-12-16');
    expect(r.map((x) => x.name)).toEqual(['Коронка', 'Лечение кариеса']);
    expect(r[0]).toMatchObject({ count: 1, revenue: 30000, minutes: 90, perHour: 20000 });
    expect(r[1]).toMatchObject({ count: 2, revenue: 12000, minutes: 120, perHour: 6000 });
  });

  it('визит по плану делится на услуги этапа', () => {
    const a = { ...appt('2026-12-16', 'caries', 'done'), price: 26000, cost: 4000, minutes: 90, planStepId: 's1' };
    const d = data([a], []);
    d.plans = [
      {
        id: 'p1', patient: 'Орлова М.', lastName: 'Орлова', firstName: 'Марина', created: '2026-12-01',
        steps: [{ id: 's1', items: [
          { id: 'i1', serviceId: 'caries', teeth: '16, 26', price: 6000, qty: 2 },
          { id: 'i2', serviceId: 'extract', teeth: '38', price: 4000, qty: 1 },
        ] }],
      },
    ];
    const r = workRanking(d, '2026-12-16');
    const caries = r.find((x) => x.serviceId === 'caries')!;
    const extract = r.find((x) => x.serviceId === 'extract')!;
    expect(caries.count).toBe(2);
    // Цена 26 000 делится как 12 000 : 4 000.
    expect(caries.revenue).toBe(19500);
    expect(extract.revenue).toBe(6500);
    // Время 90 мин — как 60 : 30.
    expect(caries.minutes).toBe(60);
    expect(extract.minutes).toBe(30);
  });

  it('нет принятых работ — пусто', () => {
    expect(workRanking(data([], []), '2026-12-16')).toEqual([]);
  });
});
// ---------- Мелочи ----------

describe('вспомогательное', () => {
  it('сдвиг даты через конец года', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('короткий формат для столбиков', () => {
    expect(compactRub(14200)).toBe('14,2к');
    expect(compactRub(9800)).toBe('9,8к');
    expect(compactRub(10000)).toBe('10к');
    expect(compactRub(950)).toBe('950');
    expect(compactRub(-6500)).toBe('−6,5к');
  });

  it('формат рублей', () => {
    expect(rub(13500)).toBe('13 500 ₽');
    expect(rub(-10000)).toBe('−10 000 ₽');
    expect(rub(7499.6)).toBe('7 500 ₽');
    expect(rub(0)).toBe('0 ₽');
  });
});
