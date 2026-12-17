// Экран «День»: сколько чистыми, записи на день и действия с ними.

import { useMemo, useState } from 'preact/hooks';
import { addDays, day, debt, isShift, paid, rub } from '../calc/calc';
import type { AppData, Appointment } from '../calc/types';
import {
  acceptVisit,
  addAppointment,
  cancelVisit,
  confirmVisit,
  deleteAppointment,
  editAppointment,
  findOverlap,
  moveVisit,
  reminderText,
  reopenVisit,
  toggleShift,
  whatsappUrl,
} from '../app/actions';
import { dayDate, goToPatient, goToPlan, tab, visitDraft } from '../app/nav';
import { patientOfAppointment, patients, setPatientInfo } from '../app/patients';
import { AllergyField, AllergyStar, type AllergyValue } from '../ui/AllergyField';
import { ClashSheet } from '../ui/ClashSheet';
import { MaterialsSheet, monthToClose, monthWord } from '../ui/MaterialsSheet';
import { DatePickerSheet } from '../ui/DatePickerSheet';
import { daysInMonth, shiftMonth } from '../app/month';
import { planOfAppointment } from '../app/plans';
import { dayTitle, longDate, shortDate, todayIso, weekdayShort, whenPhrase } from '../app/dates';
import { commit, data, replaceAll, showToast } from '../app/store';
import { demoData } from '../dev/demo';
import { IconChat, IconDown, IconLeft, IconPlus, IconRight } from '../ui/icons';
import { MoneyInput } from '../ui/MoneyInput';
import { Sheet } from '../ui/Sheet';

/** Выбранный день. Хранится вне экрана, чтобы не сбрасываться при переходе по вкладкам. */
const currentDate = dayDate;

type SheetState =
  | { kind: 'accept' | 'confirm' | 'move' | 'edit' | 'delete'; id: string }
  | { kind: 'new' }
  | null;

const STATUS: Record<Appointment['status'], string> = {
  wait: 'Ждёт подтверждения',
  ok: 'Подтвердил визит',
  done: 'Принят',
  no: 'Отменил визит',
};

const serviceName = (d: AppData, id: string) => d.services.find((s) => s.id === id)?.name ?? 'Услуга удалена';

