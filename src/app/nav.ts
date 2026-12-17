import { effect, signal } from '@preact/signals';
import { todayIso } from './dates';

/** 'patients' — экран без своей вкладки внизу: открывается кнопкой «Пациенты» на экране «День». */
export type Tab = 'day' | 'shifts' | 'plans' | 'summary' | 'services' | 'settings' | 'patients';

/** Открытый раздел. */
export const tab = signal<Tab>('day');

/** Выбранный день на экране «День». Хранится здесь, чтобы из плана можно было открыть день визита. */
export const dayDate = signal(todayIso());

/** Открытый план лечения во вкладке «Планы»; null — список планов. */
export const openPlanId = signal<string | null>(null);

/** Открытая карточка пациента; null — список пациентов. */
export const openPatientKey = signal<string | null>(null);

/** Новая запись с уже подставленным пациентом (кнопка «Записать» в карточке). */
export const visitDraft = signal<{ patient: string; phone?: string } | null>(null);

/** Новый план с уже подставленным пациентом (кнопка «Составить план» в карточке). */
export const planDraft = signal<{ lastName: string; firstName: string; middleName: string; phone: string } | null>(null);

export function goToDay(date: string) {
  dayDate.value = date;
  tab.value = 'day';
  scrollTo(0, 0);
}

export function goToPlan(id: string) {
  openPlanId.value = id;
  tab.value = 'plans';
  scrollTo(0, 0);
}

export function goToPatient(key: string | null) {
  openPatientKey.value = key;
  tab.value = 'patients';
  scrollTo(0, 0);
}

// ---------- Где врач был до обновления страницы ----------
// Запоминаем раздел, открытую карточку, план и день в sessionStorage: при обновлении страницы
// приложение открывается там же. Если приложение закрыли совсем — начинается с «Дня» на сегодня.
// Выбранный день помним только в пределах того же дня: завтра откроется уже завтрашний.

const NAV_KEY = 'chistymi-nav';
const TABS: Tab[] = ['day', 'shifts', 'plans', 'summary', 'services', 'settings', 'patients'];

interface SavedNav {
  tab: Tab;
  day: string;
  savedOn: string;
  plan: string | null;
  patient: string | null;
}

/** Прочитать сохранённое место. Испорченное или старое — не применяем. */
export function parseNav(text: string | null, today: string): Partial<SavedNav> {
  if (!text) return {};
  try {
    const x = JSON.parse(text) as Partial<SavedNav>;
    const out: Partial<SavedNav> = {};
    if (TABS.includes(x.tab as Tab)) out.tab = x.tab as Tab;
    if (typeof x.plan === 'string') out.plan = x.plan;
    if (typeof x.patient === 'string') out.patient = x.patient;
    if (x.savedOn === today && typeof x.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.day)) out.day = x.day;
    return out;
  } catch {
    return {};
  }
}

export function restoreNav(): void {
  let text: string | null = null;
  try {
    text = sessionStorage.getItem(NAV_KEY);
  } catch {
    /* хранилище недоступно — просто начинаем с «Дня» */
  }
  const n = parseNav(text, todayIso());
  if (n.tab) tab.value = n.tab;
  if (n.day) dayDate.value = n.day;
  if (n.plan) openPlanId.value = n.plan;
  if (n.patient) openPatientKey.value = n.patient;
  effect(() => {
    const saved: SavedNav = { tab: tab.value, day: dayDate.value, savedOn: todayIso(), plan: openPlanId.value, patient: openPatientKey.value };
    try {
      sessionStorage.setItem(NAV_KEY, JSON.stringify(saved));
    } catch {
      /* не страшно */
    }
  });
}