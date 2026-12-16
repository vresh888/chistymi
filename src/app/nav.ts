import { signal } from '@preact/signals';
import { todayIso } from './dates';

export type Tab = 'day' | 'shifts' | 'plans' | 'summary' | 'services' | 'settings';

/** Открытый раздел внизу экрана. */
export const tab = signal<Tab>('day');

/** Выбранный день на экране «День». Хранится здесь, чтобы из плана можно было открыть день визита. */
export const dayDate = signal(todayIso());

/** Открытый план лечения во вкладке «Планы»; null — список планов. */
export const openPlanId = signal<string | null>(null);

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
