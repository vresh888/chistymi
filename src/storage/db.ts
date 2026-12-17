// Хранение данных в памяти телефона (IndexedDB). Ничего не уходит в интернет.
// Все данные лежат одной записью: у одного врача их немного, а так проще не потерять связи между ними.

import type { AppData } from '../calc/types';
import { emptyData, validateData } from './validate';

const DB_NAME = 'chistymi-za-den';
const DB_VERSION = 1;
const STORE = 'kv';
/** Версия формата данных. Повышается, если меняется устройство AppData. */
// 2 — появились планы лечения. Старая версия приложения (из памяти телефона) не откроет такие данные
// и не сотрёт планы при сохранении: она попросит обновить страницу.
// 3 — в этапе плана несколько услуг, у пациента плана ФИО, текст согласия в настройках.
export const SCHEMA = 3;

interface Stored {
  schema: number;
  data: AppData;
}

export interface Meta {
  /** Когда последний раз сохраняли резервную копию, ISO-время. */
  lastBackupAt?: string;
  /** Налог уже добавлен в расходы один раз (если врач потом удалит его — не возвращаем). */
  taxAdded?: boolean;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Приложение открыто в другой вкладке. Закройте её и попробуйте снова.'));
    });
    dbPromise.catch(() => (dbPromise = null));
  }
  return dbPromise;
}

/** Закрывает соединение. Нужно тестам и при восстановлении из копии. */
export async function closeDb(): Promise<void> {
  if (dbPromise) {
    const p = dbPromise;
    dbPromise = null;
    try {
      (await p).close();
    } catch {
      /* соединение и так не открылось */
    }
  }
}

export async function get<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function put(key: string, value: unknown): Promise<void> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    // Ждём завершения всей транзакции: только тогда данные точно записаны.
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Запись прервана'));
  });
}

/** Удалить записи по ключам. */
export async function del(keys: string[]): Promise<void> {
  if (!keys.length) return;
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    for (const k of keys) tx.objectStore(STORE).delete(k);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Все ключи хранилища (для уборки снимков, которых больше нет в данных). */
export async function keys(): Promise<string[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAllKeys();
    req.onsuccess = () => resolve(req.result.map(String));
    req.onerror = () => reject(req.error);
  });
}

/**
 * Загружает данные. На новом телефоне возвращает начальные данные.
 * Если сохранённые данные повреждены, бросает DataError: тогда приложение предлагает
 * восстановить из резервной копии, а не молча начинает с нуля.
 */
export async function loadData(): Promise<AppData> {
  const stored = await get<Stored>('data');
  if (!stored) return emptyData();
  if (stored.schema > SCHEMA) {
    throw new Error('Данные сохранены более новой версией приложения. Обновите страницу.');
  }
  return validateData(stored.data);
}

export async function saveData(data: AppData): Promise<void> {
  const stored: Stored = { schema: SCHEMA, data: validateData(data) };
  await put('data', stored);
}

export async function loadMeta(): Promise<Meta> {
  return (await get<Meta>('meta')) ?? {};
}

export async function saveMeta(meta: Meta): Promise<void> {
  await put('meta', meta);
}

/**
 * Просит браузер не удалять данные при нехватке места.
 * На iPhone это работает для приложения, добавленного на экран «Домой».
 */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
