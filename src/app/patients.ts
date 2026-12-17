// Карточки пациентов. Отдельно не хранятся — собираются из записей и планов,
// поэтому появляются сами при первой записи и всегда совпадают с календарём и планом.
//
// Один человек — это записи с одним телефоном. Записи без телефона и планы
// присоединяются по имени: «Орлова М.» = «Орлова Марина» = план «Орлова Марина Ивановна».

import { debt, paid } from '../calc/calc';
import type { AppData, Appointment, IsoDate, PastTreatment, PatientInfo, Plan, Xray } from '../calc/types';
import { fullName } from './plans';

export interface Patient {
  /** Постоянный адрес карточки: 'p:9001234567' (телефон) или 'n:марина орлова' (имя). */
  key: string;
  /** Аллергия и примечание. */
  info: PatientInfo;
  name: string;
  phone?: string;
  /** Все записи, новые сверху. */
  visits: Appointment[];
  plans: Plan[];
  /** Состоявшихся визитов. */
  done: number;
  paid: number;
  debt: number;
  last?: Appointment;
  next?: Appointment;
  since?: IsoDate;
  /** Лечение до приложения, новые сверху. */
  past: PastTreatment[];
}

/** Только цифры, российский номер без 8/7 в начале. Слишком короткий — нет телефона. */
export function normPhone(phone: string | undefined): string {
  let d = (phone ?? '').replace(/\D/g, '');
  if (d.length === 11 && (d[0] === '8' || d[0] === '7')) d = d.slice(1);
  return d.length >= 5 ? d : '';
}

const tokens = (name: string) =>
  name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[.,]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Имя без учёта порядка слов, регистра, точек и «ё». */
export const nameKey = (name: string) => tokens(name).sort().join(' ');

/** Подходит ли имя из записи к человеку: та же фамилия (или имя) и совпадает первая буква второго слова. */
function sameName(a: string, b: string): boolean {
  if (nameKey(a) === nameKey(b)) return true;
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length < 2 || tb.length < 2) return false;
  // Одно слово совпадает целиком, а второе — хотя бы первой буквой («Орлова М.» и «Орлова Марина»).
  for (const x of ta)
    for (const y of tb) {
      if (x !== y || x.length < 2) continue;
      const restA = ta.filter((t) => t !== x);
      const restB = tb.filter((t) => t !== y);
      if (restA.some((ra) => restB.some((rb) => ra[0] === rb[0]))) return true;
    }
  return false;
}

interface Group {
  key: string;
  phone: string;
  visits: Appointment[];
  plans: Plan[];
  /** Адреса карточек, заведённых вручную и присоединённых к этому человеку. */
  manual?: string[];
}

const planName = (p: Plan) => fullName(p) || p.patient;

function groups(data: AppData): Group[] {
  const list: Group[] = [];
  const byPhone = new Map<string, Group>();
  const sorted = [...data.appointments].sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));

  // 1. Записи с телефоном.
  for (const a of sorted) {
    const ph = normPhone(a.phone);
    if (!ph) continue;
    let g = byPhone.get(ph);
    if (!g) {
      g = { key: 'p:' + ph, phone: ph, visits: [], plans: [] };
      byPhone.set(ph, g);
      list.push(g);
    }
    g.visits.push(a);
  }
  // 2. Записи без телефона: к человеку с таким же именем, иначе отдельная карточка по имени.
  for (const a of sorted) {
    if (normPhone(a.phone)) continue;
    let g = list.find((x) => x.visits.some((v) => nameKey(v.patient) === nameKey(a.patient)));
    if (!g) {
      g = { key: 'n:' + nameKey(a.patient), phone: '', visits: [], plans: [] };
      list.push(g);
    }
    g.visits.push(a);
  }
  // 3. Планы: по телефону, по записям этого плана, по имени; иначе своя карточка.
  for (const p of data.plans) {
    const stepIds = new Set(p.steps.map((s) => s.id));
    const ph = normPhone(p.phone);
    const g =
      (ph ? byPhone.get(ph) : undefined) ??
      list.find((x) => x.visits.some((v) => v.planStepId && stepIds.has(v.planStepId))) ??
      list.find((x) => x.visits.some((v) => sameName(v.patient, planName(p)) || sameName(v.patient, p.patient))) ??
      list.find((x) => x.plans.some((q) => nameKey(planName(q)) === nameKey(planName(p))));
    if (g) g.plans.push(p);
    else {
      const ng: Group = { key: ph ? 'p:' + ph : 'n:' + nameKey(planName(p)), phone: ph, visits: [], plans: [p] };
      if (ph) byPhone.set(ph, ng);
      list.push(ng);
    }
  }
  // 4. Карточки, заведённые вручную: к человеку с тем же телефоном или адресом, иначе своя карточка.
  for (const [k, info] of Object.entries(data.patientInfo ?? {})) {
    if (!info.name) continue;
    const ph = normPhone(info.phone);
    const g = (ph ? byPhone.get(ph) : undefined) ?? list.find((x) => aliases(x).includes(k));
    if (g) (g.manual ??= []).push(k);
    else {
      const ng: Group = { key: k, phone: ph, visits: [], plans: [], manual: [k] };
      if (ph) byPhone.set(ph, ng);
      list.push(ng);
    }
  }
  return list;
}

