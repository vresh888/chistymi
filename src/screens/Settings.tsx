// Экран «Настройки»: расходы (аренда, ассистент, прочие) и резервная копия.

import { useRef, useState } from 'preact/hooks';
import { rub, shiftCost } from '../calc/calc';
import type { MonthlyExpense, Settings } from '../calc/types';
import { deleteExpense, saveExpense, updateCosts, type CostsInput } from '../app/actions';
import { commit, data, flush, meta, replaceAll, showToast } from '../app/store';
import { IconPlus, IconRight } from '../ui/icons';
import { MoneyInput } from '../ui/MoneyInput';
import { daysSinceBackup, exportBackup, needsBackup, readBackup, type ReadBackup } from '../storage/backup';
import { importImages } from '../storage/images';
import { loadMeta } from '../storage/db';
import { DEFAULT_CONSENT } from '../app/planPdf';
import { Sheet } from '../ui/Sheet';

function lastBackupText(at: string | undefined): string {
  const days = daysSinceBackup(at);
  if (days === null) return 'Копию ещё не сохраняли.';
  const date = new Date(at!).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
  if (days === 0) return 'Последняя копия: сегодня.';
  return 'Последняя копия: ' + date + '.';
}

function CostsSection() {
  const d = data.value!;
  const s = d.settings;
  const c = shiftCost(s);
  const [editCosts, setEditCosts] = useState(false);
  const [expense, setExpense] = useState<MonthlyExpense | 'new' | null>(null);

  return (
    <section class="panel" aria-labelledby="costs-title" style={{ marginBottom: 14 }}>
      <h2 id="costs-title">Расходы</h2>
      <p class="hint">Вычитаются в каждый день, отмеченный сменой.</p>

      <button type="button" class="set-row" onClick={() => setEditCosts(true)}>
        <span class="set-main">
          <span class="card-line"><span>Аренда в месяц</span><b class="num">{rub(s.rentMonthly)}</b></span>
          <span class="card-line"><span>Смен в аренде</span><b class="num">{s.rentShifts}</b></span>
          <span class="card-line"><span>Ассистент за смену</span><b class="num">{rub(s.assistantPerShift)}</b></span>
        </span>
        <span class="dim" aria-hidden="true"><IconRight /></span>
      </button>

      <div class="set-sub">Прочие расходы в месяц</div>
      {s.otherMonthly.length === 0 && <p class="hint">Нет. Например, бухгалтер или вывоз отходов.</p>}
      {s.otherMonthly.map((e) => (
        <button type="button" class="set-row" onClick={() => setExpense(e)} aria-label={'Изменить расход: ' + e.name}>
          <span class="set-main card-line"><span>{e.name}</span><b class="num">{rub(e.amount)}</b></span>
          <span class="dim" aria-hidden="true"><IconRight /></span>
        </button>
      ))}
      <button type="button" class="btn btn-ghost" style={{ marginTop: 8 }} onClick={() => setExpense('new')}>
        <IconPlus />
        Добавить расход
      </button>

      <div class="pill" style={{ background: 'var(--gum)', marginTop: 14, display: 'block' }}>
        <div class="card-line"><span>Итого за смену</span><b class="num">{rub(c.total)}</b></div>
        <div class="hint" style={{ color: '#5a6679', marginTop: 2 }}>
          ассистент {rub(c.assistant)} + аренда {rub(c.rent)}
          {c.other > 0 ? ' + прочие ' + rub(c.other) : ''}
        </div>
      </div>

      {editCosts && (
        <CostsSheet
          s={s}
          onClose={() => setEditCosts(false)}
          onSave={(input) => {
            commit(updateCosts(d, input), 'Расходы изменены');
            setEditCosts(false);
          }}
        />
      )}
      {expense && (
        <ExpenseSheet
          e={expense === 'new' ? undefined : expense}
          rentShifts={s.rentShifts}
          onClose={() => setExpense(null)}
          onSave={(name, amount) => {
            commit(saveExpense(d, { id: expense === 'new' ? undefined : expense.id, name, amount }), expense === 'new' ? 'Расход добавлен' : 'Расход изменён');
            setExpense(null);
          }}
          onDelete={() => {
            if (expense === 'new') return;
            commit(deleteExpense(d, expense.id), 'Расход удалён: ' + expense.name);
            setExpense(null);
          }}
        />
      )}
    </section>
  );
}

