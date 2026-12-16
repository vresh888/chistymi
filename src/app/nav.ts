import { signal } from '@preact/signals';

export type Tab = 'day' | 'shifts' | 'summary' | 'services' | 'settings';

/** Открытый раздел внизу экрана. */
export const tab = signal<Tab>('day');
