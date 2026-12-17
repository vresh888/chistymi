// Проверка данных: при загрузке из памяти телефона и при восстановлении из файла.
// Цель — не пустить в приложение битые данные, которые сломают расчёты.

import { defaultServices } from '../app/priceList';
import { costsFromItems } from '../calc/costs';
import type { AppData, Appointment, AppointmentStatus, CostItem, MonthCosts, MonthlyExpense, PatientInfo, PastTreatment, Xray, Payment, Plan, PlanItem, PlanStep, Service, Settings } from '../calc/types';

/** Налог в месяц — прочий расход врача (решил владелец 16.12.2026). */
export const TAX_EXPENSE: MonthlyExpense = { id: 'tax', name: 'Налог', amount: 13000 };

/** Добавить налог, если его ещё нет в прочих расходах (ни с этим id, ни со словом «налог»). */
export function withTax(d: AppData): AppData {
  if (d.settings.otherMonthly.some((e) => e.id === TAX_EXPENSE.id || /налог/i.test(e.name))) return d;
  const next = structuredClone(d);
  next.settings.otherMonthly.push({ ...TAX_EXPENSE });
  return next;
}

/** Начальные данные для нового телефона: условия врача и услуги с его сайта, без пациентов. */
export function emptyData(): AppData {
  return {
    settings: { rentMonthly: 90000, rentShifts: 12, assistantPerShift: 6000, otherMonthly: [{ ...TAX_EXPENSE }] },
    services: defaultServices(),
    appointments: [],
    shifts: [],
    plans: [],
    patientInfo: {},
    monthMaterials: {},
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
  const s: Settings = {
    rentMonthly: num(x, 'rentMonthly', w),
    rentShifts: num(x, 'rentShifts', w, 1),
    assistantPerShift: num(x, 'assistantPerShift', w),
    otherMonthly: arr(x, 'otherMonthly', w).map((e): MonthlyExpense => {
      if (!isObj(e)) fail('расход');
      return { id: str(e, 'id', 'расход'), name: str(e, 'name', 'расход'), amount: num(e, 'amount', 'расход') };
    }),
  };
  const consent = optStr(x, 'planConsent', w);
  if (consent !== undefined) s.planConsent = consent;
  return s;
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

function planItem(x: unknown, id?: string): PlanItem {
  if (!isObj(x)) fail('услуга в плане');
  const w = 'услуга в плане';
  const teeth = str(x, 'teeth', w);
  if (!teeth.trim()) fail(w + ': teeth');
  return {
    id: id ?? str(x, 'id', w),
    serviceId: str(x, 'serviceId', w),
    teeth,
    price: num(x, 'price', w),
    qty: x.qty === undefined ? 1 : num(x, 'qty', w, 1),
  };
}

function planStep(x: unknown): PlanStep {
  if (!isObj(x)) fail('этап плана');
  const w = 'этап плана';
  const id = str(x, 'id', w);
  // Прежний формат: этап = одна услуга. Переносим в этап с одной строкой, id этапа сохраняется (связь с календарём).
  if (x.items === undefined && x.serviceId !== undefined) return { id, items: [planItem(x, id + '-1')] };
  const step: PlanStep = { id, items: arr(x, 'items', w).map((i) => planItem(i)) };
  if (x.section === 'surg' || x.section === 'orth') step.section = x.section;
  return step;
}

function plan(x: unknown): Plan {
  if (!isObj(x)) fail('план');
  const w = 'план';
  const patient = str(x, 'patient', w);
  const p: Plan = {
    id: str(x, 'id', w),
    patient,
    // В прежнем формате было только одно поле имени.
    lastName: x.lastName === undefined ? patient : str(x, 'lastName', w),
    firstName: x.firstName === undefined ? '' : str(x, 'firstName', w),
    created: str(x, 'created', w, DATE),
    steps: arr(x, 'steps', w).map(planStep),
  };
  const middleName = optStr(x, 'middleName', w);
  const phone = optStr(x, 'phone', w);
  if (middleName !== undefined) p.middleName = middleName;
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
    // Карточек нет в данных старых версий — тогда пусто.
    patientInfo: x.patientInfo === undefined ? {} : patientInfoMap(x.patientInfo),
    // Материалов за месяц нет в данных старых версий — тогда пусто.
    monthMaterials: x.monthMaterials === undefined ? {} : monthMap(x.monthMaterials),
  };
}

function monthMap(x: unknown): Record<string, MonthCosts> {
  const w = 'материалы за месяц';
  if (!isObj(x)) fail(w);
  const out: Record<string, MonthCosts> = {};
  for (const [k, v] of Object.entries(x)) {
    if (!/^\d{4}-\d{2}$/.test(k)) fail(w);
    // Первая версия хранила одно число — это материалы, лаборатория 0.
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = { materials: v, lab: 0 };
    else if (isObj(v) && v.items !== undefined) {
      // Список покупок (решено 17.12.2026): суммы пересчитываются по нему.
      if (!Array.isArray(v.items)) fail(w);
      const items: CostItem[] = v.items.map((i: unknown) => {
        if (!isObj(i)) fail(w);
        const kind = i.kind === 'lab' ? 'lab' : i.kind === 'materials' ? 'materials' : fail(w);
        const note = optStr(i, 'note', w);
        return { id: str(i, 'id', w), date: str(i, 'date', w, /^(\d{4}-\d{2}-\d{2})?$/), kind, amount: num(i, 'amount', w), ...(note ? { note } : {}) };
      });
      out[k] = costsFromItems(items);
    } else if (isObj(v)) out[k] = { materials: num(v, 'materials', w), lab: num(v, 'lab', w) };
    else fail(w);
  }
  return out;
}

function patientInfoMap(x: unknown): Record<string, PatientInfo> {
  const w = 'карточки пациентов';
  if (!isObj(x)) fail(w);
  const out: Record<string, PatientInfo> = {};
  for (const [k, v] of Object.entries(x)) {
    if (!isObj(v)) fail(w);
    const info: PatientInfo = {};
    if (v.allergy !== undefined) {
      if (typeof v.allergy !== 'boolean') fail(w + ': allergy');
      info.allergy = v.allergy;
    }
    const allergyNote = optStr(v, 'allergyNote', w);
    const note = optStr(v, 'note', w);
    if (allergyNote) info.allergyNote = allergyNote;
    if (note) info.note = note;
    if (v.xrays !== undefined) {
      if (!Array.isArray(v.xrays)) fail(w + ': снимки');
      info.xrays = v.xrays.map((x: unknown) => {
        if (!isObj(x)) fail(w + ': снимки');
        const r: Xray = { id: str(x, 'id', w), date: str(x, 'date', w, /^\d{4}-\d{2}-\d{2}$/) };
        const caption = optStr(x, 'caption', w);
        if (caption) r.caption = caption;
        return r;
      });
    }
    const name = optStr(v, 'name', w);
    const phone = optStr(v, 'phone', w);
    if (name) info.name = name;
    if (phone) info.phone = phone;
    if (v.past !== undefined) {
      if (!Array.isArray(v.past)) fail(w + ': прошлое лечение');
      info.past = v.past.map((x: unknown) => {
        if (!isObj(x)) fail(w + ': прошлое лечение');
        const r: PastTreatment = { id: str(x, 'id', w), date: str(x, 'date', w, /^\d{4}-\d{2}-\d{2}$/), name: str(x, 'name', w) };
        const serviceId = optStr(x, 'serviceId', w);
        const teeth = optStr(x, 'teeth', w);
        const comment = optStr(x, 'comment', w);
        if (serviceId) r.serviceId = serviceId;
        if (teeth) r.teeth = teeth;
        if (comment) r.comment = comment;
        if (x.price !== undefined) r.price = num(x, 'price', w);
        return r;
      });
    }
    out[k] = info;
  }
  return out;
}
