import { describe, expect, it } from 'vitest';
import { day, debt, shiftCost } from '../calc/calc';
import type { AppData } from '../calc/types';
import { emptyData, validateData } from '../storage/validate';
import {
  acceptVisit,
  addAppointment,
  addService,
  deleteExpense,
  deleteService,
  saveExpense,
  setMonthMaterials,
  addMonthCost,
  removeMonthCost,
  updateCosts,
  openWithService,
  updateService,
  cancelVisit,
  confirmVisit,
  deleteAppointment,
  editAppointment,
  findOverlap,
  moveVisit,
  normalizePhone,
  payDebt,
  reminderText,
  reopenVisit,
  toggleShift,
  whatsappUrl,
} from './actions';

// Вымышленные данные.
function base(): AppData {
  const d = emptyData();
  d.settings.otherMonthly = []; // расчёты ниже — без налога
  d.services = [
    { id: 'caries', name: 'Лечение кариеса', price: 6000, cost: 900, minutes: 60 },
    { id: 'crown', name: 'Коронка', price: 25000, cost: 8500, minutes: 90 },
  ];
  d.shifts = ['2026-12-16'];
  return d;
}

function withVisit(serviceId = 'caries') {
  return addAppointment(base(), { patient: ' Тимур А. ', phone: '8 900 000-00-00', serviceId, date: '2026-12-16', time: '14:30' });
}

describe('новая запись', () => {
  it('копирует цену, себестоимость и длительность из услуги и ждёт подтверждения', () => {
    const { data, id } = withVisit();
    const a = data.appointments.find((x) => x.id === id)!;
    expect(a).toMatchObject({ patient: 'Тимур А.', price: 6000, cost: 900, minutes: 60, status: 'wait', payments: [] });
  });

  it('не меняет исходные данные', () => {
    const d = base();
    addAppointment(d, { patient: 'X', serviceId: 'caries', date: '2026-12-16', time: '10:00' });
    expect(d.appointments).toHaveLength(0);
  });

  it('пустой комментарий и телефон не сохраняются', () => {
    const { data } = addAppointment(base(), { patient: 'X', serviceId: 'caries', date: '2026-12-16', time: '10:00', comment: '  ', phone: '' });
    expect(data.appointments[0]).not.toHaveProperty('comment');
    expect(data.appointments[0]).not.toHaveProperty('phone');
  });
});

