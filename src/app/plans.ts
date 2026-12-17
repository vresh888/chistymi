// Планы лечения: этапы (один этап = один визит), в этапе — услуги на зубах с ценой и количеством.
// Сделан этап или записан — не хранится отдельно, а видно по записи в календаре (planStepId),
// поэтому перенос, отмена и «Принял» на экране «День» сразу видны в плане.

import { paid } from '../calc/calc';
import type { AppData, Appointment, IsoDate, Plan, PlanItem, PlanSection, PlanStep } from '../calc/types';
import { addAppointment, newId } from './actions';
import { sortTeeth, teethNumbers } from './teeth';

// ---------- Зубы ----------

export const JAWS = ['весь рот', 'верхняя челюсть', 'нижняя челюсть'] as const;

/** Постоянные 11–48, молочные 51–85. */
export const isToothNumber = (n: string) => /^[1-4][1-8]$/.test(n) || /^[5-8][1-5]$/.test(n);

export type TeethCheck = { ok: true; value: string } | { ok: false; error: string };

/** Проверить и привести к виду '26' или '31, 32, 41'. Пусто — ошибка: зуб обязателен. */
export function parseTeeth(input: string): TeethCheck {
  const t = input.trim().toLowerCase();
  if (!t) return { ok: false, error: 'Укажите зуб' };
  const jaw = JAWS.find((j) => j === t);
  if (jaw) return { ok: true, value: jaw };
  const parts = t.split(/[\s,;.]+/).filter(Boolean);
  const bad = parts.find((p) => !isToothNumber(p));
  if (bad) return { ok: false, error: '«' + bad + '» не похоже на номер зуба: 11–48, молочные 51–85' };
  return { ok: true, value: sortTeeth(parts.map(Number)).join(', ') };
}

export const isJaw = (teeth: string) => (JAWS as readonly string[]).includes(teeth);
export const teethLabel = (teeth: string) => (isJaw(teeth) ? teeth : (teethNumbers(teeth).length > 1 ? 'зубы ' : 'зуб ') + teeth);
/** Количество по умолчанию: число зубов, для челюсти — 1. */
export const teethCount = (teeth: string) => (isJaw(teeth) ? 1 : Math.max(1, teethNumbers(teeth).length));

// ---------- Пациент ----------

export interface PatientInput {
  lastName: string;
  firstName: string;
  middleName?: string;
  phone?: string;
}

/** «Орлова М.» — так пациент виден в календаре. */
export function shortName(lastName: string, firstName: string): string {
  const l = lastName.trim();
  const f = firstName.trim();
  if (!l) return f || 'Без имени';
  return f ? l + ' ' + f[0]!.toUpperCase() + '.' : l;
}

export const fullName = (p: Plan) => [p.lastName, p.firstName, p.middleName].filter((x) => x && x.trim()).join(' ');

// ---------- Деньги этапа ----------

export const itemTotal = (i: PlanItem) => i.price * i.qty;
export const stepTotal = (s: PlanStep) => s.items.reduce((sum, i) => sum + itemTotal(i), 0);
const realSteps = (p: Plan) => p.steps.filter((s) => s.items.length > 0);

/** Что делаем в этапе, одной строкой: для комментария в записи календаря. */
export function stepDescription(data: AppData, step: PlanStep): string {
  return step.items
    .map((i) => {
      const name = data.services.find((s) => s.id === i.serviceId)?.name ?? 'услуга';
      return name + (i.qty > 1 ? ' × ' + i.qty : '') + ' (' + i.teeth + ')';
    })
    .join('; ');
}

// ---------- Что с этапом ----------

export type StepState =
  | { kind: 'done'; a: Appointment }
  | { kind: 'booked'; a: Appointment }
  | { kind: 'none' };

export function stepState(data: AppData, stepId: string): StepState {
  const linked = data.appointments.filter((a) => a.planStepId === stepId);
  const done = linked.filter((a) => a.status === 'done').sort((x, y) => y.date.localeCompare(x.date))[0];
  if (done) return { kind: 'done', a: done };
  const booked = linked
    .filter((a) => a.status === 'wait' || a.status === 'ok')
    .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time))[0];
  if (booked) return { kind: 'booked', a: booked };
  return { kind: 'none' };
}

