// Состояние приложения: данные, загрузка с телефона, сохранение и «Отменить».

import { signal } from '@preact/signals';
import type { AppData } from '../calc/types';
import { defaultServices } from './priceList';
import { loadData, loadMeta, requestPersistence, saveData, saveMeta, type Meta } from '../storage/db';
import { withTax } from '../storage/validate';
import { cleanupImages } from '../storage/images';
import { allXrayIds } from './patients';

export const data = signal<AppData | null>(null);
export const meta = signal<Meta>({});
/** Текст ошибки загрузки: тогда показываем экран с восстановлением из копии. */
export const loadError = signal<string | null>(null);

export interface Toast {
  text: string;
  /** Данные до действия: если есть, на плашке видна кнопка «Отменить». */
  undo?: AppData;
  id: number;
}
export const toast = signal<Toast | null>(null);

/** Сколько секунд видна плашка с «Отменить». */
export const UNDO_SECONDS = 6;

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastSeq = 0;

export function showToast(text: string, undo?: AppData): void {
  clearTimeout(toastTimer);
  const t: Toast = { text, id: ++toastSeq };
  if (undo) t.undo = undo;
  toast.value = t;
  toastTimer = setTimeout(() => {
    if (toast.value?.id === t.id) toast.value = null;
  }, UNDO_SECONDS * 1000);
}

export function hideToast(): void {
  clearTimeout(toastTimer);
  toast.value = null;
}

// Сохранения выполняются строго по очереди, чтобы старое не записалось поверх нового.
let saving: Promise<void> = Promise.resolve();
function persist(d: AppData): void {
  saving = saving
    .then(() => saveData(d))
    .catch((e: unknown) => {
      console.error(e);
      showToast('Не удалось сохранить. Сохраните резервную копию в «Настройках».');
    });
}

export async function init(): Promise<void> {
  void requestPersistence();
  try {
    meta.value = await loadMeta();
    const d = await loadData();
    // Телефон, где приложение открыли до появления услуг с сайта: ещё ни услуг, ни записей — подставляем.
    if (d.services.length === 0 && d.appointments.length === 0) d.services = defaultServices();
    // Налог 13 000 ₽ в месяц добавляем в расходы один раз; если врач его потом удалит или поменяет — не трогаем.
    if (!meta.value.taxAdded) {
      const next = withTax(d);
      meta.value = { ...meta.value, taxAdded: true };
      await saveMeta(meta.value);
      if (next !== d) {
        data.value = next;
        persist(next);
        return;
      }
    }
    data.value = d;
    // Картинки снимков, удалённых из карточек, стираем при запуске (до этого их можно было вернуть «Отменить»).
    void cleanupImages(allXrayIds(d)).catch(console.error);
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : String(e);
  }
}

/** Применить изменение: показать, сохранить и дать отменить. */
export function commit(next: AppData, message: string, undoable = true): void {
  const prev = data.value;
  data.value = next;
  persist(next);
  showToast(message, undoable && prev ? prev : undefined);
}

export function undo(): void {
  const prev = toast.value?.undo;
  if (!prev) return;
  data.value = prev;
  persist(prev);
  hideToast();
}

/** Заменить все данные (после восстановления из копии). */
export function replaceAll(next: AppData): void {
  loadError.value = null;
  data.value = next;
  persist(next);
}

/** Дождаться, пока все изменения записаны (перед резервной копией). */
export const flush = (): Promise<void> => saving;
