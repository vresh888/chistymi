// Данные приложения. Деньги — в рублях, обычными числами.
// Округляем только при показе на экране, в расчётах — точные значения.

/** Дата в виде 'ГГГГ-ММ-ДД', например '2026-12-16'. */
export type IsoDate = string;

export type AppointmentStatus =
  | 'wait' // ждёт подтверждения
  | 'ok' // пациент подтвердил
  | 'done' // приём состоялся
  | 'no'; // пациент отменил

export interface Payment {
  /** День, когда деньги получены. В доход идёт именно этот день. */
  date: IsoDate;
  amount: number;
}

export interface Appointment {
  id: string;
  date: IsoDate;
  /** 'ЧЧ:ММ' */
  time: string;
  minutes: number;
  patient: string;
  phone?: string;
  serviceId: string;
  /** Цена и себестоимость копируются в запись: новая цена услуги не меняет прошлое. */
  price: number;
  cost: number;
  status: AppointmentStatus;
  payments: Payment[];
  comment?: string;
}

export interface Service {
  id: string;
  name: string;
  price: number;
  /** Материалы и лаборатория на одну работу. */
  cost: number;
  minutes: number;
}

export interface MonthlyExpense {
  id: string;
  name: string;
  amount: number;
}

export interface Settings {
  /** Аренда в месяц, платится целиком при любом числе смен. */
  rentMonthly: number;
  /** Сколько смен входит в аренду. Доля аренды за смену = rentMonthly ÷ rentShifts. */
  rentShifts: number;
  /** Оплата ассистента за одну смену. */
  assistantPerShift: number;
  /** Прочие месячные расходы, делятся на смены так же, как аренда. */
  otherMonthly: MonthlyExpense[];
}

export interface AppData {
  settings: Settings;
  services: Service[];
  appointments: Appointment[];
  /** Дни, отмеченные в календаре как смены. */
  shifts: IsoDate[];
}
