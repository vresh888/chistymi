// Проверка данных: при загрузке из памяти телефона и при восстановлении из файла.
// Цель — не пустить в приложение битые данные, которые сломают расчёты.

import { defaultServices } from '../app/priceList';
import type { AppData, Appointment, AppointmentStatus, MonthlyExpense, Payment, Plan, PlanStep, Service, Settings } from '../calc/types';

/** Начальные данные для нового телефона: условия врача и услуги с его сайта, без пациентов. */
export function emptyData(): AppData {
  return {
    settings: { rentMonthly: 90000, rentShifts: 12, assistantPerShift: 6000, otherMonthly: [] },
    services: defaultServices(),
    appointments: [],
    shifts: [],
    plans: [],
  };
}

export class DataError extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const STATUSES: readonly AppointmentStatus[] = ['wait', 'ok', 'done', 'no'];

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

function fail(where: string): never {
  throw new DataError('Файл повреждён или это не копия «Чистыми за день» (' + where + ').');
}

function num(o: Obj, k: string, where: string, min = 0): number {
  const v = o[k];
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min) fail(where + ': ' + k);
  return v;
}

function str(o: Obj, k: string, where: string, re?: RegExp): string {
  const v = o[k];
  if (typeof v !== 'string' || (re && !re.test(v))) fail(where + ': ' + k);
  return v;
}

function optStr(o: Obj, k: string, where: string): string | undefined {
  const v = o[k];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') fail(where + ': ' + k);
  return v;
}

function arr(o: Obj, k: string, where: string): unknown[] {
  const v = o[k];
  if (!Array.isArray(v)) fail(where + ': ' + k);
  return v;
}

function settings(x: unknown): Settings {
  if (!isObj(x)) fail('настройки');
  const w = 'настройки';
  return {
    rentMonthly: num(x, 'rentMonthly', w),
    rentShifts: num(x, 'rentShifts', w, 1),
    assistantPerShift: num(x, 'assistantPerShift', w),
    otherMonthly: arr(x, 'otherMonthly', w).map((e): MonthlyExpense => {
      if (!isObj(e)) fail('расход');
      return { id: str(e, 'id', 'расход'), name: str(e, 'name', 'расход'), amount: num(e, 'amount', 'расход') };
    }),
  };
}

function service(x: unknown): Service {
  if (!isObj(x)) fail('услуга');
  const w = 'услуга';
  return {
    id: str(x, 'id', w),
    name: str(x, 'name', w),
    price: num(x, 'price', w),
    cost: num(x, 'cost', w),
    minutes: num(x, 'minutes', w),
  };
}

function payment(x: unknown): Payment {
  if (!isObj(x)) fail('оплата');
  return { date: str(x, 'date', 'оплата', DATE), amount: num(x, 'amount', 'оплата') };
}

function appointment(x: unknown): Appointment {
  if (!isObj(x)) fail('запись');
  const w = 'запись';
  const status = x.status;
  if (typeof status !== 'string' || !STATUSES.includes(status as AppointmentStatus)) fail(w + ': status');
  const a: Appointment = {
    id: str(x, 'id', w),
    date: str(x, 'date', w, DATE),
    time: str(x, 'time', w, TIME),
    minutes: num(x, 'minutes', w),
    patient: str(x, 'patient', w),
    serviceId: str(x, 'serviceId', w),
    price: num(x, 'price', w),
    cost: num(x, 'cost', w),
    status: status as AppointmentStatus,
    payments: arr(x, 'payments', w).map(payment),
  };
  const phone = optStr(x, 'phone', w);
  const comment = optStr(x, 'comment', w);
  const planStepId = optStr(x, 'planStepId', w);
  if (phone !== undefined) a.phone = phone;
  if (comment !== undefined) a.comment = comment;
  if (planStepId !== undefined) a.planStepId = planStepId;
  return a;
}

function planStep(x: unknown): PlanStep {
  if (!isObj(x)) fail('этап плана');
  const w = 'этап плана';
  const teeth = str(x, 'teeth', w);
  if (!teeth.trim()) fail(w + ': teeth');
  return { id: str(x, 'id', w), serviceId: str(x, 'serviceId', w), teeth, price: num(x, 'price', w) };
}

function plan(x: unknown): Plan {
  if (!isObj(x)) fail('план');
  const w = 'план';
  const p: Plan = {
    id: str(x, 'id', w),
    patient: str(x, 'patient', w),
    created: str(x, 'created', w, DATE),
    steps: arr(x, 'steps', w).map(planStep),
  };
  const phone = optStr(x, 'phone', w);
  if (phone !== undefined) p.phone = phone;
  return p;
}

/** Проверяет и возвращает чистую копию данных. Лишние поля отбрасываются. */
export function validateData(x: unknown): AppData {
  if (!isObj(x)) fail('данные');
  const shifts = arr(x, 'shifts', 'смены').map((d) => {
    if (typeof d !== 'string' || !DATE.test(d)) fail('смена');
    return d;
  });
  return {
    settings: settings(x.settings),
    services: arr(x, 'services', 'услуги').map(service),
    appointments: arr(x, 'appointments', 'записи').map(appointment),
    shifts: [...new Set(shifts)].sort(),
    // Планов нет в данных первой версии — тогда пусто.
    plans: x.plans === undefined ? [] : arr(x, 'plans', 'планы').map(plan),
  };
}