/** Адрес новой карточки: по телефону, без телефона — по имени. */
export const manualKey = (name: string, phone: string) => (normPhone(phone) ? 'p:' + normPhone(phone) : 'n:' + nameKey(name));

/**
 * Все адреса, под которыми могли сохранить сведения этого человека: адрес карточки меняется,
 * если, например, к записям без телефона добавили телефон.
 */
function aliases(g: Group): string[] {
  const keys = [g.key];
  if (g.phone) keys.push('p:' + g.phone);
  // По имени — только записи и планы без телефона: у тёзок с разными телефонами имена совпадают.
  for (const v of g.visits) {
    const ph = normPhone(v.phone);
    keys.push(ph ? 'p:' + ph : 'n:' + nameKey(v.patient));
  }
  for (const p of g.plans) {
    const ph = normPhone(p.phone);
    keys.push(ph ? 'p:' + ph : 'n:' + nameKey(planName(p)));
  }
  keys.push(...(g.manual ?? []));
  return [...new Set(keys)];
}

function infoOf(data: AppData, g: Group): PatientInfo {
  const all = data.patientInfo ?? {};
  const found = aliases(g).filter((k) => all[k]).map((k) => all[k]!);
  if (found.length <= 1) return found[0] ?? {};
  // Карточку завели вручную, а потом пациента записали под другим адресом: сведения соединяются.
  const r: PatientInfo = { ...found[found.length - 1], ...found[0] };
  const join = <T extends { id: string }>(f: (i: PatientInfo) => T[] | undefined) => {
    const out: T[] = [];
    for (const i of found) for (const x of f(i) ?? []) if (!out.some((y) => y.id === x.id)) out.push(x);
    return out;
  };
  const xr = join((i) => i.xrays);
  const past = join((i) => i.past);
  if (xr.length) r.xrays = xr;
  if (past.length) r.past = past;
  if (found.some((i) => i.allergy === true)) r.allergy = true;
  const notes = [...new Set(found.map((i) => i.note).filter(Boolean))];
  if (notes.length) r.note = notes.join('\n');
  return r;
}

function toPatient(g: Group, today: IsoDate, data: AppData): Patient {
  const visits = [...g.visits].sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time));
  const done = visits.filter((a) => a.status === 'done');
  const next = visits
    .filter((a) => (a.status === 'wait' || a.status === 'ok') && a.date >= today)
    .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time))[0];
  const plan = g.plans.find((p) => p.firstName.trim()) ?? g.plans[0];
  const latest = visits[0];
  const info = infoOf(data, g);
  const past = [...(info.past ?? [])].sort((x, y) => y.date.localeCompare(x.date));
  const p: Patient = {
    key: g.key,
    info,
    past,
    // Полное ФИО из плана, если есть; иначе имя из последней записи.
    name: plan && plan.firstName.trim() ? fullName(plan) : latest?.patient ?? plan?.patient ?? info.name ?? 'Без имени',
    visits,
    plans: g.plans,
    done: done.length,
    paid: visits.reduce((s, a) => s + paid(a), 0),
    debt: visits.reduce((s, a) => s + debt(a), 0),
  };
  const phone = visits.find((a) => a.phone?.trim())?.phone ?? g.plans.find((x) => x.phone)?.phone ?? (info.phone || undefined);
  if (phone) p.phone = phone;
  if (done[0]) p.last = done[0];
  if (next) p.next = next;
  const firstDates = [...visits.map((a) => a.date), ...g.plans.map((x) => x.created), ...past.map((x) => x.date)].sort();
  if (firstDates[0]) p.since = firstDates[0];
  return p;
}

