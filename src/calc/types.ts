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
  /** Этап плана лечения, если запись сделана из плана. */
  planStepId?: string;
}

/** Строка этапа: одна услуга на одном или нескольких зубах. */
export interface PlanItem {
  id: string;
  serviceId: string;
  /** Зубы по международной схеме через запятую ('26', '31, 32') или 'весь рот' / 'верхняя челюсть' / 'нижняя челюсть'. */
  teeth: string;
  /** Цена за единицу для этого пациента: копируется из услуги, врач может поменять. */
  price: number;
  /** Количество: по умолчанию число зубов. */
  qty: number;
}

/** Раздел плана (решено 17.12.2026): терапия, хирургия, ортопедия. Только для экрана, в PDF не делится. */
export type PlanSection = 'ther' | 'surg' | 'orth';

/** Этап плана = один визит в календаре. */
export interface PlanStep {
  id: string;
  items: PlanItem[];
  /** Нет поля — терапия (так читаются планы, созданные до разделов). */
  section?: PlanSection;
}

/** План лечения. Сделан этап или записан — видно по записи в календаре с его planStepId. */
export interface Plan {
  id: string;
  /** Короткое имя для календаря: «Орлова М.». */
  patient: string;
  lastName: string;
  firstName: string;
  middleName?: string;
  phone?: string;
  created: IsoDate;
  steps: PlanStep[];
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
  /** Текст согласия в PDF плана лечения; пусто — текст по умолчанию. */
  planConsent?: string;
}

export interface AppData {
  settings: Settings;
  services: Service[];
  appointments: Appointment[];
  /** Дни, отмеченные в календаре как смены. */
  shifts: IsoDate[];
  plans: Plan[];
  /** Сведения карточки пациента по её адресу ('p:телефон' или 'n:имя'), см. src/app/patients.ts. */
  patientInfo: Record<string, PatientInfo>;
  /** Материалы и лаборатория за месяц: 'ГГГГ-ММ' → две суммы. Вносится в конце месяца, в расчёте вычитаются вместе. */
  monthMaterials: Record<string, MonthCosts>;
}

export interface MonthCosts {
  materials: number;
  lab: number;
  /** Отдельные покупки за месяц; если есть, materials и lab — их суммы (решено 17.12.2026). */
  items?: CostItem[];
}

export interface CostItem {
  id: string;
  /** Дата внесения 'ГГГГ-ММ-ДД'; пусто — сумма, внесённая раньше одной строкой. */
  date: string;
  kind: 'materials' | 'lab';
  amount: number;
  note?: string;
}

export interface PatientInfo {
  /** true — аллергик, false — аллергии нет, нет поля — не спрашивали. */
  allergy?: boolean;
  /** На что аллергия. */
  allergyNote?: string;
  /** Примечание к карточке. */
  note?: string;
  /** Снимки: здесь только дата и подпись, сама картинка лежит отдельно (src/storage/images.ts). */
  xrays?: Xray[];
  /** Карточка заведена вручную (у пациента ещё нет записей): имя и телефон. */
  name?: string;
  phone?: string;
  /** Лечение, сделанное до приложения. В доход и «Итоги» не входит — только история. */
  past?: PastTreatment[];
}

export interface PastTreatment {
  id: string;
  date: IsoDate;
  /** Что сделано: название услуги или свой текст. */
  name: string;
  /** Услуга из «Услуг», если выбрали из списка. */
  serviceId?: string;
  /** Зубы: «36», «11, 21». */
  teeth?: string;
  /** Сколько стоило — для справки. */
  price?: number;
  comment?: string;
}

export interface Xray {
  id: string;
  /** Дата снимка. */
  date: IsoDate;
  /** Подпись: «ОПТГ», «зуб 36 до лечения». */
  caption?: string;
}
