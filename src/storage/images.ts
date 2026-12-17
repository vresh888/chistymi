// Картинки снимков. Лежат в памяти телефона отдельно от остальных данных (ключ «img:<id>»),
// чтобы большие файлы не переписывались при каждом сохранении записи.
// Хранятся как байты + тип: так надёжнее на старых iPhone, чем Blob.

import { del, get, keys, put } from './db';

interface StoredImage {
  type: string;
  bytes: ArrayBuffer;
}

const PREFIX = 'img:';

export async function putImage(id: string, blob: Blob): Promise<void> {
  const stored: StoredImage = { type: blob.type || 'image/jpeg', bytes: await blob.arrayBuffer() };
  await put(PREFIX + id, stored);
}

export async function getImage(id: string): Promise<Blob | undefined> {
  const s = await get<StoredImage>(PREFIX + id);
  return s ? new Blob([s.bytes], { type: s.type }) : undefined;
}

/**
 * Убрать картинки, которых нет в данных. Удаление снимка сначала стирает только его подпись —
 * чтобы «Отменить» вернула снимок; сама картинка убирается здесь, при следующем запуске.
 */
export async function cleanupImages(keep: Iterable<string>): Promise<void> {
  const ids = new Set(keep);
  const all = await keys();
  await del(all.filter((k) => k.startsWith(PREFIX) && !ids.has(k.slice(PREFIX.length))));
}

// ---------- Для резервной копии: картинка ↔ текст data:image/...;base64 ----------

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return 'data:' + (blob.type || 'image/jpeg') + ';base64,' + btoa(bin);
}

export function dataUrlToBlob(url: string): Blob {
  const m = /^data:(image\/[\w.+-]+);base64,(.*)$/s.exec(url);
  if (!m) throw new Error('Не картинка');
  const bin = atob(m[2]!);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

/** Картинки всех снимков из данных — в текст для файла копии. Пропавшие пропускаются. */
export async function exportImages(ids: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const id of ids) {
    const b = await getImage(id);
    if (b) out[id] = await blobToDataUrl(b);
  }
  return out;
}

export async function importImages(images: Record<string, string>): Promise<void> {
  for (const [id, url] of Object.entries(images)) await putImage(id, dataUrlToBlob(url));
}
