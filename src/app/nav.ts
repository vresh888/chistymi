import { signal } from '@preact/signals';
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