/** Все пациенты: сначала с ближайшим визитом, потом с долгом, потом по последнему визиту. */
export function patients(data: AppData, today: IsoDate): Patient[] {
  return groups(data)
    .map((g) => toPatient(g, today, data))
    .sort(
      (x, y) =>
        (x.next ? 0 : 1) - (y.next ? 0 : 1) ||
        (x.next && y.next ? (x.next.date + x.next.time).localeCompare(y.next.date + y.next.time) : 0) ||
        (y.debt > 0 ? 1 : 0) - (x.debt > 0 ? 1 : 0) ||
        (y.visits[0]?.date ?? y.since ?? '').localeCompare(x.visits[0]?.date ?? x.since ?? '') ||
        x.name.localeCompare(y.name, 'ru'),
    );
}

export function findPatient(data: AppData, key: string, today: IsoDate): Patient | undefined {
  return patients(data, today).find((p) => p.key === key);
}

export function patientOfAppointment(data: AppData, a: Appointment, today: IsoDate): Patient | undefined {
  return patients(data, today).find((p) => p.visits.some((v) => v.id === a.id));
}

export function patientOfPlan(data: AppData, plan: Plan, today: IsoDate): Patient | undefined {
  return patients(data, today).find((p) => p.plans.some((x) => x.id === plan.id));
}

/** Поиск по имени (любые слова, в любом порядке) и по цифрам телефона. */
export function matchesQuery(p: Patient, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const digits = q.replace(/\D/g, '');
  if (digits.length >= 3) {
    const ph = normPhone(p.phone);
    // «8 900 123» и «+7 900 123» — с кодом страны в начале.
    if (ph && (ph.includes(digits) || (/^[78]/.test(digits) && ph.startsWith(digits.slice(1))))) return true;
  }
  const words = tokens(q);
  const hay = tokens(p.name + ' ' + p.visits.map((v) => v.patient).join(' '));
  return words.every((w) => hay.some((h) => h.startsWith(w)));
}

/**
 * Изменить имя и телефон пациента: во всех его записях и в телефоне его планов.
 * Так же можно соединить две карточки одного человека — дать им одинаковый телефон.
 */
export function editPatient(data: AppData, key: string, input: { name: string; phone: string }, today: IsoDate): { data: AppData; key: string } {
  const p = findPatient(data, key, today);
  if (!p) throw new Error('Пациент не найден');
  const d = structuredClone(data);
  const ids = new Set(p.visits.map((v) => v.id));
  const planIds = new Set(p.plans.map((x) => x.id));
  const name = input.name.trim() || p.name;
  const phone = input.phone.trim();
  for (const a of d.appointments) {
    if (!ids.has(a.id)) continue;
    a.patient = name;
    if (phone) a.phone = phone;
    else delete a.phone;
  }
  for (const pl of d.plans) {
    if (!planIds.has(pl.id)) continue;
    if (phone) pl.phone = phone;
    else delete pl.phone;
  }
  const ph = normPhone(phone);
  const manualOnly = ids.size === 0 && planIds.size === 0;
  const newKey = ph ? 'p:' + ph : ids.size || manualOnly ? 'n:' + nameKey(name) : key;
  const finalKey = manualOnly || findPatient(d, newKey, today) ? newKey : (findPatient(d, key, today)?.key ?? newKey);
  // Аллергия и примечание переходят вместе с человеком (при соединении двух карточек — объединяются).
  const g = groups(data).find((x) => x.key === key);
  const cleaned = structuredClone(d);
  cleaned.patientInfo = { ...(cleaned.patientInfo ?? {}) };
  if (g) for (const k of aliases(g)) delete cleaned.patientInfo[k];
  const other = findPatient(cleaned, finalKey, today)?.info ?? {};
  const merged: PatientInfo = { ...other, ...p.info };
  if (p.info.allergy === undefined && other.allergy !== undefined) merged.allergy = other.allergy;
  if (p.info.allergy !== true && other.allergy === true) Object.assign(merged, { allergy: true, ...(other.allergyNote ? { allergyNote: other.allergyNote } : {}) });
  if (other.note && p.info.note && other.note !== p.info.note) merged.note = p.info.note + '\n' + other.note;
  const pastAll = [...(p.info.past ?? []), ...(other.past ?? []).filter((x) => !p.info.past?.some((y) => y.id === x.id))];
  if (pastAll.length) merged.past = pastAll;
  // Карточка без записей держит имя и телефон у себя.
  if (p.info.name || other.name) {
    merged.name = name;
    if (phone) merged.phone = phone;
    else delete merged.phone;
  }
  const xr = [...(p.info.xrays ?? []), ...(other.xrays ?? []).filter((x) => !p.info.xrays?.some((y) => y.id === x.id))];
  if (xr.length) merged.xrays = xr;
  return { data: setPatientInfo(cleaned, finalKey, merged), key: finalKey };
}