describe('подтверждение, приём, перенос, отмена', () => {
  it('подтвердил: ждёт → подтверждён', () => {
    const { data, id } = withVisit();
    expect(confirmVisit(data, id).appointments[0]!.status).toBe('ok');
  });

  it('принял полностью: доход попадает в день приёма, материалы — нет (они за месяц)', () => {
    const { data, id } = withVisit();
    const { data: d } = acceptVisit(data, id, { paid: 6000, cost: 900 });
    const r = day(d, '2026-12-16');
    expect(r.received).toBe(6000);
    expect(r.net).toBe(6000 - 13500);
  });

  it('материалы и лаборатория за месяц: внести, поменять, убрать', () => {
    let d = setMonthMaterials(base(), '2026-12', { materials: 31250.4, lab: 10000 });
    expect(d.monthMaterials).toEqual({ '2026-12': { materials: 31250, lab: 10000 } });
    d = setMonthMaterials(d, '2026-12', null);
    expect(d.monthMaterials).toEqual({});
  });

  it('покупки за месяц складываются сами, лишнюю можно убрать', () => {
    let d = addMonthCost(base(), '2026-12', { date: '2026-12-16', kind: 'materials', amount: 25000 });
    d = addMonthCost(d, '2026-12', { date: '2026-12-17', kind: 'materials', amount: 7000, note: ' композит ' });
    d = addMonthCost(d, '2026-12', { date: '2026-12-17', kind: 'lab', amount: 12000 });
    expect(d.monthMaterials['2026-12']).toMatchObject({ materials: 32000, lab: 12000 });
    expect(d.monthMaterials['2026-12']!.items![1]!.note).toBe('композит');
    // переживает сохранение и чтение
    expect(validateData(JSON.parse(JSON.stringify(d))).monthMaterials['2026-12']).toEqual(d.monthMaterials['2026-12']);
    const first = d.monthMaterials['2026-12']!.items![0]!.id;
    d = removeMonthCost(d, '2026-12', first);
    expect(d.monthMaterials['2026-12']).toMatchObject({ materials: 7000, lab: 12000 });
    for (const i of d.monthMaterials['2026-12']!.items!) d = removeMonthCost(d, '2026-12', i.id);
    expect(d.monthMaterials).toEqual({});
  });

  it('к сумме, внесённой раньше одной строкой, новая покупка прибавляется', () => {
    let d = setMonthMaterials(base(), '2026-12', { materials: 25000, lab: 5000 });
    d = addMonthCost(d, '2026-12', { date: '2026-12-17', kind: 'materials', amount: 3000 });
    expect(d.monthMaterials['2026-12']).toMatchObject({ materials: 28000, lab: 5000 });
    expect(d.monthMaterials['2026-12']!.items!.map((i) => i.date)).toEqual(['', '', '2026-12-17']);
  });

  it('старая копия с одной суммой за месяц читается как материалы, лаборатория 0', () => {
    const old = { ...base(), monthMaterials: { '2026-11': 40000 } };
    expect(validateData(JSON.parse(JSON.stringify(old))).monthMaterials).toEqual({ '2026-11': { materials: 40000, lab: 0 } });
  });

  it('принял с недоплатой: остаток становится долгом', () => {
    const { data, id } = withVisit('crown');
    const { data: d } = acceptVisit(data, id, { paid: 19000, cost: 8500 });
    expect(debt(d.appointments[0]!)).toBe(6000);
  });

  it('принял и назначил следующий визит: новая запись по текущей цене услуги', () => {
    const { data, id } = withVisit();
    data.services[0]!.price = 6500;
    const { data: d, nextId } = acceptVisit(data, id, { paid: 6000, cost: 900, next: { date: '2026-12-23', time: '10:00' } });
    const next = d.appointments.find((x) => x.id === nextId)!;
    expect(next).toMatchObject({ patient: 'Тимур А.', date: '2026-12-23', time: '10:00', price: 6500, status: 'wait', phone: '8 900 000-00-00' });
    expect(d.appointments.find((x) => x.id === id)!.price).toBe(6000);
  });

  it('перенос подтверждённого визита снова требует подтверждения', () => {
    const { data, id } = withVisit();
    const d = moveVisit(confirmVisit(data, id), id, '2026-12-18', '14:30');
    expect(d.appointments[0]).toMatchObject({ date: '2026-12-18', status: 'wait' });
  });

  it('перенос на то же время не сбрасывает подтверждение', () => {
    const { data, id } = withVisit();
    expect(moveVisit(confirmVisit(data, id), id, '2026-12-16', '14:30').appointments[0]!.status).toBe('ok');
  });

  it('принятый приём перенести нельзя', () => {
    const { data, id } = withVisit();
    const { data: d } = acceptVisit(data, id, { paid: 6000, cost: 900 });
    expect(() => moveVisit(d, id, '2026-12-18', '10:00')).toThrow();
  });

  it('отмена и возврат в запланированные', () => {
    const { data, id } = withVisit();
    const { data: done } = acceptVisit(data, id, { paid: 6000, cost: 900 });
    expect(cancelVisit(data, id).appointments[0]!.status).toBe('no');
    const back = reopenVisit(done, id).appointments[0]!;
    expect(back.status).toBe('wait');
    expect(back.payments).toEqual([]);
  });
});

describe('удаление записи', () => {
  it('запись пропадает вместе с оплатой, доход дня пересчитывается, другие записи на месте', () => {
    const r = withVisit();
    let d = acceptVisit(r.data, r.id, { paid: 6000, cost: 900 }).data;
    const other = addAppointment(d, { patient: 'Анна К.', serviceId: 'crown', date: '2026-12-16', time: '10:00' });
    d = other.data;
    expect(day(d, '2026-12-16').received).toBe(6000);
    d = deleteAppointment(d, r.id);
    expect(d.appointments.map((a) => a.id)).toEqual([other.id]);
    expect(day(d, '2026-12-16').received).toBe(0);
    expect(() => deleteAppointment(d, 'нет-такой')).toThrow();
  });
});

describe('изменение записи', () => {
  it('смена услуги берёт её цену и себестоимость', () => {
    const { data, id } = withVisit();
    const a = editAppointment(data, id, { patient: 'Тимур А.', serviceId: 'crown' }).appointments[0]!;
    expect(a).toMatchObject({ serviceId: 'crown', price: 25000, cost: 8500, minutes: 90 });
  });

  it('своя цена для пациента сохраняется', () => {
    const { data, id } = withVisit();
    expect(editAppointment(data, id, { patient: 'Тимур А.', serviceId: 'caries', price: 5000 }).appointments[0]!.price).toBe(5000);
  });

  it('стёртый телефон удаляется', () => {
    const { data, id } = withVisit();
    expect(editAppointment(data, id, { patient: 'Тимур А.', serviceId: 'caries', phone: '' }).appointments[0]).not.toHaveProperty('phone');
  });
});

