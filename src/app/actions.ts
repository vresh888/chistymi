// Действия с записями. Каждое берёт данные и возвращает новые, не меняя старые:
// так работает кнопка «Отменить» — достаточно вернуть прежнюю копию.

import { debt } from '../calc/calc';
import { costsFromItems } from '../calc/costs';
import type { AppData, Appointment, CostItem, IsoDate, MonthCosts } from '../calc/types';

export const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

const clone = (d: AppData): AppData => structuredClone(d);

function find(d: AppData, id: string): Appointment {
  const a = d.appointments.find((x) => x.id === id);
  if (!a) throw new Error('Запись не найдена');
  return a;
}

const toMinutes = (t: string): number => {
  const [h, m] = t.split(':').map(Number) as [number, number];
  return h * 60 + m;
};

export interface AppointmentInput {
  patient: string;
  phone?: string;
  serviceId: string;
  date: IsoDate;
  time: string;
  /** Цена для этого пациента; по умолчанию — цена услуги. */
  price?: number;
  minutes?: number;
  comment?: string;
}

function cleanText(s: string | undefined): string | undefined {
  const t = s?.trim();
  return t ? t : undefined;
}

/** Новая запись. Цена и себестоимость копируются из услуги. */
export function addAppointment(data: AppData, input: AppointmentInput): { data: AppData; id: string } {
  const s = data.services.find((x) => x.id === input.serviceId);
  if (!s) throw new Error('Услуга не найдена');
  const d = clone(data);
  const a: Appointment = {
    id: newId(),
    date: input.date,
    time: input.time,
    minutes: input.minutes ?? s.minutes,
    patient: input.patient.trim() || 'Без имени',
    serviceId: s.id,
    price: input.price ?? s.price,
    cost: s.cost,
    status: 'wait',
    payments: [],
  };
  const phone = cleanText(input.phone);
  const comment = cleanText(input.comment);
  if (phone) a.phone = phone;
  if (comment) a.comment = comment;
  d.appointments.push(a);
  return { data: d, id: a.id };
}

/** Изменить пациента, телефон, услугу, цену, длительность или комментарий. Дата и время — через moveVisit. */
export function editAppointment(
  data: AppData,
  id: string,
  input: Omit<AppointmentInput, 'date' | 'time'>,
): AppData {
  const d = clone(data);
  const a = find(d, id);
  if (input.serviceId !== a.serviceId) {
    const s = d.services.find((x) => x.id === input.serviceId);
    if (!s) throw new Error('Услуга не найдена');
    a.serviceId = s.id;
    a.cost = s.cost;
    a.price = input.price ?? s.price;
    a.minutes = input.minutes ?? s.minutes;
  } else {
    if (input.price !== undefined) a.price = input.price;
    if (input.minutes !== undefined) a.minutes = input.minutes;
  }
  a.patient = input.patient.trim() || 'Без имени';
  const phone = cleanText(input.phone);
  const comment = cleanText(input.comment);
  if (phone) a.phone = phone;
  else delete a.phone;
  if (comment) a.comment = comment;
  else delete a.comment;
  return d;
}

export function confirmVisit(data: AppData, id: string): AppData {
  const d = clone(data);
  const a = find(d, id);
  if (a.status === 'wait') a.status = 'ok';
  return d;
}

export interface AcceptInput {
  /** Сколько пациент заплатил сейчас. Меньше цены — остаток станет долгом. */
  paid: number;
  /** Фактические материалы на этот приём. */
  cost: number;
  /** Следующий визит, если назначили. */
  next?: { date: IsoDate; time: string };
}

/** Приём состоялся. Оплата записывается датой приёма. */
export function acceptVisit(data: AppData, id: string, input: AcceptInput): { data: AppData; nextId?: string } {
  const d = clone(data);
  const a = find(d, id);
  a.status = 'done';
  a.cost = Math.max(0, input.cost);
  a.payments = input.paid > 0 ? [{ date: a.date, amount: input.paid }] : [];
  if (!input.next) return { data: d };

  const s = d.services.find((x) => x.id === a.serviceId);
  const next: Appointment = {
    id: newId(),
    date: input.next.date,
    time: input.next.time,
    minutes: s?.minutes ?? a.minutes,
    patient: a.patient,
    serviceId: a.serviceId,
    price: s?.price ?? a.price,
    cost: s?.cost ?? a.cost,
    status: 'wait',
    payments: [],
  };
  if (a.phone) next.phone = a.phone;
  d.appointments.push(next);
  return { data: d, nextId: next.id };
}