const isEmptyInfo = (i: PatientInfo) => i.allergy === undefined && !i.note && !i.allergyNote && !i.xrays?.length && !i.past?.length && !i.name;

/** Записать аллергию и примечание в карточку. Старые копии под прежними адресами убираются. */
export function setPatientInfo(data: AppData, key: string, info: PatientInfo): AppData {
  const g = groups(data).find((x) => x.key === key);
  const d = structuredClone(data);
  d.patientInfo = { ...(d.patientInfo ?? {}) };
  for (const k of g ? aliases(g) : [key]) delete d.patientInfo[k];
  const clean: PatientInfo = {};
  if (info.allergy !== undefined) clean.allergy = info.allergy;
  if (info.allergy && info.allergyNote?.trim()) clean.allergyNote = info.allergyNote.trim();
  if (info.note?.trim()) clean.note = info.note.trim();
  if (info.xrays?.length) clean.xrays = [...info.xrays].sort((a, b) => b.date.localeCompare(a.date));
  if (info.past?.length) clean.past = [...info.past].sort((a, b) => b.date.localeCompare(a.date));
  if (info.name?.trim()) clean.name = info.name.trim();
  if (info.name?.trim() && info.phone?.trim()) clean.phone = info.phone.trim();
  if (!isEmptyInfo(clean)) d.patientInfo[key] = clean;
  return d;
}

/**
 * Удалить карточку: все записи пациента (с оплатами), его планы, аллергию, примечание и снимки.
 * Картинки снимков стираются при следующем запуске — до этого работает «Отменить».
 */
export function deletePatient(data: AppData, key: string, today: IsoDate): AppData {
  const p = findPatient(data, key, today);
  if (!p) throw new Error('Пациент не найден');
  const g = groups(data).find((x) => x.key === key);
  const ids = new Set(p.visits.map((v) => v.id));
  const planIds = new Set(p.plans.map((x) => x.id));
  const d = structuredClone(data);
  d.appointments = d.appointments.filter((a) => !ids.has(a.id));
  d.plans = d.plans.filter((x) => !planIds.has(x.id));
  d.patientInfo = { ...(d.patientInfo ?? {}) };
  for (const k of g ? aliases(g) : [key]) delete d.patientInfo[k];
  return d;
}

// ---------- Новая карточка и лечение до приложения ----------

/**
 * Завести карточку без записи (пациент лечился до приложения). Если человек с таким телефоном
 * или именем уже есть — возвращает его карточку, ничего не меняя.
 */