export function DayScreen() {
  const d = data.value!;
  const date = currentDate.value;
  const today = todayIso();
  const [heroOpen, setHeroOpen] = useState(false);
  // «Записать» из карточки пациента: сразу открыть новую запись с его именем и телефоном.
  const [draft] = useState(() => {
    const v = visitDraft.value;
    visitDraft.value = null;
    return v;
  });
  const [sheet, setSheet] = useState<SheetState>(draft && d.services.length ? { kind: 'new' } : null);

  const r = day(d, date);
  const list = d.appointments.filter((a) => a.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const active = list.filter((a) => a.status !== 'no');
  const open = list.filter((a) => a.status === 'wait' || a.status === 'ok');
  const nextId = date === today ? open[0]?.id : undefined;
  const shift = isShift(d, date);
  const find = (id: string) => d.appointments.find((a) => a.id === id);
  const [matOpen, setMatOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const closeMonth = date === today ? monthToClose(d.shifts, d.monthMaterials, today, daysInMonth(today.slice(0, 7)), shiftMonth(today.slice(0, 7), -1)) : null;
  // Пациент каждой записи дня — для звёздочки аллергии и ссылки на карточку.
  const people = useMemo(() => {
    const m = new Map<string, ReturnType<typeof patients>[number]>();
    for (const p of patients(d, today)) for (const v of p.visits) if (v.date === date) m.set(v.id, p);
    return m;
  }, [d, date, today]);
  const close = () => setSheet(null);

  async function remind(a: Appointment) {
    const text = reminderText(a, whenPhrase(a.date, today));
    const url = whatsappUrl(a.phone, text);
    if (url) {
      window.open(url, '_blank', 'noopener');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Номера нет. Текст скопирован — отправьте его в мессенджере.');
    } catch {
      showToast('Номера нет. Добавьте телефон в записи.');
    }
  }

  const sel = sheet && sheet.kind !== 'new' ? find(sheet.id) : undefined;

  return (
    <div class="screen">
      <div class="daybar">
        <button type="button" class="icon-btn" aria-label="Предыдущий день" onClick={() => (currentDate.value = addDays(date, -1))}>
          <IconLeft />
        </button>
        <button type="button" class="date-btn" aria-label={'Выбрать день в календаре. Сейчас: ' + longDate(date)} onClick={() => setPicking(true)}>
          <h1>
            {dayTitle(date, today)}
            <IconDown />
          </h1>
          <span class="daybar-sub" style={{ display: 'block' }}>
            {longDate(date)}{date.slice(0, 4) !== today.slice(0, 4) ? ' ' + date.slice(0, 4) : ''} · {shift ? 'смена' : 'нет смены'}
          </span>
        </button>
        <button type="button" class="icon-btn" aria-label="Следующий день" onClick={() => (currentDate.value = addDays(date, 1))}>
          <IconRight />
        </button>
      </div>

      <section class="hero hero-day" aria-label="Итог дня">
        <button type="button" class="hero-btn" aria-expanded={heroOpen} aria-label={(heroOpen ? 'Свернуть' : 'Подробнее') + ': итог дня ' + rub(r.net)} onClick={() => setHeroOpen(!heroOpen)}>
          <span class="hero-label">
            Итог дня
            {open.length > 0 && <small>на сейчас</small>}
          </span>
          <span class="hero-sum num">{rub(r.net)}</span>
          <IconDown />
        </button>
        {heroOpen && (
          <div class="hero-more">
            <div class="rows">
              <div><span>Получено</span><b>{rub(r.received)}</b></div>
              <div><span>Материалы и лаборатория</span><b style={{ fontWeight: 500, opacity: 0.75 }}>в итоге месяца</b></div>
              {shift ? (
                <>
                  <div><span>Ассистент</span><b>{rub(-r.assistant)}</b></div>
                  <div><span>Аренда, 1 из {d.settings.rentShifts} смен</span><b>{rub(-r.rent)}</b></div>
                  {r.other > 0 && <div><span>Прочие расходы</span><b>{rub(-r.other)}</b></div>}
                </>
              ) : (
                <div><span>Аренда и ассистент</span><b>не в этот день</b></div>
              )}
            </div>
            {open.length > 0 && (
              <div class="pill"><span>Если примете всех</span><b class="num">{rub(r.ifAllAccepted)}</b></div>
            )}
            {r.debts > 0 && (
              <div class="pill"><span>Пациенты остались должны</span><b class="num">{rub(r.debts)}</b></div>
            )}
          </div>
        )}
      </section>

      {closeMonth && (
        <div class="notice notice-warn">
          <span>
            Конец месяца: внесите материалы и лабораторию за {monthWord(closeMonth)} — тогда «Итоги» покажут, сколько вы заработали за месяц.
          </span>
          <button type="button" class="btn btn-ghost" onClick={() => setMatOpen(true)}>
            Внести за {monthWord(closeMonth)}
          </button>
        </div>
      )}
      {picking && (
        <DatePickerSheet
          d={d}
          value={date}
          today={today}
          onClose={() => setPicking(false)}
          onPick={(nd) => {
            currentDate.value = nd;
            setPicking(false);
          }}
        />
      )}
      {matOpen && closeMonth && <MaterialsSheet month={closeMonth} onClose={() => setMatOpen(false)} />}

      {!shift && active.length > 0 && (
        <div class="notice notice-warn">
          <span>Этот день не отмечен сменой, поэтому аренда и ассистент не вычитаются.</span>
          <button type="button" class="btn btn-ghost" onClick={() => commit(toggleShift(d, date), 'День отмечен сменой')}>
            Отметить сменой
          </button>
        </div>
      )}

      {/* Две длинные кнопки во всю ширину: «Мои пациенты» золотая, как на сайте врача, «Записать» зелёная (решил владелец 17.12.2026). */}
      <div class="day-acts">
        <button type="button" class="btn btn-gold" onClick={() => goToPatient(null)}>
          Мои пациенты
        </button>
        {d.services.length > 0 && (
          <button type="button" class="btn btn-green" onClick={() => setSheet({ kind: 'new' })}>
            <IconPlus />
            Записать
          </button>
        )}
      </div>
      <div class="section-head">
        <h2>Записи: {active.length}</h2>
      </div>

      {d.services.length === 0 ? (
        <div class="notice">
          <span>Чтобы записывать пациентов, сначала добавьте услуги: цену и время.</span>
          <button type="button" class="btn btn-primary" onClick={() => (tab.value = 'services')}>Перейти к услугам</button>
        </div>
      ) : (
        <div class="list">
          {import.meta.env.DEV && d.appointments.length === 0 && (
            <button type="button" class="btn btn-ghost" onClick={() => replaceAll(demoData(today))}>
              Заполнить примером (только для разработки)
            </button>
          )}
          {list.length === 0 && <p class="empty">На этот день записей нет.</p>}
          {list.map((a) => (
            <AppointmentCard
              key={a.id}
              a={a}
              service={serviceName(d, a.serviceId)}
              plan={planOfAppointment(d, a)}
              isNext={a.id === nextId}
              onOpen={() => setSheet({ kind: 'edit', id: a.id })}
              onAccept={() => setSheet({ kind: 'accept', id: a.id })}
              onConfirm={() => setSheet({ kind: 'confirm', id: a.id })}
              onMove={() => setSheet({ kind: 'move', id: a.id })}
              onRemind={() => remind(a)}
              allergic={people.get(a.id)?.info.allergy === true}
              onDelete={() => setSheet({ kind: 'delete', id: a.id })}
              onPatient={() => goToPatient(people.get(a.id)?.key ?? null)}
            />
          ))}
        </div>
      )}

      {sheet?.kind === 'accept' && sel && (
        <AcceptSheet
          a={sel}
          service={serviceName(d, sel.serviceId)}
          today={today}
          onClose={close}
          onDone={(input) => {
            commit(acceptVisit(d, sel.id, input).data, sel.patient + ': приём посчитан', false);
            close();
          }}
        />
      )}
      {sheet?.kind === 'confirm' && sel && (
        <Sheet
          title={sel.patient + ': визит подтверждён?'}
          subtitle={dayTitle(sel.date, today) + ', ' + sel.time + ' · ' + serviceName(d, sel.serviceId)}
          confirmLabel="Да, подтверждён"
          onClose={close}
          onConfirm={() => {
            commit(confirmVisit(d, sel.id), sel.patient + ': визит подтверждён', false);
            close();
          }}
        />
      )}
      {sheet?.kind === 'delete' && sel && (
        <Sheet
          title={'Удалить запись: ' + sel.patient + '?'}
          subtitle={dayTitle(sel.date, today) + ', ' + sel.time + ' · ' + serviceName(d, sel.serviceId)}
          confirmLabel="Да, удалить"
          danger
          onClose={close}
          onConfirm={() => {
            commit(deleteAppointment(d, sel.id), sel.patient + ': запись удалена', false);
            close();
          }}
        >
          <p class="hint">
            Запись исчезнет из календаря, карточки пациента и истории
            {sel.payments.length ? ', а её оплата (' + rub(paid(sel)) + ') — из дохода дня' : ''}
            {planOfAppointment(d, sel) ? '. Этап плана снова станет «не записан»' : ''}. Если пациент просто не пришёл — лучше «Пациент отменил визит» в самой записи.
          </p>
        </Sheet>
      )}
      {sheet?.kind === 'move' && sel && (
        <MoveSheet
          a={sel}
          d={d}
          today={today}
          onClose={close}
          onDone={(nd, nt) => {
            commit(moveVisit(d, sel.id, nd, nt), sel.patient + ': перенесён на ' + shortDate(nd) + ', ' + nt, false);
            currentDate.value = nd;
            close();
          }}
        />
      )}
      {(sheet?.kind === 'new' || (sheet?.kind === 'edit' && sel)) && (
        <AppointmentForm
          d={d}
          a={sel}
          {...(sheet?.kind === 'new' && draft ? { draft } : {})}
          date={date < today ? today : date}
          today={today}
          onClose={close}
          onDelete={sel ? () => setSheet({ kind: 'delete', id: sel.id }) : undefined}
          onSave={(next, message, goTo) => {
            commit(next, message, false);
            if (goTo) currentDate.value = goTo;
            close();
          }}
        />
      )}
    </div>
  );
}

// ---------- Карточка записи ----------

interface CardProps {
  a: Appointment;
  service: string;
  plan: ReturnType<typeof planOfAppointment>;
  isNext: boolean;
  onOpen: () => void;
  onAccept: () => void;
  onConfirm: () => void;
  onMove: () => void;
  onRemind: () => void;
  onPatient: () => void;
  onDelete: () => void;
  allergic: boolean;
}

function AppointmentCard({ a, service, plan, isNext, onOpen, onAccept, onConfirm, onMove, onRemind, onPatient, onDelete, allergic }: CardProps) {
  const isOpen = a.status === 'wait' || a.status === 'ok';
  const cls = ['card', isNext && 'next', a.status === 'done' && 'past', a.status === 'no' && 'cancelled'].filter(Boolean).join(' ');
  let status = STATUS[a.status];
  if (a.status === 'done') {
    const p = paid(a);
    status += p >= a.price ? ' · оплачено ' + rub(p) : ' · оплачено ' + rub(p) + ' из ' + rub(a.price);
  }
  const owed = debt(a);
  return (
    <article class={cls}>
      <time class="card-time">{a.time}</time>
      <div>
        <button type="button" class="card-open" onClick={onOpen} aria-label={'Открыть запись: ' + a.patient + ', ' + a.time}>
          <span class="card-line">
            <b>
              {a.patient}
              {allergic && <AllergyStar />}
            </b>
            <span class="num price">{rub(a.price)}</span>
          </span>
          <span class="card-sub" style={{ display: 'block' }}>
            {service} · {a.minutes} мин{a.comment ? ' · ' + a.comment : ''}
          </span>
          <span class={'status status-' + a.status} style={{ display: 'block' }}>{status}</span>
        </button>
        <div class="card-links">
          <button type="button" class="plan-link" onClick={onPatient}>
            {allergic ? <span style={{ color: '#d62839' }}>★ Аллергик · </span> : null}Карточка пациента ›
          </button>
          <button type="button" class="card-delete" onClick={onDelete} aria-label={'Удалить запись: ' + a.patient + ', ' + a.time}>
            Удалить
          </button>
        </div>
        {plan && (
          <button type="button" class="plan-link" onClick={() => goToPlan(plan.plan.id)}>
            План: этап {plan.index + 1} из {plan.plan.steps.length} ›
          </button>
        )}
        {owed > 0 && <span class="chip-debt">Долг {rub(owed)}</span>}
        {isOpen && (
          <div class="btn-row">
            <button type="button" class="btn btn-primary" onClick={onAccept}>Принял</button>
            {a.status === 'wait' && (
              <button type="button" class="btn" onClick={onConfirm}>Подтвердил</button>
            )}
            {a.status === 'wait' && (
              <button type="button" class="btn btn-wa" onClick={onRemind}>
                <IconChat />
                Напомнить
              </button>
            )}
            <button type="button" class="btn" onClick={onMove}>Перенести</button>
          </div>
        )}
      </div>
    </article>
  );
}

// ---------- Окно «Принял» ----------

function AcceptSheet({
  a,
  service,
  today,
  onClose,
  onDone,
}: {
  a: Appointment;
  service: string;
  today: string;
  onClose: () => void;
  onDone: (input: { paid: number; cost: number; next?: { date: string; time: string } }) => void;
}) {
  const [pay, setPay] = useState(a.price);

  const [nextDate, setNextDate] = useState('');
  const [nextTime, setNextTime] = useState(a.time);
  const owed = Math.max(0, a.price - pay);
  return (
    <Sheet
      title={a.patient + ': приём закончен?'}
      subtitle={dayTitle(a.date, today) + ', ' + a.time + ' · ' + service}
      confirmLabel="Да, принял"
      onClose={onClose}
      onConfirm={() => onDone({ paid: pay, cost: a.cost, ...(nextDate ? { next: { date: nextDate, time: nextTime } } : {}) })}
    >
      <MoneyInput id="acc-pay" label="Пациент заплатил" value={pay} onInput={setPay} />
      <p class="hint">Цена {rub(a.price)}. Если заплатил меньше, остаток станет долгом.</p>
      <div class="grid2">
        <label class="field" for="acc-next">
          Следующий визит
          <input id="acc-next" type="date" min={today} value={nextDate} onInput={(e) => setNextDate((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field" for="acc-next-time">
          Время
          <input id="acc-next-time" type="time" step={300} value={nextTime} onInput={(e) => setNextTime((e.target as HTMLInputElement).value)} />
        </label>
      </div>
      <div class="pill" style={{ background: 'var(--gum)', marginTop: 0 }}>
        <span>К чистым за день</span>
        <b class="num">{'+' + rub(pay)}</b>
      </div>
      {owed > 0 && <p class="warn-text">Долг пациента: {rub(owed)}</p>}
    </Sheet>
  );
}

// ---------- Окно «Перенести» ----------

function MoveSheet({
  a,
  d,
  today,
  onClose,
  onDone,
}: {
  a: Appointment;
  d: AppData;
  today: string;
  onClose: () => void;
  onDone: (date: string, time: string) => void;
}) {
  const [nd, setNd] = useState(a.date);
  const [nt, setNt] = useState(a.time);
  const clash = nd && nt ? findOverlap(d, nd, nt, a.minutes, a.id) : undefined;
  const same = nd === a.date && nt === a.time;
  const [askClash, setAskClash] = useState(false);
  return (
    <>
    <Sheet
      title={'Перенести визит: ' + a.patient + '?'}
      subtitle={'Сейчас: ' + dayTitle(a.date, today).toLowerCase() + ', ' + a.time}
      confirmLabel="Перенести"
      confirmDisabled={!nd || !nt || same}
      onClose={onClose}
      onConfirm={() => (clash ? setAskClash(true) : onDone(nd, nt))}
    >
      <div class="grid2">
        <label class="field" for="mv-date">
          Новая дата
          <input id="mv-date" type="date" required value={nd} onInput={(e) => setNd((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field" for="mv-time">
          Время
          <input id="mv-time" type="time" step={300} required value={nt} onInput={(e) => setNt((e.target as HTMLInputElement).value)} />
        </label>
      </div>
      {nd && <p class="hint">{weekdayShort(nd)}: {isShift(d, nd) ? 'есть смена' : 'смены нет'}. После переноса визит снова ждёт подтверждения.</p>}
      {clash && <p class="warn-text">Время пересекается: {clash.patient}, {clash.time}</p>}
    </Sheet>
    {askClash && clash && <ClashSheet clash={clash} who={a.patient} when={shortDate(nd) + ', ' + nt} yes="Да, перенести" onClose={() => setAskClash(false)} onYes={() => onDone(nd, nt)} />}
    </>
  );
}

// ---------- Новая запись и изменение записи ----------

function AppointmentForm({
  d,
  a,
  draft,
  onDelete,
  date,
  today,
  onClose,
  onSave,
}: {
  d: AppData;
  a?: Appointment | undefined;
  draft?: { patient: string; phone?: string };
  date: string;
  today: string;
  onClose: () => void;
  onDelete?: (() => void) | undefined;
  onSave: (next: AppData, message: string, goTo?: string) => void;
}) {
  const first = d.services[0]!;
  const [patient, setPatient] = useState(a?.patient ?? draft?.patient ?? '');
  const [phone, setPhone] = useState(a?.phone ?? draft?.phone ?? '');
  const [serviceId, setServiceId] = useState(a?.serviceId ?? first.id);
  const [nd, setNd] = useState(a?.date ?? date);
  const [nt, setNt] = useState(a?.time ?? '10:00');
  const svc = d.services.find((s) => s.id === serviceId);
  const [price, setPrice] = useState(a?.price ?? first.price);
  const [minutes, setMinutes] = useState(a?.minutes ?? first.minutes);
  const [comment, setComment] = useState(a?.comment ?? '');

  const isNew = !a;
  const clash = isNew && nd && nt ? findOverlap(d, nd, nt, minutes) : undefined;
  const canSave = patient.trim().length > 0 && (!isNew || (nd && nt));

  function pickService(id: string) {
    setServiceId(id);
    const s = d.services.find((x) => x.id === id);
    if (s) {
      setPrice(s.price);
      setMinutes(s.minutes);
    }
  }

  // Аллергия: у знакомого пациента подставляется из его карточки, пока врач не нажал переключатель.
  const known = useMemo(() => {
    if (!isNew || !patient.trim()) return undefined;
    const r = addAppointment(d, { patient, phone, serviceId, date: nd || today, time: nt || '10:00' });
    const p = patientOfAppointment(r.data, r.data.appointments.find((x) => x.id === r.id)!, today);
    return p && p.visits.length + p.plans.length > 1 ? p : undefined;
  }, [isNew, patient, phone]);
  const [allergyTouched, setAllergyTouched] = useState<AllergyValue | null>(null);
  // «Пациент отменил визит» и «Вернуть в запланированные» — через «Да, …» (решил владелец 17.12.2026).
  const [ask, setAsk] = useState<'cancel' | 'reopen' | null>(null);
  const [askClash, setAskClash] = useState(false);
  const allergy: AllergyValue = allergyTouched ?? { allergy: known?.info.allergy, allergyNote: known?.info.allergyNote };

  function save() {
    if (isNew) {
      const r = addAppointment(d, { patient, phone, serviceId, date: nd, time: nt, price, minutes, comment });
      let next = r.data;
      if (allergyTouched) {
        const p = patientOfAppointment(next, next.appointments.find((x) => x.id === r.id)!, today);
        if (p) next = setPatientInfo(next, p.key, { ...p.info, allergy: allergyTouched.allergy, allergyNote: allergyTouched.allergyNote });
      }
      onSave(next, patient.trim() + ' записан(а) на ' + shortDate(nd) + ', ' + nt, nd);
    } else {
      onSave(editAppointment(d, a.id, { patient, phone, serviceId, price, minutes, comment }), 'Запись изменена');
    }
  }

  async function copyReminder() {
    if (!a) return;
    const text = reminderText(a, whenPhrase(a.date, today));
    try {
      await navigator.clipboard.writeText(text);
      showToast('Текст напоминания скопирован');
    } catch {
      showToast(text);
    }
  }

  return (
    <>
    <Sheet
      title={isNew ? 'Новая запись' : a.patient}
      {...(a ? { subtitle: dayTitle(a.date, today) + ', ' + a.time + ' · ' + STATUS[a.status].toLowerCase() } : {})}
      confirmLabel={isNew ? 'Записать' : 'Сохранить'}
      confirmDisabled={!canSave}
      focusFirstField={isNew}
      onClose={onClose}
      onConfirm={() => (clash ? setAskClash(true) : save())}
    >
      <label class="field" for="f-patient">
        Пациент
        <input id="f-patient" required autoComplete="off" value={patient} placeholder="Имя и первая буква фамилии" onInput={(e) => setPatient((e.target as HTMLInputElement).value)} />
      </label>
      <label class="field" for="f-phone">
        Телефон для напоминаний
        <input id="f-phone" type="tel" autoComplete="off" value={phone} placeholder="+7" onInput={(e) => setPhone((e.target as HTMLInputElement).value)} />
      </label>
      {isNew && (
        <>
          <AllergyField id="f-allergy" value={allergy} onChange={setAllergyTouched} />
          {known && !allergyTouched && <p class="hint">Пациент уже есть в карточках — аллергия взята оттуда.</p>}
        </>
      )}
      <label class="field" for="f-service">
        Работа
        <select id="f-service" value={serviceId} onChange={(e) => pickService((e.target as HTMLSelectElement).value)}>
          {d.services.map((s) => (
            <option value={s.id}>{s.name}</option>
          ))}
          {!svc && <option value={serviceId}>Услуга удалена</option>}
        </select>
      </label>
      {isNew && (
        <div class="grid2">
          <label class="field" for="f-date">
            Дата
            <input id="f-date" type="date" required value={nd} onInput={(e) => setNd((e.target as HTMLInputElement).value)} />
          </label>
          <label class="field" for="f-time">
            Время
            <input id="f-time" type="time" step={300} required value={nt} onInput={(e) => setNt((e.target as HTMLInputElement).value)} />
          </label>
        </div>
      )}
      <div class="grid2">
        <MoneyInput id="f-price" label="Цена" value={price} onInput={setPrice} />
        <label class="field" for="f-min">
          Минут
          <input id="f-min" type="text" inputMode="numeric" value={String(minutes)} onInput={(e) => setMinutes(Math.max(5, Number((e.target as HTMLInputElement).value.replace(/\D/g, '')) || 0))} />
        </label>
      </div>
      <label class="field" for="f-comment">
        Комментарий
        <input id="f-comment" autoComplete="off" value={comment} placeholder="Например: боится уколов" onInput={(e) => setComment((e.target as HTMLInputElement).value)} />
      </label>
      {isNew && nd && !isShift(d, nd) && <p class="hint">{weekdayShort(nd)}: смены нет. Отметить её можно потом во вкладке «Смены».</p>}
      {clash && <p class="warn-text">Время пересекается: {clash.patient}, {clash.time}</p>}
      {a && (a.status === 'wait' || a.status === 'ok') && (
        <>
          <button type="button" class="btn btn-ghost" onClick={copyReminder}>Скопировать текст напоминания</button>
          <button type="button" class="link-danger" onClick={() => setAsk('cancel')}>
            Пациент отменил визит
          </button>
        </>
      )}
      {a && (a.status === 'done' || a.status === 'no') && (
        <button type="button" class="btn btn-ghost" onClick={() => setAsk('reopen')}>
          Вернуть в запланированные
        </button>
      )}
      {onDelete && (
        <button type="button" class="link-danger" onClick={onDelete}>
          Удалить запись
        </button>
      )}
    </Sheet>
    {askClash && clash && <ClashSheet clash={clash} who={patient} when={shortDate(nd) + ', ' + nt} yes="Да, записать" onClose={() => setAskClash(false)} onYes={save} />}
    {a && ask && (
      <Sheet
        title={ask === 'cancel' ? a.patient + ': отменил визит?' : a.patient + ': вернуть в запланированные?'}
        subtitle={dayTitle(a.date, today) + ', ' + a.time + ' · ' + serviceName(d, a.serviceId)}
        confirmLabel={ask === 'cancel' ? 'Да, отменил' : 'Да, вернуть'}
        danger={ask === 'cancel'}
        onClose={() => setAsk(null)}
        onConfirm={() => {
          if (ask === 'cancel') onSave(cancelVisit(d, a.id), a.patient + ': визит отменён');
          else onSave(reopenVisit(d, a.id), a.patient + ': снова в планах');
        }}
      >
        {ask === 'reopen' && a.status === 'done' && <p class="hint">Приём снова станет «ждёт»; полученная оплата останется в доходе того дня.</p>}
      </Sheet>
    )}
    </>
  );
}