export interface PlanSummary {
  total: number;
  paid: number;
  /** Всего − оплачено (сюда входят и долги по сделанным этапам). */
  remaining: number;
  done: number;
  /** Этапы, в которых есть услуги. */
  steps: number;
  /** Ближайший записанный визит. */
  next?: Appointment;
  /** Есть несделанные этапы, но ни один не записан. */
  needsBooking: boolean;
  complete: boolean;
}

export function planSummary(data: AppData, plan: Plan): PlanSummary {
  let total = 0;
  let got = 0;
  let done = 0;
  let next: Appointment | undefined;
  let undone = 0;
  const steps = realSteps(plan);
  for (const s of steps) {
    total += stepTotal(s);
    const st = stepState(data, s.id);
    if (st.kind === 'done') done++;
    else undone++;
    if (st.kind === 'booked' && (!next || st.a.date + st.a.time < next.date + next.time)) next = st.a;
  }
  for (const s of plan.steps) for (const a of data.appointments) if (a.planStepId === s.id) got += paid(a);
  const r: PlanSummary = {
    total,
    paid: got,
    remaining: Math.max(0, total - got),
    done,
    steps: steps.length,
    needsBooking: undone > 0 && !next,
    complete: steps.length > 0 && undone === 0,
  };
  if (next) r.next = next;
  return r;
}

/** Порядок в списке: сначала ждут записи, потом по ближайшему визиту, завершённые в конце. */
export function sortedPlans(data: AppData): { plan: Plan; sum: PlanSummary }[] {
  const rank = (s: PlanSummary) => (s.complete ? 3 : s.needsBooking ? 0 : s.next ? 1 : 2);
  return data.plans
    .map((plan) => ({ plan, sum: planSummary(data, plan) }))
    .sort(
      (x, y) =>
        rank(x.sum) - rank(y.sum) ||
        (x.sum.next && y.sum.next ? (x.sum.next.date + x.sum.next.time).localeCompare(y.sum.next.date + y.sum.next.time) : 0) ||
        x.plan.patient.localeCompare(y.plan.patient, 'ru'),
    );
}

/** Где в планах эта запись: для пометки «План: этап 2 из 3» на экране «День». */
export function planOfAppointment(data: AppData, a: Appointment): { plan: Plan; step: PlanStep; index: number } | undefined {
  if (!a.planStepId) return undefined;
  for (const plan of data.plans) {
    const index = plan.steps.findIndex((s) => s.id === a.planStepId);
    if (index >= 0) return { plan, step: plan.steps[index]!, index };
  }
  return undefined;
}

export interface PlansForecast {
  /** Несделанные этапы, уже записанные на даты. */
  booked: number;
  /** Несделанные этапы без записи. */
  unbooked: number;
  /** Пациенты, у которых ни один следующий этап не записан. */
  waiting: number;
}

export function plansForecast(data: AppData): PlansForecast {
  const f: PlansForecast = { booked: 0, unbooked: 0, waiting: 0 };
  for (const plan of data.plans) {
    for (const s of realSteps(plan)) {
      const st = stepState(data, s.id);
      if (st.kind === 'booked') f.booked += stepTotal(s);
      else if (st.kind === 'none') f.unbooked += stepTotal(s);
    }
    if (planSummary(data, plan).needsBooking) f.waiting++;
  }
  return f;
}

// ---------- Действия ----------

const clone = (d: AppData): AppData => structuredClone(d);

function findPlan(d: AppData, id: string): Plan {
  const p = d.plans.find((x) => x.id === id);
  if (!p) throw new Error('План не найден');
  return p;
}

function findStep(p: Plan, id: string): PlanStep {
  const s = p.steps.find((x) => x.id === id);
  if (!s) throw new Error('Этап не найден');
  return s;
}