/** Перенос. Подтверждение сбрасывается: пациенту нужно согласовать новое время. */
export function moveVisit(data: AppData, id: string, date: IsoDate, time: string): AppData {
  const d = clone(data);
  const a = find(d, id);
  if (a.status === 'done') throw new Error('Принятый приём не переносится');
  const changed = a.date !== date || a.time !== time;
  a.date = date;
  a.time = time;
  if (changed && a.status === 'ok') a.status = 'wait';
  if (a.status === 'no') a.status = 'wait';
  return d;
}

export function cancelVisit(data: AppData, id: string): AppData {
  const d = clone(data);
  find(d, id).status = 'no';
  return d;
}

/**
 * Удалить запись совсем (ошибочная, дубль). Пропадают и её оплаты — доход дня пересчитается.
 * Этап плана, если запись была по плану, снова становится «не записан».
 */
export function deleteAppointment(data: AppData, id: string): AppData {
  const d = clone(data);
  find(d, id);
  d.appointments = d.appointments.filter((a) => a.id !== id);
  return d;
}

/** Вернуть принятый или отменённый визит в запланированные. Оплата убирается. */
export function reopenVisit(data: AppData, id: string): AppData {
  const d = clone(data);
  const a = find(d, id);
  a.status = 'wait';
  a.payments = [];
  return d;
}

/** Пациент погасил долг. Деньги идут в доход дня `date`. */
export function payDebt(data: AppData, id: string, date: IsoDate, amount?: number): AppData {
  const d = clone(data);
  const a = find(d, id);
  const left = debt(a);
  const pay = Math.min(left, amount ?? left);
  if (pay > 0) a.payments.push({ date, amount: pay });
  return d;
}

export function toggleShift(data: AppData, date: IsoDate): AppData {
  const d = clone(data);
  d.shifts = d.shifts.includes(date) ? d.shifts.filter((x) => x !== date) : [...d.shifts, date].sort();
  return d;
}

/** Запись, с которой пересекается время, если есть. Отменённые не мешают. */
export function findOverlap(
  data: AppData,
  date: IsoDate,
  time: string,
  minutes: number,
  exceptId?: string,
): Appointment | undefined {
  const start = toMinutes(time);
  return data.appointments.find(
    (a) =>
      a.id !== exceptId &&
      a.date === date &&
      a.status !== 'no' &&
      toMinutes(a.time) < start + minutes &&
      start < toMinutes(a.time) + a.minutes,
  );
}

// ---------- Услуги ----------

export interface ServiceInput {
  name: string;
  price: number;
  cost: number;
  minutes: number;
}

function cleanService(input: ServiceInput): ServiceInput {
  return {
    name: input.name.trim() || 'Без названия',
    price: Math.max(0, input.price),
    cost: Math.max(0, input.cost),
    minutes: Math.max(5, Math.round(input.minutes) || 5),
  };
}

export function addService(data: AppData, input: ServiceInput): { data: AppData; id: string } {
  const d = clone(data);
  const id = newId();
  d.services.push({ id, ...cleanService(input) });
  return { data: d, id };
}

/** Новая цена и себестоимость действуют только для новых записей: в старых они сохранены. */
export function updateService(data: AppData, id: string, input: ServiceInput): AppData {
  const d = clone(data);
  const s = d.services.find((x) => x.id === id);
  if (!s) throw new Error('Услуга не найдена');
  Object.assign(s, cleanService(input));
  return d;
}

/** Удаление услуги. Записи остаются со своими ценами, в них будет написано «Услуга удалена». */
export function deleteService(data: AppData, id: string): AppData {
  const d = clone(data);
  d.services = d.services.filter((x) => x.id !== id);
  return d;
}

/** Сколько ещё не состоявшихся записей с этой услугой. */
export const openWithService = (data: AppData, id: string): number =>
  data.appointments.filter((a) => a.serviceId === id && (a.status === 'wait' || a.status === 'ok')).length;

// ---------- Настройки расходов ----------