export function addPatient(data: AppData, input: { name: string; phone: string; allergy?: boolean; allergyNote?: string }, today: IsoDate): { data: AppData; key: string; existed: boolean } {
  const name = input.name.trim();
  if (!name) throw new Error('Нужно имя');
  const key = manualKey(name, input.phone);
  const ph = normPhone(input.phone);
  const same = patients(data, today).find((p) => (ph && normPhone(p.phone) === ph) || (!ph && !p.phone && nameKey(p.name) === nameKey(name)));
  if (same) return { data, key: same.key, existed: true };
  const info: PatientInfo = { name, ...(input.phone.trim() ? { phone: input.phone.trim() } : {}) };
  if (input.allergy !== undefined) info.allergy = input.allergy;
  if (input.allergyNote) info.allergyNote = input.allergyNote;
  const d = setPatientInfo(data, key, info);
  return { data: d, key: findPatient(d, key, today)?.key ?? key, existed: false };
}

export type PastInput = Omit<PastTreatment, 'id'>;

function cleanPast(id: string, x: PastInput): PastTreatment {
  const r: PastTreatment = { id, date: x.date, name: x.name.trim() || 'Лечение' };
  if (x.serviceId) r.serviceId = x.serviceId;
  if (x.teeth?.trim()) r.teeth = x.teeth.trim();
  if (x.comment?.trim()) r.comment = x.comment.trim();
  if (x.price && x.price > 0) r.price = Math.round(x.price);
  return r;
}

/** Добавить лечение, сделанное до приложения. */
export function addPast(data: AppData, key: string, x: PastInput, id: string, today: IsoDate): AppData {
  const info = findPatient(data, key, today)?.info ?? {};
  return setPatientInfo(data, key, { ...info, past: [...(info.past ?? []), cleanPast(id, x)] });
}

export function updatePast(data: AppData, key: string, id: string, x: PastInput, today: IsoDate): AppData {
  const info = findPatient(data, key, today)?.info ?? {};
  return setPatientInfo(data, key, { ...info, past: (info.past ?? []).map((y) => (y.id === id ? cleanPast(id, x) : y)) });
}

export function removePast(data: AppData, key: string, id: string, today: IsoDate): AppData {
  const info = findPatient(data, key, today)?.info ?? {};
  return setPatientInfo(data, key, { ...info, past: (info.past ?? []).filter((y) => y.id !== id) });
}

// ---------- Снимки ----------

/** Добавить снимки в карточку (картинки к этому моменту уже сохранены, см. src/storage/images.ts). */
export function addXrays(data: AppData, key: string, xrays: Xray[], today: IsoDate): AppData {
  const info = findPatient(data, key, today)?.info ?? {};
  return setPatientInfo(data, key, { ...info, xrays: [...(info.xrays ?? []), ...xrays] });
}

/** Поменять дату или подпись снимка. */
export function updateXray(data: AppData, key: string, id: string, patch: { date: IsoDate; caption: string }, today: IsoDate): AppData {
  const info = findPatient(data, key, today)?.info ?? {};
  const caption = patch.caption.trim();
  const xrays = (info.xrays ?? []).map((x) => (x.id === id ? { id, date: patch.date, ...(caption ? { caption } : {}) } : x));
  return setPatientInfo(data, key, { ...info, xrays });
}

/** Убрать снимок из карточки. Картинка стирается позже, при запуске, — чтобы работала «Отменить». */
export function removeXray(data: AppData, key: string, id: string, today: IsoDate): AppData {
  const info = findPatient(data, key, today)?.info ?? {};
  return setPatientInfo(data, key, { ...info, xrays: (info.xrays ?? []).filter((x) => x.id !== id) });
}

/** Номера всех снимков в данных — что хранить и что класть в резервную копию. */
export function allXrayIds(data: AppData): string[] {
  return Object.values(data.patientInfo ?? {}).flatMap((i) => (i.xrays ?? []).map((x) => x.id));
}

/** Разложить «Орлова Марина» на фамилию и имя для нового плана. «Игорь М.» — в фамилию целиком. */
export function splitName(name: string): { lastName: string; firstName: string; middleName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const full = parts.filter((x) => !x.endsWith('.') && x.length > 1);
  if (parts.length >= 2 && full.length === parts.length) return { lastName: parts[0]!, firstName: parts[1]!, middleName: parts.slice(2).join(' ') };
  return { lastName: name.trim(), firstName: '', middleName: '' };
}