function applyPatient(p: Plan, input: PatientInput) {
  p.lastName = input.lastName.trim();
  p.firstName = input.firstName.trim();
  const middle = input.middleName?.trim();
  if (middle) p.middleName = middle;
  else delete p.middleName;
  const phone = input.phone?.trim();
  if (phone) p.phone = phone;
  else delete p.phone;
  p.patient = shortName(p.lastName, p.firstName);
}

/** Новый план сразу с пустым первым этапом в выбранном разделе. */
export function addPlan(data: AppData, input: PatientInput, today: IsoDate, section: PlanSection = 'ther'): { data: AppData; id: string; stepId: string } {
  const d = clone(data);
  const stepId = newId();
  const first: PlanStep = section === 'ther' ? { id: stepId, items: [] } : { id: stepId, items: [], section };
  const p: Plan = { id: newId(), patient: '', lastName: '', firstName: '', created: today, steps: [first] };
  applyPatient(p, input);
  d.plans.push(p);
  return { data: d, id: p.id, stepId };
}

/** ФИО и телефон. Меняются и в ещё не состоявшихся записях по этому плану. */
export function editPlan(data: AppData, id: string, input: PatientInput): AppData {
  const d = clone(data);
  const p = findPlan(d, id);
  applyPatient(p, input);
  const ids = new Set(p.steps.map((s) => s.id));
  for (const a of d.appointments) {
    if (!a.planStepId || !ids.has(a.planStepId) || (a.status !== 'wait' && a.status !== 'ok')) continue;
    a.patient = p.patient;
    if (p.phone) a.phone = p.phone;
    else delete a.phone;
  }
  return d;
}

/** План удаляется, записи в календаре остаются (уже без пометки плана). */
export function deletePlan(data: AppData, id: string): AppData {
  const d = clone(data);
  const p = findPlan(d, id);
  const ids = new Set(p.steps.map((s) => s.id));
  for (const a of d.appointments) if (a.planStepId && ids.has(a.planStepId)) delete a.planStepId;
  d.plans = d.plans.filter((x) => x.id !== id);
  return d;
}

// ---------- Разделы плана ----------

export const SECTIONS: { id: PlanSection; label: string; to: string; hint: string; color: string }[] = [
  { id: 'ther', label: 'Терапия', to: 'в терапию', hint: 'пломбы, каналы', color: '#20a35a' },
  { id: 'surg', label: 'Хирургия', to: 'в хирургию', hint: 'удаление', color: '#e0262b' },
  { id: 'orth', label: 'Ортопедия', to: 'в ортопедию', hint: 'коронки, виниры', color: '#e0a100' },
];

export const sectionOf = (s: PlanStep): PlanSection => s.section ?? 'ther';
const sectionRank = (s: PlanStep) => SECTIONS.findIndex((x) => x.id === sectionOf(s));

/** Этапы идут по разделам: терапия, хирургия, ортопедия; внутри раздела порядок сохраняется. Номера этапов сквозные. */
function sortBySection(p: Plan) {
  p.steps = p.steps.map((s, i) => [s, i] as const).sort((a, b) => sectionRank(a[0]) - sectionRank(b[0]) || a[1] - b[1]).map(([s]) => s);
}

/** Суммы по разделам (только разделы, где есть этапы). */
export function sectionTotals(plan: Plan): { id: PlanSection; label: string; color: string; steps: number; total: number }[] {
  return SECTIONS.map((x) => {
    const steps = plan.steps.filter((s) => sectionOf(s) === x.id);
    return { id: x.id, label: x.label, color: x.color, steps: steps.length, total: steps.reduce((t, s) => t + stepTotal(s), 0) };
  }).filter((x) => x.steps > 0);
}

export function addStep(data: AppData, planId: string, section: PlanSection = 'ther'): { data: AppData; id: string } {
  const d = clone(data);
  const id = newId();
  const p = findPlan(d, planId);
  p.steps.push(section === 'ther' ? { id, items: [] } : { id, items: [], section });
  sortBySection(p);
  return { data: d, id };
}