export interface CostsInput {
  rentMonthly: number;
  rentShifts: number;
  assistantPerShift: number;
}

export function updateCosts(data: AppData, input: CostsInput): AppData {
  const d = clone(data);
  d.settings.rentMonthly = Math.max(0, input.rentMonthly);
  d.settings.rentShifts = Math.max(1, Math.round(input.rentShifts) || 1);
  d.settings.assistantPerShift = Math.max(0, input.assistantPerShift);
  return d;
}

export function saveExpense(data: AppData, input: { id?: string | undefined; name: string; amount: number }): AppData {
  const d = clone(data);
  const e = { id: input.id ?? newId(), name: input.name.trim() || 'Расход', amount: Math.max(0, input.amount) };
  const i = d.settings.otherMonthly.findIndex((x) => x.id === e.id);
  if (i >= 0) d.settings.otherMonthly[i] = e;
  else d.settings.otherMonthly.push(e);
  return d;
}

export function deleteExpense(data: AppData, id: string): AppData {
  const d = clone(data);
  d.settings.otherMonthly = d.settings.otherMonthly.filter((x) => x.id !== id);
  return d;
}

// ---------- Напоминание пациенту ----------

export function reminderText(a: Appointment, when: string): string {
  return (
    'Здравствуйте, ' + a.patient + '! Напоминаем о визите к стоматологу ' + when + ' в ' + a.time +
    '. Подтвердите, пожалуйста, что придёте.'
  );
}

/** Номер для WhatsApp: только цифры, российский номер с 8 или без кода — в формат 7XXXXXXXXXX. */
export function normalizePhone(phone: string | undefined): string | null {
  if (!phone) return null;
  let p = phone.replace(/\D/g, '');
  if (p.length === 11 && p.startsWith('8')) p = '7' + p.slice(1);
  if (p.length === 10) p = '7' + p;
  return p.length >= 10 ? p : null;
}

export function whatsappUrl(phone: string | undefined, text: string): string | null {
  const p = normalizePhone(phone);
  return p ? 'https://wa.me/' + p + '?text=' + encodeURIComponent(text) : null;
}

/** Внести материалы и лабораторию за месяц 'ГГГГ-ММ' (две суммы); null — убрать. */
export function setMonthMaterials(data: AppData, month: string, costs: MonthCosts | null): AppData {
  const d = clone(data);
  d.monthMaterials = { ...(d.monthMaterials ?? {}) };
  const r = (n: number) => Math.max(0, Math.round(n || 0));
  if (costs === null) delete d.monthMaterials[month];
  else d.monthMaterials[month] = { materials: r(costs.materials), lab: r(costs.lab) };
  return d;
}


/** Покупки месяца; старые суммы без списка показываются строками «внесено раньше». */
export function costItems(c: MonthCosts | undefined): CostItem[] {
  if (!c) return [];
  if (c.items) return c.items;
  const out: CostItem[] = [];
  if (c.materials > 0) out.push({ id: 'old-materials', date: '', kind: 'materials', amount: c.materials });
  if (c.lab > 0) out.push({ id: 'old-lab', date: '', kind: 'lab', amount: c.lab });
  return out;
}

/** Добавить покупку материалов или лаборатории к месяцу: сумма месяца складывается сама. */
export function addMonthCost(data: AppData, month: string, item: Omit<CostItem, 'id'>): AppData {
  const d = clone(data);
  d.monthMaterials = { ...(d.monthMaterials ?? {}) };
  const note = item.note?.trim();
  const next: CostItem = { id: newId(), date: item.date, kind: item.kind, amount: Math.max(0, Math.round(item.amount || 0)), ...(note ? { note } : {}) };
  d.monthMaterials[month] = costsFromItems([...costItems(d.monthMaterials[month]), next]);
  return d;
}

/** Убрать одну покупку. Если покупок не осталось — месяц снова «не внесён». */
export function removeMonthCost(data: AppData, month: string, id: string): AppData {
  const d = clone(data);
  d.monthMaterials = { ...(d.monthMaterials ?? {}) };
  const rest = costItems(d.monthMaterials[month]).filter((i) => i.id !== id);
  if (rest.length) d.monthMaterials[month] = costsFromItems(rest);
  else delete d.monthMaterials[month];
  return d;
}
