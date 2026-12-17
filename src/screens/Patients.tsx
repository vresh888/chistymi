// Пациенты: список и карточка с историей лечения и планом. Открывается кнопкой «Пациенты» на экране «День».
// Карточки собираются из записей и планов (см. src/app/patients.ts) — отдельно ничего вводить не нужно.

import { useState } from 'preact/hooks';
import { rub } from '../calc/calc';
import type { AppData, Appointment } from '../calc/types';
import { normalizePhone } from '../app/actions';
import { dayTitle, shortDate, todayIso } from '../app/dates';
import { goToDay, goToPatient, goToPlan, openPatientKey, planDraft, tab, visitDraft } from '../app/nav';
import { deletePatient, editPatient, findPatient, matchesQuery, type Patient, patients, setPatientInfo, splitName } from '../app/patients';
import { AllergyField, AllergyStar, type AllergyValue } from '../ui/AllergyField';
import { planOfAppointment, planSummary, stepState } from '../app/plans';
import { commit, data } from '../app/store';
import { IconLeft } from '../ui/icons';
import { Sheet } from '../ui/Sheet';
import { XraySection } from '../ui/Xrays';

type Filter = 'all' | 'plan' | 'debt';

const serviceName = (d: AppData, id: string) => d.services.find((s) => s.id === id)?.name ?? 'Услуга удалена';

export function PatientsScreen() {
  const d = data.value!;
  const today = todayIso();
  const key = openPatientKey.value;
  const p = key ? findPatient(d, key, today) : undefined;
  return p ? <PatientCard d={d} p={p} today={today} /> : <PatientList d={d} today={today} />;
}

// ---------- Список ----------

function PatientList({ d, today }: { d: AppData; today: string }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const all = patients(d, today);
  const withPlan = all.filter((p) => p.plans.length > 0);
  const withDebt = all.filter((p) => p.debt > 0);
  const base = filter === 'plan' ? withPlan : filter === 'debt' ? withDebt : all;
  const list = base.filter((p) => matchesQuery(p, query));

  return (
    <div class="screen">
      <div class="daybar" style={{ justifyContent: 'flex-start', gap: 10 }}>
        <button type="button" class="icon-btn" aria-label="Назад к записям" onClick={() => (tab.value = 'day')}>
          <IconLeft />
        </button>
        <h1>Пациенты</h1>
      </div>

      <label class="field" for="pt-q">
        <span class="visually-hidden">Поиск</span>
        <input id="pt-q" type="search" autoComplete="off" placeholder="Фамилия, имя или телефон" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
      </label>

      <div class="stage-chips" style={{ margin: '10px 0' }} role="tablist" aria-label="Показать">
        {(
          [
            ['all', 'Все', all.length],
            ['plan', 'С планом', withPlan.length],
            ['debt', 'Долги', withDebt.length],
          ] as const
        ).map(([id, label, n]) => (
          <button type="button" role="tab" aria-selected={filter === id} class={'pchip stage-chip' + (filter === id ? ' on' : '')} onClick={() => setFilter(id)}>
            {label} {n}
          </button>
        ))}
      </div>

      {all.length === 0 && <div class="empty">Пациентов пока нет. Карточка появится сама, когда вы запишете пациента на экране «День» или составите план.</div>}
      {all.length > 0 && list.length === 0 && <p class="empty">Никого не нашлось.</p>}

      <div class="list">
        {list.map((p) => (
          <button type="button" class="card plan-card" onClick={() => goToPatient(p.key)} aria-label={'Карточка: ' + p.name}>
            <span class="card-line">
              <b>{p.name}{p.info.allergy && <AllergyStar />}</b>
              <span class="card-sub nowrap">{p.phone ?? 'без телефона'}</span>
            </span>
            <span class="card-sub" style={{ display: 'block' }}>
              {p.last ? 'Последний визит: ' + shortDate(p.last.date) + ' · визитов ' + p.done : p.next ? 'Первый визит впереди' : 'Визитов пока не было'}
            </span>
            <PatientTags d={d} p={p} today={today} />
          </button>
        ))}
      </div>
    </div>
  );
}

