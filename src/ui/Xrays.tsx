// Снимки в карточке пациента: добавить с телефона (галерея, камера, «Файлы»), посмотреть на весь экран,
// подписать, отправить, удалить. Картинки лежат в памяти телефона (src/storage/images.ts),
// в данных карточки — только дата и подпись.

import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppData, Xray } from '../calc/types';
import { newId } from '../app/actions';
import { shortDate } from '../app/dates';
import { addXrays, removeXray, updateXray, type Patient } from '../app/patients';
import { commit, showToast } from '../app/store';
import { getImage, putImage } from '../storage/images';
import { IconLeft, IconRight } from './icons';
import { Sheet } from './Sheet';

/** Самая длинная сторона после сжатия. Хватает, чтобы разглядеть снимок, и копия не разрастается. */
const MAX_SIDE = 2000;

/** Уменьшить фото и сохранить в JPEG. Снимок с телефона весит 3–6 МБ, после — 300–600 КБ. */
export async function compressImage(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k);
    const h = Math.round(img.naturalHeight * k);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Не получилось сжать'))), 'image/jpeg', 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Адреса уже открытых картинок, чтобы не читать их из памяти заново при каждом показе.
const urls = new Map<string, string>();

function useImageUrl(id: string): string | null | undefined {
  const [url, setUrl] = useState<string | null | undefined>(urls.get(id));
  useEffect(() => {
    if (urls.has(id)) return setUrl(urls.get(id));
    let alive = true;
    getImage(id)
      .then((b) => {
        const u = b ? URL.createObjectURL(b) : null;
        if (u) urls.set(id, u);
        if (alive) setUrl(u);
      })
      .catch(() => alive && setUrl(null));
    return () => {
      alive = false;
    };
  }, [id]);
  return url;
}

function Thumb({ x, onOpen }: { x: Xray; onOpen: () => void }) {
  const url = useImageUrl(x.id);
  return (
    <button type="button" class="xr-thumb" onClick={onOpen} aria-label={'Снимок ' + shortDate(x.date) + (x.caption ? ', ' + x.caption : '')}>
      {url ? <img src={url} alt="" loading="lazy" /> : <span class="xr-missing">{url === null ? 'нет файла' : '…'}</span>}
      <span class="xr-cap">
        <b>{shortDate(x.date)}</b>
        {x.caption && <span>{x.caption}</span>}
      </span>
    </button>
  );
}

