// Пример данных только для разработки: вымышленные пациенты и цены.
// В собранное приложение для врача не попадает (кнопка видна только при `npm run dev`).

import { addDays } from '../calc/calc';
import type { AppData, Appointment, IsoDate } from '../calc/types';
import { emptyData } from '../storage/validate';

export function demoData(today: IsoDate): AppData {
  const d = emptyData();
  d.services = [
    { id: 'caries', name: 'Лечение кариеса', price: 6000, cost: 900, minutes: 60 },
    { id: 'clean', name: 'Профгигиена', price: 5000, cost: 600, minutes: 60 },
    { id: 'crown', name: 'Коронка', price: 25000, cost: 8500, minutes: 90 },
    { id: 'canal', name: 'Лечение каналов', price: 12000, cost: 1800, minutes: 90 },
    { id: 'extract', name: 'Удаление зуба', price: 4000, cost: 400, minutes: 30 },
    { id: 'consult', name: 'Консультация', price: 1500, cost: 100, minutes: 20 },
  ];
  let n = 0;
  const add = (date: IsoDate, time: string, sid: string, patient: string, status: Appointment['status'], paid?: number, extra: Partial<Appointment> = {}) => {
    const s = d.services.find((x) => x.id === sid)!;
    const amount = paid ?? (status === 'done' ? s.price : 0);
    d.appointments.push({
      id: 'demo' + ++n, date, time, minutes: s.minutes, patient, serviceId: sid, price: s.price, cost: s.cost, status,
      payments: amount ? [{ date, amount }] : [], phone: '+7 900 000-00-' + String(n).padStart(2, '0'), ...extra,
    });
  };
  d.shifts = [-12, -9, -7, -5, -2, 0, 2, 5, 7, 9, 12, 14].map((k) => addDays(today, k)).sort();
  add(addDays(today, -7), '10:00', 'canal', 'Павел Н.', 'done', 8500);
  add(addDays(today, -5), '09:00', 'crown', 'Дина С.', 'done');
  add(addDays(today, -2), '12:00', 'clean', 'Марат Ж.', 'done');
  add(today, '09:00', 'caries', 'Анна К.', 'done', undefined, { comment: 'Боится уколов' });
  add(today, '10:30', 'clean', 'Игорь М.', 'done');
  add(today, '12:00', 'crown', 'Светлана Р.', 'done', 19000, { comment: 'Цвет A2' });
  add(today, '14:30', 'caries', 'Тимур А.', 'ok', undefined, { comment: 'Верхний слева' });
  add(today, '16:00', 'canal', 'Ольга Д.', 'wait');
  add(addDays(today, 2), '10:00', 'consult', 'Елена В.', 'wait');
  return d;
}