/** Перенести этап в другой раздел: встаёт последним в новом разделе. */
export function setStepSection(data: AppData, planId: string, stepId: string, section: PlanSection): AppData {
  const d = clone(data);
  const p = findPlan(d, planId);
  const i = p.steps.findIndex((s) => s.id === stepId);
  if (i < 0) return d;
  const [s] = p.steps.splice(i, 1);
  if (section === 'ther') delete s!.section;
  else s!.section = section;
  p.steps.push(s!);
  sortBySection(p);
  return d;
}

/** Этап удаляется, запись в календаре остаётся. */
export function deleteStep(data: AppData, planId: string, stepId: string): AppData {
  const d = clone(data);
  const p = findPlan(d, planId);
  p.steps = p.steps.filter((s) => s.id !== stepId);
  for (const a of d.appointments) if (a.planStepId === stepId) delete a.planStepId;
  return d;
}

export function moveStep(data: AppData, planId: string, stepId: string, dir: -1 | 1): AppData {
  const d = clone(data);
  const p = findPlan(d, planId);
  const i = p.steps.findIndex((s) => s.id === stepId);
  const j = i + dir;
  // Двигается только внутри своего раздела.
  if (i < 0 || j < 0 || j >= p.steps.length || sectionOf(p.steps[i]!) !== sectionOf(p.steps[j]!)) return d;
  [p.steps[i], p.steps[j]] = [p.steps[j]!, p.steps[i]!];
  return d;
}

export interface ItemInput {
  serviceId: string;
  teeth: string;
  price: number;
  qty: number;
}

function cleanItem(input: ItemInput): Omit<PlanItem, 'id'> {
  const t = parseTeeth(input.teeth);
  if (!t.ok) throw new Error(t.error);
  return {
    serviceId: input.serviceId,
    teeth: t.value,
    price: Math.max(0, input.price),
    qty: Math.max(1, Math.round(input.qty) || 1),
  };
}

export function addItem(data: AppData, planId: string, stepId: string, input: ItemInput): { data: AppData; id: string } {
  const d = clone(data);
  const id = newId();
  findStep(findPlan(d, planId), stepId).items.push({ id, ...cleanItem(input) });
  return { data: d, id };
}

export function editItem(data: AppData, planId: string, stepId: string, itemId: string, input: ItemInput): AppData {
  const d = clone(data);
  const it = findStep(findPlan(d, planId), stepId).items.find((i) => i.id === itemId);
  if (!it) throw new Error('Услуга не найдена в этапе');
  Object.assign(it, cleanItem(input));
  return d;
}

export function deleteItem(data: AppData, planId: string, stepId: string, itemId: string): AppData {
  const d = clone(data);
  const s = findStep(findPlan(d, planId), stepId);
  s.items = s.items.filter((i) => i.id !== itemId);
  return d;
}

/** Можно ли записать этап: в нём есть услуги и первая из них не удалена. */
export function canBook(data: AppData, step: PlanStep): boolean {
  const first = step.items[0];
  return !!first && data.services.some((s) => s.id === first.serviceId);
}

/**
 * Записать этап в календарь: одна обычная запись на весь этап.
 * Цена — сумма этапа, материалы — сумма материалов услуг, время — сумма времени услуг.
 */
export function bookStep(data: AppData, planId: string, stepId: string, date: IsoDate, time: string): { data: AppData; id: string } {
  const p = findPlan(data, planId);
  const s = findStep(p, stepId);
  if (!canBook(data, s)) throw new Error('В этапе нет услуг');
  const svc = (id: string) => data.services.find((x) => x.id === id);
  const minutes = s.items.reduce((m, i) => m + (svc(i.serviceId)?.minutes ?? 0), 0) || 60;
  const cost = s.items.reduce((c, i) => c + (svc(i.serviceId)?.cost ?? 0) * i.qty, 0);
  const r = addAppointment(data, {
    patient: p.patient,
    ...(p.phone ? { phone: p.phone } : {}),
    serviceId: s.items[0]!.serviceId,
    date,
    time,
    price: stepTotal(s),
    minutes,
    comment: stepDescription(data, s),
  });
  const a = r.data.appointments.find((x) => x.id === r.id)!;
  a.planStepId = s.id;
  a.cost = cost;
  return r;
}