export function XraySection({ d, p, today }: { d: AppData; p: Patient; today: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<File[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const xrays = p.info.xrays ?? [];

  return (
    <>
    <section class="card" style={{ display: 'block', marginBottom: 10 }} aria-label="Снимки">
      <div class="card-line" style={{ marginBottom: xrays.length ? 10 : 6 }}>
        <b>Снимки{xrays.length ? ' · ' + xrays.length : ''}</b>
        <button type="button" class="link-btn" onClick={() => input.current?.click()}>
          + Добавить
        </button>
      </div>
      {xrays.length === 0 ? (
        <button type="button" class="pt-note pt-note-empty" onClick={() => input.current?.click()}>
          Снимок из галереи, с камеры или из «Файлов». Хранится только на этом телефоне.
        </button>
      ) : (
        <div class="xr-grid">
          {xrays.map((x) => (
            <Thumb x={x} onOpen={() => setOpen(x.id)} />
          ))}
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        class="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const el = e.target as HTMLInputElement;
          const files = [...(el.files ?? [])].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp|gif|bmp)$/i.test(f.name));
          el.value = '';
          if (files.length) setPicked(files);
          else if (el.files?.length) showToast('Это не картинка');
        }}
      />
    </section>
    {picked && <AddSheet d={d} p={p} today={today} files={picked} onClose={() => setPicked(null)} />}
    {open && xrays.some((x) => x.id === open) && <Viewer d={d} p={p} today={today} id={open} onNavigate={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}

function AddSheet({ d, p, today, files, onClose }: { d: AppData; p: Patient; today: string; files: File[]; onClose: () => void }) {
  const [date, setDate] = useState(today);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [previews] = useState(() => files.map((f) => URL.createObjectURL(f)));
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), []);

  async function save() {
    setBusy(true);
    try {
      const added: Xray[] = [];
      for (const f of files) {
        const id = newId();
        await putImage(id, await compressImage(f));
        added.push({ id, date: date || today, ...(caption.trim() ? { caption: caption.trim() } : {}) });
      }
      commit(addXrays(d, p.key, added, today), added.length === 1 ? 'Снимок добавлен' : 'Снимков добавлено: ' + added.length);
      onClose();
    } catch {
      setBusy(false);
      showToast('Не получилось открыть картинку. Попробуйте другой файл.');
    }
  }

  return (
    <Sheet
      title={files.length === 1 ? 'Новый снимок' : 'Новые снимки: ' + files.length}
      subtitle={p.name}
      confirmLabel={busy ? 'Сохраняю…' : 'Сохранить'}
      confirmDisabled={busy}
      onClose={onClose}
      onConfirm={() => void save()}
    >
      <div class="xr-previews">
        {previews.map((u) => (
          <img src={u} alt="" />
        ))}
      </div>
      <label class="field" for="xr-date">
        Дата снимка
        <input id="xr-date" type="date" value={date} max={today} onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
      </label>
      <label class="field" for="xr-cap">
        Подпись
        <input id="xr-cap" type="text" value={caption} placeholder="Например: ОПТГ, зуб 36 до лечения" onInput={(e) => setCaption((e.target as HTMLInputElement).value)} />
      </label>
    </Sheet>
  );
}

function Viewer({ d, p, today, id, onNavigate, onClose }: { d: AppData; p: Patient; today: string; id: string; onNavigate: (id: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const xrays = p.info.xrays ?? [];
  const i = xrays.findIndex((x) => x.id === id);
  const x = xrays[i]!;
  const url = useImageUrl(id);
  const [zoom, setZoom] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const dlg = ref.current;
    if (dlg && !dlg.open) dlg.showModal();
    return () => dlg?.close();
  }, []);
  useEffect(() => setZoom(false), [id]);

  async function share() {
    const blob = await getImage(id);
    if (!blob) return showToast('Файл снимка не найден');
    const name = 'snimok-' + x.date + '.jpg';
    const file = new File([blob], name, { type: blob.type || 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
      } catch {
        /* врач закрыл меню */
      }
    } else {
      const a = document.createElement('a');
      a.href = url ?? URL.createObjectURL(blob);
      a.download = name;
      a.click();
    }
  }

  return (
    <dialog
      ref={ref}
      class="xr-viewer"
      aria-label={'Снимок ' + shortDate(x.date)}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div class="xr-top">
        <button type="button" class="icon-btn" aria-label="Закрыть снимок" onClick={onClose}>
          <IconLeft />
        </button>
        <div class="xr-title">
          <b>{shortDate(x.date)}</b>
          <span>{x.caption || p.name}</span>
        </div>
        <span class="xr-count">
          {i + 1} / {xrays.length}
        </span>
      </div>

      <div class={'xr-stage' + (zoom ? ' zoom' : '')}>
        {url ? (
          <img src={url} alt={x.caption || 'Снимок'} onClick={() => setZoom(!zoom)} />
        ) : (
          <p class="xr-missing">{url === null ? 'Файл снимка не найден на этом телефоне.' : 'Загружаю…'}</p>
        )}
        {xrays.length > 1 && !zoom && (
          <>
            <button type="button" class="icon-btn xr-prev" aria-label="Предыдущий снимок" disabled={i === 0} onClick={() => onNavigate(xrays[i - 1]!.id)}>
              <IconLeft />
            </button>
            <button type="button" class="icon-btn xr-next" aria-label="Следующий снимок" disabled={i === xrays.length - 1} onClick={() => onNavigate(xrays[i + 1]!.id)}>
              <IconRight />
            </button>
          </>
        )}
      </div>
      <p class="xr-hint">{zoom ? 'Двигайте пальцем. Нажмите ещё раз — уменьшить.' : 'Нажмите на снимок, чтобы увеличить.'}</p>

      <div class="xr-actions">
        <button type="button" class="btn" onClick={() => setEditing(true)}>
          Подпись
        </button>
        <button type="button" class="btn" onClick={() => void share()}>
          Отправить
        </button>
        <button type="button" class="btn xr-del" onClick={() => setDeleting(true)}>
          Удалить
        </button>
      </div>

      {editing && <EditSheet x={x} today={today} onClose={() => setEditing(false)} onSave={(date, caption) => {
        commit(updateXray(d, p.key, id, { date, caption }, today), 'Подпись сохранена');
        setEditing(false);
      }} />}
      {deleting && (
        <Sheet
          title="Удалить снимок?"
          subtitle={shortDate(x.date) + (x.caption ? ' · ' + x.caption : '')}
          confirmLabel="Да, удалить"
          danger
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            const next = xrays[i + 1] ?? xrays[i - 1];
            commit(removeXray(d, p.key, id, today), 'Снимок удалён');
            setDeleting(false);
            if (next) onNavigate(next.id);
            else onClose();
          }}
        >
          <p class="hint">Несколько секунд его можно будет вернуть кнопкой «Отменить».</p>
        </Sheet>
      )}
    </dialog>
  );
}

function EditSheet({ x, today, onClose, onSave }: { x: Xray; today: string; onClose: () => void; onSave: (date: string, caption: string) => void }) {
  const [date, setDate] = useState(x.date);
  const [caption, setCaption] = useState(x.caption ?? '');
  return (
    <Sheet title="Подпись снимка" confirmLabel="Сохранить" onClose={onClose} onConfirm={() => onSave(date || x.date, caption)}>
      <label class="field" for="xr-edit-date">
        Дата снимка
        <input id="xr-edit-date" type="date" value={date} max={today} onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
      </label>
      <label class="field" for="xr-edit-cap">
        Подпись
        <input id="xr-edit-cap" type="text" value={caption} placeholder="Например: ОПТГ, зуб 36 до лечения" onInput={(e) => setCaption((e.target as HTMLInputElement).value)} />
      </label>
    </Sheet>
  );
}
