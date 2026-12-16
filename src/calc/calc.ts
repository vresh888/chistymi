// Все расчёты приложения. Без экранов и хранения: только данные на входе и числа на выходе.
// Правила — в CLAUDE.md, раздел «Правила расчёта».

import type { AppData, Appointment, IsoDate, Service, Settings } from './types';

const sum = <T>(items: readonly T[], f: (x: T) => number): number =>
  items.reduce((acc, x) => acc + f(x), 0);

// ---------- Даты ----------

export function addDays(date: IsoDate, n: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** 'ГГГГ-ММ' из даты. */
export const monthOf = (date: IsoDate): string => date.slice(0, 7);

// ---------- Смены и расходы смены ----------

export const isShift = (data: AppData, date: IsoDate): boolean => data.shifts.includes(date);

/** Доля месячной суммы на одну смену. Делитель — смены, входящие в аренду, а не смены в календаре. */
function perShift(monthly: number, s: Settings): number {
  return s.rentShifts > 0 ? monthly / s.rentShifts : 0;
}

export interface ShiftCost {
  assistant: number;
  rent: number;
  other: number;
  total: number;
}

/** Сколько стоит одна смена: ассистент + доля аренды + доля прочих месячных расходов. */
export function shiftCost(s: Settings): ShiftCost {
  const assistant = s.assistantPerShift;
  const rent = perShift(s.rentMonthly, s);
  const other = perShift(sum(s.otherMonthly, (e) => e.amount), s);
  return { assistant, rent, other, total: assistant + rent + other };
}

// ---------- Записи ----------

export const paid = (a: Appointment): number => sum(a.payments, (p) => p.amount);

/** Долг есть только у состоявшегося приёма. */
export const debt = (a: Appointment): number =>
  a.status === 'done' ? Math.max(0, a.price - paid(a)) : 0;

const isOpen = (a: Appointment): boolean => a.status === 'wait' || a.status === 'ok';

/** Деньги, полученные в этот день, включая оплату старых долгов. */
export function received(data: AppData, date: IsoDate): number {
  return sum(data.appointments, (a) => sum(a.payments.filter((p) => p.date === date), (p) => p.amount));
}

/** Материалы приёмов, состоявшихся в этот день. */
export function materials(data: AppData, date: IsoDate): number {
  return sum(
    data.appointments.filter((a) => a.date === date && a.status === 'done'),
    (a) => a.cost,
  );
}

// ---------- День ----------

export interface DayResult {
  date: IsoDate;
  isShift: boolean;
  received: number;
  materials: number;
  assistant: number;
  rent: number;
  other: number;
  /** Чистыми за день. */
  net: number;
  /** Сколько будет, если принять всех, кто ещё ждёт или подтвердил, и они заплатят полностью. */
  ifAllAccepted: number;
  /** Долги по приёмам этого дня. */
  debts: number;
}

export function day(data: AppData, date: IsoDate): DayResult {
  const shift = isShift(data, date);
  const c = shift ? shiftCost(data.settings) : { assistant: 0, rent: 0, other: 0, total: 0 };
  const rec = received(data, date);
  const mat = materials(data, date);
  const net = rec - mat - c.total;
  const todays = data.appointments.filter((a) => a.date === date);
  const pending = sum(todays.filter(isOpen), (a) => a.price - a.cost);
  return {
    date,
    isShift: shift,
    received: rec,
    materials: mat,
    assistant: c.assistant,
    rent: c.rent,
    other: c.other,
    net,
    ifAllAccepted: net + pending,
    debts: sum(todays, debt),
  };
}

// ---------- Период (7 или 30 дней) ----------

export interface PeriodResult {
  days: DayResult[];
  total: number;
  shifts: number;
  /** Средний чистый доход за смену; 0, если смен не было. */
  avgPerShift: number;
}

/** Период из `length` дней, заканчивающийся днём `end` включительно. */
export function period(data: AppData, end: IsoDate, length: number): PeriodResult {
  const days: DayResult[] = [];
  for (let i = length - 1; i >= 0; i--) days.push(day(data, addDays(end, -i)));
  const total = sum(days, (d) => d.net);
  const shifts = days.filter((d) => d.isShift).length;
  return { days, total, shifts, avgPerShift: shifts ? total / shifts : 0 };
}

// ---------- Месяц: покрыта ли аренда ----------

export interface MonthCoverage {
  /** Аренда и прочие месячные расходы целиком, сколько бы ни было смен. */
  fixedMonthly: number;
  /** Заработано на аренду: полученные деньги − материалы − ассистент за прошедшие смены. */
  earned: number;
  /** Сколько ещё осталось заработать; 0, если покрыто. */
  remaining: number;
  /** Сколько сверху после покрытия; 0, если ещё не покрыто. */
  surplus: number;
  shiftsDone: number;
  shiftsAhead: number;
}

/** Покрытие месяца, в котором лежит `today`, по дням до `today` включительно. */
export function monthCoverage(data: AppData, today: IsoDate): MonthCoverage {
  const s = data.settings;
  const month = monthOf(today);
  const fixedMonthly = s.rentMonthly + sum(s.otherMonthly, (e) => e.amount);

  const dates = new Set<IsoDate>();
  for (const a of data.appointments) {
    if (a.date.startsWith(month)) dates.add(a.date);
    for (const p of a.payments) if (p.date.startsWith(month)) dates.add(p.date);
  }
  const passed = [...dates].filter((d) => d <= today);
  const monthShifts = data.shifts.filter((d) => d.startsWith(month));
  const shiftsDone = monthShifts.filter((d) => d <= today).length;
  const shiftsAhead = monthShifts.length - shiftsDone;

  const earned =
    sum(passed, (d) => received(data, d) - materials(data, d)) - shiftsDone * s.assistantPerShift;

  return {
    fixedMonthly,
    earned,
    remaining: Math.max(0, fixedMonthly - earned),
    surplus: Math.max(0, earned - fixedMonthly),
    shiftsDone,
    shiftsAhead,
  };
}

// ---------- Услуги: что выгоднее за час ----------

export interface ServiceRate {
  service: Service;
  /** (цена − себестоимость) за час работы, до аренды и ассистента. */
  perHour: number;
}

export function serviceRanking(services: readonly Service[]): ServiceRate[] {
  return services
    .filter((s) => s.minutes > 0)
    .map((service) => ({ service, perHour: ((service.price - service.cost) / service.minutes) * 60 }))
    .sort((a, b) => b.perHour - a.perHour);
}

// ---------- Долги ----------

export function debtors(data: AppData): Appointment[] {
  return data.appointments.filter((a) => debt(a) > 0).sort((a, b) => a.date.localeCompare(b.date));
}

export const totalDebt = (data: AppData): number => sum(data.appointments, debt);

// ---------- Показ денег ----------

/** Коротко для подписей столбиков: 14200 → '14,2к', 950 → '950', −6500 → '−6,5к'. */
export function compactRub(n: number): string {
  const r = Math.round(n);
  const sign = r < 0 ? '−' : '';
  const a = Math.abs(r);
  if (a < 1000) return sign + a;
  const k = Math.round(a / 100) / 10;
  return sign + String(k).replace('.', ',') + 'к';
}

/** 13500 → '13 500 ₽', −10000 → '−10 000 ₽'. Округляет до рубля. */
export function rub(n: number): string {
  const r = Math.round(n);
  const abs = Math.abs(r)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (r < 0 ? '−' : '') + abs + ' ₽';
}