function PatientTags({ d, p, today }: { d: AppData; p: Patient; today: string }) {
  const plan = p.plans[0];
  const sum = plan ? planSummary(d, plan) : undefined;
  if (!p.next && !sum && p.debt <= 0) return null;
  return (
    <span class="tags">
      {p.next && <span class="pchip pchip-next">{dayTitle(p.next.date, today) === 'Сегодня' ? 'сегодня' : shortDate(p.next.date)}, {p.next.time}</span>}
      {sum && sum.steps > 0 && <span class="pchip pchip-plan">{sum.complete ? 'план завершён' : 'план: сделано ' + sum.done + ' из ' + sum.steps}</span>}
      {sum && sum.steps === 0 && <span class="pchip pchip-plan">план без этапов</span>}
      {p.debt > 0 && <span class="pchip pchip-none">долг {rub(p.debt)}</span>}
    </span>
  );
}

// ---------- Карточка ----------

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

function PatientCard({ d, p, today }: { d: AppData; p: Patient; today: string }) {
  const [editing, setEditing] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const tel = normalizePhone(p.phone);

  function newVisit() {
    visitDraft.value = { patient: p.visits[0]?.patient ?? p.plans[0]?.patient ?? p.name, ...(p.phone ? { phone: p.phone } : {}) };
    goToDay(today);
  }

  function newPlan() {
    const n = splitName(p.name);
    planDraft.value = { ...n, phone: p.phone ?? '' };
    goToPlan('');
  }

  return (
    <div class="screen">
      <div class="daybar" style={{ justifyContent: 'space-between' }}>
        <button type="button" class="icon-btn" aria-label="Все пациенты" onClick={() => (openPatientKey.value = null)}>
          <IconLeft />
        </button>
        <h1 style={{ fontSize: 20, flex: 1, textAlign: 'left', paddingLeft: 8 }}>Карточка</h1>
        <button type="button" class="btn" onClick={() => setEditing(true)}>
          Изменить
        </button>
      </div>

      <div class="pt-head">
        <span class="pt-ava" aria-hidden="true">
          {initials(p.name)}
        </span>
        <div style={{ minWidth: 0 }}>
          <h2 class="pt-name">{p.name}{p.info.allergy && <AllergyStar />}</h2>
          <div class="card-sub">
            {p.phone ?? 'без телефона'}
            {p.since ? ' · с ' + shortDate(p.since) : ''}
          </div>
        </div>
      </div>

      {p.info.allergy && (
        <div class="allergy-alert" role="alert">
          <AllergyStar />
          <div>
            <b>Аллергик</b>
            {p.info.allergyNote ? 'Аллергия: ' + p.info.allergyNote : 'На что — не указано. Уточните перед анестезией и назначениями.'}
          </div>
        </div>
      )}

      <div class="pt-acts">
        {tel ? (
          <a class="btn" href={'tel:+' + tel}>
            Позвонить
          </a>
        ) : (
          <span class="btn" aria-disabled="true" style={{ opacity: 0.45 }}>
            Позвонить
          </span>
        )}
        {tel ? (
          <a class="btn btn-wa" href={'https://wa.me/' + tel} target="_blank" rel="noopener">
            WhatsApp
          </a>
        ) : (
          <span class="btn btn-wa" aria-disabled="true" style={{ opacity: 0.45 }}>
            WhatsApp
          </span>
        )}
        <button type="button" class="btn btn-primary" onClick={newVisit}>
          Записать
        </button>
      </div>

      <div class="pt-stats">
        <div>
          <span>Визитов</span>
          <b>{p.done}</b>
        </div>
        <div>
          <span>Оплачено</span>
          <b class="num">{rub(p.paid)}</b>
        </div>
        <div>
          <span>Долг</span>
          <b class="num" style={p.debt > 0 ? { color: 'var(--warn)' } : undefined}>
            {rub(p.debt)}
          </b>
        </div>
      </div>

      <section class="card" style={{ display: 'block', marginBottom: 10 }} aria-label="Примечание">
        <div class="card-line" style={{ marginBottom: 6 }}>
          <b>Примечание</b>
          <button type="button" class="link-btn" onClick={() => setNoteOpen(true)}>
            {p.info.note ? 'Изменить' : '+ Добавить'}
          </button>
        </div>
        <button type="button" class={'pt-note' + (p.info.note ? '' : ' pt-note-empty')} onClick={() => setNoteOpen(true)}>
          {p.info.note || 'Например: боится уколов, сильный рвотный рефлекс, звонить после 18:00.'}
        </button>
        {p.info.allergy === undefined && <p class="hint" style={{ marginTop: 8 }}>Аллергия не указана — отметьте в «Изменить».</p>}
        {p.info.allergy === false && <p class="hint" style={{ marginTop: 8 }}>Аллергии нет.</p>}
      </section>

      <XraySection d={d} p={p} today={today} />

      {p.next && (
        <button type="button" class="card plan-card" style={{ marginBottom: 10 }} onClick={() => goToDay(p.next!.date)}>
          <span class="card-sub" style={{ display: 'block' }}>
            Следующий визит
          </span>
          <span class="card-line">
            <b>
              {dayTitle(p.next.date, today)}, {p.next.time}
            </b>
            <span aria-hidden="true">›</span>
          </span>
          <span class="card-sub" style={{ display: 'block' }}>
            {serviceName(d, p.next.serviceId)}
            {planOfAppointment(d, p.next) ? ' · этап ' + (planOfAppointment(d, p.next)!.index + 1) + ' плана' : ''}
          </span>
        </button>
      )}

      {p.plans.map((plan) => {
        const sum = planSummary(d, plan);
        return (
          <section class="pt-plan" aria-label="План лечения">
            <div class="card-line">
              <b class="pt-plan-title">План лечения</b>
              <button type="button" class="link-btn" onClick={() => goToPlan(plan.id)}>
                Открыть ›
              </button>
            </div>
            {sum.steps === 0 ? (
              <p class="hint">Этапов пока нет.</p>
            ) : (
              <>
                <span class="meter thin" style={{ display: 'block', margin: '8px 0', background: 'rgba(255,255,255,.8)' }}>
                  <i style={{ width: (sum.done / sum.steps) * 100 + '%' }} />
                </span>
                <div class="card-line" style={{ fontSize: 14 }}>
                  <span>
                    Сделано {sum.done} из {sum.steps}
                  </span>
                  <b class="num">{sum.complete && sum.remaining === 0 ? 'завершён' : 'осталось ' + rub(sum.remaining)}</b>
                </div>
                <div class="tags">
                  {plan.steps
                    .filter((s) => s.items.length > 0)
                    .map((s) => {
                      const i = plan.steps.indexOf(s) + 1;
                      const st = stepState(d, s.id);
                      return st.kind === 'done' ? (
                        <span class="pchip pchip-done">✓ {i}</span>
                      ) : st.kind === 'booked' ? (
                        <span class="pchip pchip-next">
                          {i} · {shortDate(st.a.date)}
                        </span>
                      ) : (
                        <span class="pchip">{i} · не записан</span>
                      );
                    })}
                </div>
              </>
            )}
          </section>
        );
      })}
      {p.plans.length === 0 && (
        <button type="button" class="btn btn-ghost btn-wide" style={{ marginBottom: 10 }} onClick={newPlan}>
          Составить план лечения
        </button>
      )}

      <h2 class="pt-h">История{p.visits.length ? ' · ' + p.visits.length : ''}</h2>
      {p.visits.length === 0 ? (
        <p class="empty">Визитов пока не было.</p>
      ) : (
        <div class="card" style={{ display: 'block', padding: '2px 16px' }}>
          {p.visits.map((a) => (
            <HistoryRow d={d} a={a} today={today} />
          ))}
        </div>
      )}

      <button type="button" class="link-danger" style={{ display: 'block', margin: '18px auto 6px' }} onClick={() => setDeleting(true)}>
        Удалить карточку
      </button>

      {deleting && (
        <Sheet
          title={'Удалить карточку ' + p.name + '?'}
          confirmLabel="Да, удалить"
          danger
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            const next = deletePatient(d, p.key, today);
            setDeleting(false);
            openPatientKey.value = null;
            commit(next, 'Карточка удалена');
          }}
        >
          <p class="hint">Вместе с карточкой удалится всё, что о ней известно:</p>
          <ul class="del-list">
            <li>записи: {p.visits.length}{p.next ? ', в том числе будущая' : ''}</li>
            {p.paid > 0 && <li>оплаты {rub(p.paid)}: они уйдут из «Чистыми» и «Итогов» тех дней</li>}
            {p.plans.length > 0 && <li>план лечения</li>}
            {(p.info.xrays?.length ?? 0) > 0 && <li>снимки: {p.info.xrays!.length}</li>}
            {(p.info.note || p.info.allergy !== undefined) && <li>примечание и отметка об аллергии</li>}
          </ul>
          <p class="hint">Несколько секунд можно будет вернуть кнопкой «Отменить».</p>
        </Sheet>
      )}
      {noteOpen && (
        <NoteSheet
          note={p.info.note ?? ''}
          onClose={() => setNoteOpen(false)}
          onSave={(note) => {
            commit(setPatientInfo(d, p.key, { ...p.info, note }), note.trim() ? 'Примечание сохранено' : 'Примечание удалено');
            setNoteOpen(false);
          }}
        />
      )}
      {editing && (
        <EditPatientSheet
          p={p}
          onClose={() => setEditing(false)}
          onSave={(name, phone, allergy) => {
            const r = editPatient(d, p.key, { name, phone }, today);
            const info = findPatient(r.data, r.key, today)?.info ?? {};
            commit(setPatientInfo(r.data, r.key, { ...info, allergy: allergy.allergy, allergyNote: allergy.allergyNote }), 'Данные пациента сохранены');
            openPatientKey.value = r.key;
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

function HistoryRow({ d, a, today }: { d: AppData; a: Appointment; today: string }) {
  const [y, m, day] = a.date.split('-');
  const pl = planOfAppointment(d, a);
  const paidSum = a.payments.reduce((s, x) => s + x.amount, 0);
  let state: { text: string; color?: string };
  if (a.status === 'no') state = { text: 'отменил(а)' };
  else if (a.status !== 'done') state = { text: a.date >= today ? 'запланирован' : 'не отмечен' };
  else if (paidSum >= a.price) state = { text: 'оплачено', color: 'var(--good)' };
  else state = { text: 'долг ' + rub(a.price - paidSum), color: 'var(--warn)' };
  const notes = [pl ? 'план, этап ' + (pl.index + 1) : '', a.comment ?? ''].filter(Boolean).join(' · ');
  return (
    <button type="button" class={'hist' + (a.status === 'no' ? ' no' : '')} onClick={() => goToDay(a.date)} aria-label={'Открыть день ' + shortDate(a.date)}>
      <span class="hist-d">
        <b>{day}</b>
        {MONTHS[Number(m) - 1]}
        {y !== today.slice(0, 4) ? ' ' + y : ''}
      </span>
      <span>
        {serviceName(d, a.serviceId)}
        {notes && <small>{notes}</small>}
      </span>
      <span class="hist-r">
        {a.status === 'no' ? '—' : rub(a.price)}
        <small style={state.color ? { color: state.color } : undefined}>{state.text}</small>
      </span>
    </button>
  );
}

function NoteSheet({ note, onClose, onSave }: { note: string; onClose: () => void; onSave: (note: string) => void }) {
  const [text, setText] = useState(note);
  return (
    <Sheet title="Примечание" confirmLabel="Сохранить" focusFirstField onClose={onClose} onConfirm={() => onSave(text)}>
      <label class="field" for="pt-note">
        <span class="visually-hidden">Примечание</span>
        <textarea id="pt-note" rows={6} value={text} placeholder="Что важно помнить об этом пациенте" onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      </label>
    </Sheet>
  );
}

function EditPatientSheet({ p, onClose, onSave }: { p: Patient; onClose: () => void; onSave: (name: string, phone: string, allergy: AllergyValue) => void }) {
  const [allergy, setAllergy] = useState<AllergyValue>({ allergy: p.info.allergy, allergyNote: p.info.allergyNote });
  const [name, setName] = useState(p.visits[0]?.patient ?? p.name);
  const [phone, setPhone] = useState(p.phone ?? '');
  return (
    <Sheet title="Пациент" subtitle={'Поменяется во всех записях пациента (' + p.visits.length + ').'} confirmLabel="Сохранить" confirmDisabled={!name.trim()} onClose={onClose} onConfirm={() => onSave(name, phone, allergy)}>
      <label class="field" for="pe-name">
        Имя в записях
        <input id="pe-name" autoComplete="off" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      </label>
      <label class="field" for="pe-phone">
        Телефон
        <input id="pe-phone" type="tel" autoComplete="off" value={phone} placeholder="+7" onInput={(e) => setPhone((e.target as HTMLInputElement).value)} />
      </label>
      <AllergyField id="pe-allergy" value={allergy} onChange={setAllergy} />
      <p class="hint">
        Если у одного человека оказалось две карточки — укажите в обеих один и тот же телефон, и они соединятся. {p.plans.length ? 'ФИО в плане меняется в самом плане («Изменить» в плане).' : ''}
      </p>
    </Sheet>
  );
}
