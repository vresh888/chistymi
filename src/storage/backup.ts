// Резервная копия: все данные в одном файле .json.
// Врач сохраняет его в «Файлы» или отправляет себе в Telegram, а при потере телефона восстанавливает.

import type { AppData } from '../calc/types';
import { SCHEMA, loadMeta, saveData, saveMeta } from './db';
import { DataError, validateData } from './validate';
import { exportImages, importImages } from './images';
import { allXrayIds } from '../app/patients';

const APP = 'chistymi-za-den';

interface BackupFile {
  app: typeof APP;
  schema: number;
  savedAt: string;
  data: AppData;
  /** Картинки снимков: номер снимка → data:image/...;base64. В копиях до снимков поля нет. */
  images?: Record<string, string>;
}

export interface ReadBackup {
  data: AppData;
  savedAt: string;
  images: Record<string, string>;
}

/** Через сколько дней без копии напоминать о ней. */
export const BACKUP_REMIND_DAYS = 7;

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

/** Готовит текст файла и его имя, например «chistymi-kopiya-2026-12-16.json». */
export function makeBackup(data: AppData, now = new Date(), images: Record<string, string> = {}): { name: string; text: string } {
  const file: BackupFile = { app: APP, schema: SCHEMA, savedAt: now.toISOString(), data: validateData(data) };
  if (Object.keys(images).length) file.images = images;
  return { name: 'chistymi-kopiya-' + localDate(now) + '.json', text: JSON.stringify(file) };
}

/** Читает текст файла копии. Бросает DataError с понятным врачу текстом, если файл не подходит. */
export function readBackup(text: string): ReadBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new DataError('Это не файл копии «Чистыми за день».');
  }
  if (typeof parsed !== 'object' || parsed === null || (parsed as { app?: unknown }).app !== APP) {
    throw new DataError('Это не файл копии «Чистыми за день».');
  }
  const f = parsed as Partial<BackupFile>;
  if (typeof f.schema !== 'number' || f.schema > SCHEMA) {
    throw new DataError('Копия сделана более новой версией приложения. Обновите страницу и попробуйте снова.');
  }
  const images: Record<string, string> = {};
  if (f.images !== undefined) {
    if (typeof f.images !== 'object' || f.images === null) throw new DataError('Файл копии повреждён: снимки.');
    for (const [id, url] of Object.entries(f.images)) {
      if (typeof url !== 'string' || !url.startsWith('data:image/')) throw new DataError('Файл копии повреждён: снимки.');
      images[id] = url;
    }
  }
  return { data: validateData(f.data), savedAt: typeof f.savedAt === 'string' ? f.savedAt : '', images };
}

/** Сколько полных дней прошло с последней копии; null, если копии не было. */
export function daysSinceBackup(lastBackupAt: string | undefined, now = new Date()): number | null {
  if (!lastBackupAt) return null;
  const t = Date.parse(lastBackupAt);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now.getTime() - t) / 86_400_000));
}

/** Нужно ли напомнить о копии: копии не было или она старше недели, и при этом есть что терять. */
export function needsBackup(data: AppData, lastBackupAt: string | undefined, now = new Date()): boolean {
  if (data.appointments.length === 0) return false;
  const days = daysSinceBackup(lastBackupAt, now);
  return days === null || days >= BACKUP_REMIND_DAYS;
}

// ---------- Работа с файлами в браузере ----------

export type ExportResult = 'shared' | 'downloaded' | 'cancelled';

/**
 * Сохраняет копию. На iPhone открывает меню «Поделиться»: «Сохранить в Файлы», Telegram, почта.
 * Где меню нет (компьютер), файл просто скачивается.
 */
export async function exportBackup(data: AppData): Promise<ExportResult> {
  const { name, text } = makeBackup(data, new Date(), await exportImages(allXrayIds(data)));
  const file = new File([text], name, { type: 'application/json' });

  let result: ExportResult;
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Копия «Чистыми за день»' });
      result = 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      throw e;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    result = 'downloaded';
  }
  await saveMeta({ ...(await loadMeta()), lastBackupAt: new Date().toISOString() });
  return result;
}

/** Проверяет файл и заменяет им все данные на телефоне. Вызывать после подтверждения врача. */
export async function restoreBackup(file: File): Promise<AppData> {
  const { data, images } = readBackup(await file.text());
  await importImages(images);
  await saveData(data);
  return data;
}