function CostsSheet({ s, onClose, onSave }: { s: Settings; onClose: () => void; onSave: (c: CostsInput) => void }) {
  const [rentMonthly, setRent] = useState(s.rentMonthly);
  const [rentShifts, setShifts] = useState(s.rentShifts);
  const [assistantPerShift, setAssistant] = useState(s.assistantPerShift);
  const valid = rentShifts >= 1;
  return (
    <Sheet title="Аренда и ассистент" confirmLabel="Сохранить" confirmDisabled={!valid} onClose={onClose} onConfirm={() => onSave({ rentMonthly, rentShifts, assistantPerShift })}>
      <MoneyInput id="rent" label="Аренда в месяц" value={rentMonthly} onInput={setRent} />
      <label class="field" for="rent-shifts">
        Смен в аренде
        <input
          id="rent-shifts"
          type="text"
          inputMode="numeric"
          value={rentShifts ? String(rentShifts) : ''}
          onInput={(e) => setShifts(Number((e.target as HTMLInputElement).value.replace(/\D/g, '')) || 0)}
        />
      </label>
      <MoneyInput id="assistant" label="Ассистент за смену" value={assistantPerShift} onInput={setAssistant} />
      {valid ? (
        <p class="hint">Аренда за смену: {rub(rentMonthly / rentShifts)}. Не меняется, если отметить больше или меньше смен.</p>
      ) : (
        <p class="warn-text">Смен в аренде — хотя бы одна.</p>
      )}
      <p class="hint">Новые суммы пересчитают и прошлые дни в «Итогах».</p>
    </Sheet>
  );
}