describe('долг и смены', () => {
  it('оплата долга в другой день идёт в доход этого дня', () => {
    const { data, id } = withVisit('crown');
    const { data: d } = acceptVisit(data, id, { paid: 19000, cost: 8500 });
    const paid = payDebt(d, id, '2026-12-18');
    expect(debt(paid.appointments[0]!)).toBe(0);
    expect(day(paid, '2026-12-18').received).toBe(6000);
  });

  it('отметить и снять смену', () => {
    const d = toggleShift(base(), '2026-12-18');
    expect(d.shifts).toEqual(['2026-12-16', '2026-12-18']);
    expect(toggleShift(d, '2026-12-16').shifts).toEqual(['2026-12-18']);
  });
});

describe('услуги', () => {
  it('добавление с очисткой значений', () => {
    const { data, id } = addService(base(), { name: '  Пломба ', price: 3000, cost: -5, minutes: 0 });
    expect(data.services.find((s) => s.id === id)).toMatchObject({ name: 'Пломба', price: 3000, cost: 0, minutes: 5 });
  });

  it('новая цена не меняет уже созданные записи', () => {
    const { data, id } = withVisit();
    const d = updateService(data, 'caries', { name: 'Лечение кариеса', price: 7000, cost: 1000, minutes: 60 });
    expect(d.appointments.find((a) => a.id === id)).toMatchObject({ price: 6000, cost: 900 });
    expect(d.services.find((s) => s.id === 'caries')!.price).toBe(7000);
  });

  it('удаление оставляет записи и считает будущие визиты', () => {
    const { data } = withVisit();
    expect(openWithService(data, 'caries')).toBe(1);
    const d = deleteService(data, 'caries');
    expect(d.services.map((s) => s.id)).toEqual(['crown']);
    expect(d.appointments).toHaveLength(1);
  });
});

describe('настройки расходов', () => {
  it('аренда и ассистент меняют расход за смену', () => {
    const d = updateCosts(base(), { rentMonthly: 100000, rentShifts: 10, assistantPerShift: 5000 });
    expect(shiftCost(d.settings)).toMatchObject({ rent: 10000, assistant: 5000 });
  });

  it('смен в аренде не меньше одной', () => {
    expect(updateCosts(base(), { rentMonthly: 90000, rentShifts: 0, assistantPerShift: 6000 }).settings.rentShifts).toBe(1);
  });

  it('прочие расходы: добавить, изменить, удалить', () => {
    let d = saveExpense(base(), { name: 'Бухгалтер', amount: 12000 });
    expect(shiftCost(d.settings).other).toBe(1000);
    const id = d.settings.otherMonthly[0]!.id;
    d = saveExpense(d, { id, name: 'Бухгалтер', amount: 24000 });
    expect(d.settings.otherMonthly).toHaveLength(1);
    expect(shiftCost(d.settings).other).toBe(2000);
    d = deleteExpense(d, id);
    expect(shiftCost(d.settings).other).toBe(0);
  });
});

describe('пересечение времени', () => {
  it('находит пересечение и не считает отменённые и соседние', () => {
    const { data, id } = withVisit(); // 14:30–15:30
    expect(findOverlap(data, '2026-12-16', '15:00', 30)?.id).toBe(id);
    expect(findOverlap(data, '2026-12-16', '15:30', 30)).toBeUndefined();
    expect(findOverlap(data, '2026-12-16', '14:00', 30)).toBeUndefined();
    expect(findOverlap(data, '2026-12-16', '15:00', 30, id)).toBeUndefined();
    expect(findOverlap(cancelVisit(data, id), '2026-12-16', '15:00', 30)).toBeUndefined();
  });
});

describe('напоминание в WhatsApp', () => {
  it('приводит российские номера к виду 7XXXXXXXXXX', () => {
    expect(normalizePhone('8 (900) 000-00-00')).toBe('79000000000');
    expect(normalizePhone('+7 900 000 00 00')).toBe('79000000000');
    expect(normalizePhone('900 000 00 00')).toBe('79000000000');
    expect(normalizePhone('123')).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
  });

  it('ссылка с готовым текстом', () => {
    const { data } = withVisit();
    const text = reminderText(data.appointments[0]!, 'завтра');
    expect(text).toBe('Здравствуйте, Тимур А.! Напоминаем о визите к стоматологу завтра в 14:30. Подтвердите, пожалуйста, что придёте.');
    expect(whatsappUrl('8 900 000-00-00', text)).toBe('https://wa.me/79000000000?text=' + encodeURIComponent(text));
    expect(whatsappUrl('', text)).toBeNull();
  });
});