function ExpenseSheet({
  e,
  rentShifts,
  onClose,
  onSave,
  onDelete,
}: {
  e?: MonthlyExpense | undefined;
  rentShifts: number;
  onClose: () => void;
  onSave: (name: string, amount: number) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(e?.name ?? '');
  const [amount, setAmount] = useState(e?.amount ?? 0);
  const [askDelete, setAskDelete] = useState(false);
  if (askDelete && e) {
    return (
      <Sheet title={'Удалить расход «' + e.name + '»?'} confirmLabel="Да, удалить" onClose={() => setAskDelete(false)} onConfirm={onDelete}>
        <p class="hint">Он перестанет вычитаться из смен, и в прошлых днях тоже.</p>
      </Sheet>
    );
  }
  return (
    <Sheet
      title={e ? e.name : 'Новый расход в месяц'}
      confirmLabel={e ? 'Сохранить' : 'Добавить'}
      confirmDisabled={!name.trim() || amount <= 0}
      focusFirstField={!e}
      onClose={onClose}
      onConfirm={() => onSave(name, amount)}
    >
      <label class="field" for="exp-name">
        Что это
        <input id="exp-name" autoComplete="off" value={name} placeholder="Например: бухгалтер" onInput={(ev) => setName((ev.target as HTMLInputElement).value)} />
      </label>
      <MoneyInput id="exp-amount" label="Сумма в месяц" value={amount} onInput={setAmount} />
      {amount > 0 && <p class="hint">За смену: {rub(amount / rentShifts)} (делится на {rentShifts} смен, как аренда).</p>}
      {e && (
        <button type="button" class="link-danger" onClick={() => setAskDelete(true)}>
          Удалить расход
        </button>
      )}
    </Sheet>
  );
}

function ConsentSection() {
  const d = data.value!;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const custom = !!d.settings.planConsent?.trim();
  return (
    <section class="panel" aria-labelledby="consent-title" style={{ marginBottom: 14 }}>
      <h2 id="consent-title">PDF плана лечения</h2>
      <button
        type="button"
        class="set-row"
        onClick={() => {
          setText(d.settings.planConsent?.trim() || DEFAULT_CONSENT);
          setOpen(true);
        }}
      >
        <span class="set-main">
          <span>Текст согласия внизу листа</span>
          <span class="hint">{custom ? 'Свой текст' : 'Как на бумажном бланке'}</span>
        </span>
        <span class="dim" aria-hidden="true"><IconRight /></span>
      </button>
      {open && (
        <Sheet
          title="Текст согласия"
          subtitle="Печатается в PDF после итоговой суммы. Пустая строка — новый абзац."
          confirmLabel="Сохранить"
          onClose={() => setOpen(false)}
          onConfirm={() => {
            const next = structuredClone(d);
            const t = text.trim();
            if (t && t !== DEFAULT_CONSENT) next.settings.planConsent = t;
            else delete next.settings.planConsent;
            commit(next, 'Текст согласия сохранён');
            setOpen(false);
          }}
        >
          <label class="field" for="consent-text">
            Текст
            <textarea id="consent-text" rows={10} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
          </label>
          <button type="button" class="link-btn" onClick={() => setText(DEFAULT_CONSENT)}>
            Вернуть текст как на бланке
          </button>
        </Sheet>
      )}
    </section>
  );
}

export function SettingsScreen() {
  const d = data.value!;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ReadBackup | null>(null);
  const overdue = needsBackup(d, meta.value.lastBackupAt);

  async function backupNow() {
    try {
      await flush();
      const res = await exportBackup(d);
      if (res !== 'cancelled') {
        meta.value = await loadMeta();
        showToast('Копия сохранена');
      }
    } catch {
      showToast('Не получилось сохранить копию');
    }
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    try {
      setPending(readBackup(await file.text()));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Не получилось прочитать файл');
    }
  }

  return (
    <div class="screen">
      <div class="daybar" style={{ justifyContent: 'flex-start', paddingLeft: 4 }}>
        <h1>Настройки</h1>
      </div>

      <CostsSection />
      <ConsentSection />

      <section class={'notice' + (overdue ? ' notice-warn' : '')} aria-labelledby="backup-title">
        <h2 id="backup-title" style={{ fontSize: 17 }}>Резервная копия</h2>
        <p class="hint" style={overdue ? { color: 'var(--ink)' } : undefined}>
          Все записи хранятся только на этом телефоне. Сохраняйте копию раз в неделю: в «Файлы» или себе в Telegram. Снимки тоже попадают в копию, поэтому файл может быть большим.{' '}
          {lastBackupText(meta.value.lastBackupAt)}
        </p>
        <div class="btn-row" style={{ flexDirection: 'column' }}>
          <button type="button" class="btn btn-primary" onClick={backupNow}>Сохранить копию</button>
          <button type="button" class="btn btn-ghost" onClick={() => fileRef.current?.click()}>Восстановить</button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          class="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const input = e.target as HTMLInputElement;
            void pickFile(input.files?.[0]);
            input.value = '';
          }}
        />
      </section>

      {pending && (
        <Sheet
          title="Заменить все данные копией?"
          subtitle={
            'Копия от ' +
            (pending.savedAt ? new Date(pending.savedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : 'неизвестной даты') +
            ': записей ' + pending.data.appointments.length + ', услуг ' + pending.data.services.length + (Object.keys(pending.images).length ? ', снимков ' + Object.keys(pending.images).length : '') + '.'
          }
          confirmLabel="Да, заменить"
          onClose={() => setPending(null)}
          onConfirm={async () => {
            try {
              await importImages(pending.images);
            } catch {
              showToast('Не получилось восстановить снимки');
              return;
            }
            replaceAll(pending.data);
            setPending(null);
            showToast('Данные восстановлены из копии');
          }}
        >
          <p class="warn-text">Всё, что сейчас на телефоне, заменится данными из копии.</p>
        </Sheet>
      )}
    </div>
  );
}
