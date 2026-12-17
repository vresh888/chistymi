// Вкладка «Планы»: планы лечения, схема зубов, этапы с услугами, запись этапа в календарь и PDF для пациента.

import { useEffect, useMemo, useState } from 'preact/hooks';
import { isShift, rub } from '../calc/calc';
import type { AppData, Appointment, Plan, PlanItem, PlanSection, PlanStep } from '../calc/types';
import { cancelVisit, findOverlap } from '../app/actions';
import { ClashSheet } from '../ui/ClashSheet';
import { shortDate, todayIso, weekdayShort } from '../app/dates';
import { goToDay, goToPatient, openPlanId, planDraft } from '../app/nav';
import { patientOfPlan, setPatientInfo } from '../app/patients';
import { AllergyField, type AllergyValue } from '../ui/AllergyField';
import { pdfFileName, planPdfBlob, sharePdf } from '../app/planPdf';
import {
  addItem,
  addPlan,
  addStep,
  bookStep,
  canBook,
  deleteItem,
  deletePlan,
  deleteStep,
  editItem,
  editPlan,
  isJaw,
  itemTotal,
  moveStep,
  parseTeeth,
  type PatientInput,
  planSummary,
  SECTIONS,
  sectionOf,
  sectionTotals,
  setStepSection,
  sortedPlans,
  stepState,
  stepTotal,
  teethCount,
} from '../app/plans';
import { commit, data, showToast } from '../app/store';
import { markOf, MARK_COLOR, planMarks, sortTeeth } from '../app/teeth';
import { IconLeft, IconPlus } from '../ui/icons';
import { MoneyInput } from '../ui/MoneyInput';
import { Mouth } from '../ui/Mouth';
import { Sheet } from '../ui/Sheet';

/** Только что созданный план: открыть его на первом этапе. */
let openStepOnce: { planId: string; stepId: string } | null = null;

const serviceName = (d: AppData, id: string) => d.services.find((s) => s.id === id)?.name ?? 'Услуга удалена';
const when = (date: string, time: string) => shortDate(date) + ', ' + time;
const zubov = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'зуб' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'зуба' : 'зубов');

export function PlansScreen() {
  const d = data.value!;
  const plan = openPlanId.value ? d.plans.find((p) => p.id === openPlanId.value) : undefined;
  return plan ? <PlanDetail key={plan.id} d={d} plan={plan} /> : <PlanList d={d} />;
}

// ---------- Список планов ----------

function PlanList({ d }: { d: AppData }) {
  // Из карточки пациента: сразу открыть «Новый план» с его ФИО и телефоном.
  const [draft] = useState(() => {
    const v = planDraft.value;
    planDraft.value = null;
    return v;
  });
  const [creating, setCreating] = useState(!!draft);
  const list = sortedPlans(d);
  return (
    <div class="screen">
      <div class="daybar" style={{ paddingLeft: 4 }}>
        <h1>Планы</h1>
        <button type="button" class="btn btn-primary" onClick={() => setCreating(true)}>
          <IconPlus />
          Новый план
        </button>
      </div>

      {list.length === 0 && (
        <div class="empty" style={{ marginTop: 6 }}>
          Планов пока нет. Создайте план пациенту: отметьте зубы на схеме, выберите услуги и разложите их по этапам. Готовый план можно скачать в PDF и отправить пациенту.
        </div>
      )}

      <div class="list">
        {list.map(({ plan, sum }) => (
          <button
            type="button"
            class={'card plan-card' + (sum.complete ? ' done' : '')}
            onClick={() => (openPlanId.value = plan.id)}
            aria-label={'План: ' + plan.patient}
          >
            <span class="card-line">
              <b>{plan.patient}</b>
              {sum.complete ? <span class="pchip pchip-done">завершён</span> : <b class="num nowrap">осталось {rub(sum.remaining)}</b>}
            </span>
            {!sum.complete && (
              <span class="meter thin" style={{ display: 'block', margin: '10px 0 8px' }}>
                <i style={{ width: (sum.steps ? (sum.done / sum.steps) * 100 : 0) + '%' }} />
              </span>
            )}
            <span class="card-line" style={{ alignItems: 'center', marginTop: sum.complete ? 4 : 0 }}>
              <span class="card-sub">{sum.steps === 0 ? 'этапов пока нет' : sum.done + ' из ' + sum.steps + ' этапов'}</span>
              {sum.next && <span class="pchip pchip-next">{when(sum.next.date, sum.next.time)}</span>}
              {sum.needsBooking && <span class="pchip pchip-none">не записан</span>}
            </span>
          </button>
        ))}
      </div>

      {creating && (
        <PatientSheet
          {...(draft ? { initial: draft } : {})}
          onClose={() => setCreating(false)}
          onSave={(input, allergy, section) => {
            const r = addPlan(d, input, todayIso(), section);
            let next = r.data;
            const pt = patientOfPlan(next, next.plans.find((x) => x.id === r.id)!, todayIso());
            if (allergy && pt) next = setPatientInfo(next, pt.key, { ...pt.info, allergy: allergy.allergy, allergyNote: allergy.allergyNote });
            commit(next, 'План создан: ' + r.data.plans.at(-1)!.patient);
            setCreating(false);
            openStepOnce = { planId: r.id, stepId: r.stepId };
            openPlanId.value = r.id;
          }}
        />
      )}
    </div>
  );
}

// ---------- План пациента ----------

type SheetState =
  | { kind: 'patient' }
  | { kind: 'delete' }
  | { kind: 'item'; teeth: string; item?: PlanItem; stepId: string }
  | { kind: 'step'; step: PlanStep }
  | { kind: 'newStep' }
  | { kind: 'book'; step: PlanStep }
  | { kind: 'cancel'; index: number; a: Appointment }
  | { kind: 'pdf'; blob: Blob }
  | null;

function PlanDetail({ d, plan }: { d: AppData; plan: Plan }) {
  const [sheet, setSheet] = useState<SheetState>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [milk, setMilk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeId, setActiveId] = useState<string>(() => {
    if (openStepOnce?.planId === plan.id) {
      const id = openStepOnce.stepId;
      openStepOnce = null;
      return id;
    }
    // Первый этап, который ещё не сделан; иначе последний.
    return (plan.steps.find((s) => stepState(d, s.id).kind !== 'done') ?? plan.steps.at(-1))?.id ?? '';
  });
  const sum = planSummary(d, plan);
  const marks = useMemo(() => planMarks(d, plan), [d, plan]);
  const close = () => setSheet(null);
  const activeIndex = Math.max(0, plan.steps.findIndex((s) => s.id === activeId));
  const active = plan.steps[activeIndex];

  // Этап удалили — делаем активным другой.
  useEffect(() => {
    if (!plan.steps.some((s) => s.id === activeId) && plan.steps[0]) setActiveId(plan.steps.at(-1)!.id);
  }, [plan.steps.length]);

  function newStep(section: PlanSection): string {
    const r = addStep(d, plan.id, section);
    const n = r.data.plans.find((p) => p.id === plan.id)!.steps.findIndex((s) => s.id === r.id) + 1;
    commit(r.data, 'Этап ' + n + ' добавлен ' + SECTIONS.find((x) => x.id === section)!.to);
    setActiveId(r.id);
    return r.id;
  }

  /** Куда добавлять услугу: активный этап; если плана без этапов — новый этап в терапии. */
  function targetStep(): string {
    return active ? active.id : newStep('ther');
  }
  const totals = sectionTotals(plan);

  function toggle(n: number) {
    setSelected((s) => (s.includes(n) ? s.filter((x) => x !== n) : sortTeeth([...s, n])));
  }

  async function makePdf() {
    if (sum.steps === 0) return;
    setBusy(true);
    try {
      const blob = await planPdfBlob(d, plan, todayIso());
      setSheet({ kind: 'pdf', blob });
    } catch (e) {
      showToast('Не получилось собрать PDF: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class={'screen' + (selected.length ? ' with-tray' : '')}>
      <div class="daybar" style={{ justifyContent: 'space-between' }}>
        <button type="button" class="icon-btn" aria-label="Все планы" onClick={() => (openPlanId.value = null)}>
          <IconLeft />
        </button>
        <div style={{ flex: 1, minWidth: 0, textAlign: 'left', paddingLeft: 6 }}>
          <h1 style={{ fontSize: 22 }}>{plan.patient}</h1>
          {plan.phone && <div class="daybar-sub">{plan.phone}</div>}
          <button type="button" class="link-btn" style={{ padding: 0, minHeight: 32 }} onClick={() => goToPatient(patientOfPlan(d, plan, todayIso())?.key ?? null)}>
            Карточка пациента ›
          </button>
        </div>
        <button type="button" class="btn" onClick={() => setSheet({ kind: 'patient' })}>
          Изменить
        </button>
      </div>

      <div class="stage-chips" role="tablist" aria-label="Этапы">
        {plan.steps.map((s, i) => {
          const st = stepState(d, s.id);
          return (
            <button type="button" role="tab" aria-selected={s.id === active?.id} class={'pchip stage-chip' + (s.id === active?.id ? ' on' : '')} onClick={() => setActiveId(s.id)}>
              {st.kind === 'done' ? '✓ ' : ''}Этап {i + 1}
            </button>
          );
        })}
        <button type="button" class="pchip stage-chip add" onClick={() => setSheet({ kind: 'newStep' })}>
          + этап
        </button>
      </div>

      <div class="mouth">
        <Mouth milk={milk} selected={selected} marks={marks} onToggle={toggle} />
      </div>
      <div class="mouth-ctrl">
        <button type="button" class="pchip caps" onClick={() => setSheet({ kind: 'item', teeth: 'весь рот', stepId: targetStep() })}>
          Весь рот
        </button>
        <button
          type="button"
          role="switch"
          class="teeth-switch caps"
          aria-checked={milk}
          aria-label="Молочные зубы"
          onClick={() => {
            setMilk(!milk);
            setSelected([]);
          }}
        >
          <span class={milk ? '' : 'on'}>Постоянные</span>
          <span class="ts-track" aria-hidden="true">
            <i />
          </span>
          <span class={milk ? 'on' : ''}>Молочные</span>
        </button>
      </div>
      <p class="hint" style={{ textAlign: 'center' }}>
        {active ? 'Нажмите на зубы, потом выберите услугу — она добавится в этап ' + (activeIndex + 1) + '.' : 'Нажмите на зубы, потом выберите услугу.'}
      </p>

      {SECTIONS.map((sec) => {
        const t = totals.find((x) => x.id === sec.id);
        if (!t) return null;
        return (
          <section class="plan-sec" aria-label={sec.label}>
            <div class="plan-sec-head">
              <i style={{ background: sec.color }} aria-hidden="true" />
              <span class="plan-sec-name">{sec.label}</span>
              <span class="plan-sec-cnt">
                {t.steps} {t.steps === 1 ? 'этап' : t.steps < 5 ? 'этапа' : 'этапов'}
              </span>
              <b class="num nowrap">{rub(t.total)}</b>
            </div>
            <div class="list">
              {plan.steps.map((s, i) =>
                sectionOf(s) !== sec.id ? null : (
                  <StepCard
                    d={d}
                    step={s}
                    index={i}
                    active={s.id === active?.id}
                    onActivate={() => setActiveId(s.id)}
                    onItem={(item) => setSheet({ kind: 'item', teeth: item.teeth, item, stepId: s.id })}
                    onMenu={() => setSheet({ kind: 'step', step: s })}
                    onBook={() => setSheet({ kind: 'book', step: s })}
                    onCancel={(a) => setSheet({ kind: 'cancel', index: i, a })}
                    onSection={(x) => {
                      if (x === sectionOf(s)) return;
                      commit(setStepSection(d, plan.id, s.id, x), 'Этап перенесён ' + SECTIONS.find((y) => y.id === x)!.to);
                      setActiveId(s.id);
                    }}
                  />
                ),
              )}
              <button type="button" class="plan-sec-add" onClick={() => newStep(sec.id)}>
                + этап {sec.to}
              </button>
            </div>
          </section>
        );
      })}
      {totals.length === 0 && (
        <button type="button" class="plan-sec-add" style={{ marginTop: 14 }} onClick={() => setSheet({ kind: 'newStep' })}>
          + этап
        </button>
      )}

      {sum.steps > 0 && (
        <section class="hero" style={{ padding: '16px 20px', marginTop: 4 }} aria-label="Деньги по плану">
          <div style={{ fontSize: 15, fontWeight: 500 }}>{sum.complete && sum.remaining === 0 ? 'План завершён' : 'Осталось по плану'}</div>
          <div class="hero-sum num" style={{ fontSize: 'clamp(30px, 10vw, 40px)', margin: '4px 0 8px' }}>
            {rub(sum.remaining)}
          </div>
          <div class="rows">
            {totals.length > 1 &&
              totals.map((t) => (
                <div>
                  <span>{t.label}</span>
                  <b>{rub(t.total)}</b>
                </div>
              ))}
            <div>
              <span>Итого по плану</span>
              <b>{rub(sum.total)}</b>
            </div>
            <div>
              <span>Оплачено</span>
              <b>{rub(sum.paid)}</b>
            </div>
          </div>
        </section>
      )}

      <button type="button" class="btn btn-primary btn-wide" style={{ marginTop: 14 }} disabled={busy || sum.steps === 0} onClick={makePdf}>
        {busy ? 'Собираю PDF…' : '⤓ Скачать PDF для пациента'}
      </button>
      {sum.steps === 0 && <p class="hint" style={{ textAlign: 'center' }}>PDF появится, когда в плане будет хотя бы одна услуга.</p>}

      <button type="button" class="btn btn-ghost btn-wide plan-delete" onClick={() => setSheet({ kind: 'delete' })}>
        Удалить план
      </button>

      {selected.length > 0 && (
        <div class="tray" role="region" aria-label="Выбранные зубы">
          <div class="tray-text">
            Выбрано {selected.length} {zubov(selected.length)}
            <b>{selected.join(', ')}</b>
          </div>
          <button type="button" class="tray-clear" onClick={() => setSelected([])} aria-label="Снять выбор">
            ✕
          </button>
          <button type="button" class="btn btn-primary" onClick={() => setSheet({ kind: 'item', teeth: selected.join(', '), stepId: targetStep() })}>
            Услуга →
          </button>
        </div>
      )}

      {sheet?.kind === 'patient' && (
        <PatientSheet
          plan={plan}
          onClose={close}
          onSave={(input) => {
            commit(editPlan(d, plan.id, input), 'Данные пациента сохранены');
            close();
          }}
        />
      )}
      {sheet?.kind === 'delete' && (
        <Sheet
          title={'Удалить план: ' + plan.patient + '?'}
          subtitle="Записи в календаре останутся, только без пометки плана."
          confirmLabel="Да, удалить"
          onClose={close}
          onConfirm={() => {
            commit(deletePlan(d, plan.id), 'План удалён: ' + plan.patient);
            openPlanId.value = null;
          }}
        />
      )}
      {sheet?.kind === 'item' && (
        <ItemSheet
          d={d}
          plan={plan}
          stepId={sheet.stepId}
          teeth={sheet.teeth}
          item={sheet.item}
          onClose={close}
          onSave={(next, message) => {
            commit(next, message);
            setSelected([]);
            close();
          }}
        />
      )}
      {sheet?.kind === 'step' && (
        <StepMenu
          d={d}
          plan={plan}
          step={sheet.step}
          onClose={close}
          onSave={(next, message) => {
            commit(next, message);
            close();
          }}
        />
      )}
      {sheet?.kind === 'newStep' && (
        <Sheet title="Новый этап — в какой раздел?" onClose={close}>
          <div class="sec-pick">
            {SECTIONS.map((x) => (
              <button
                type="button"
                class="sec-opt"
                onClick={() => {
                  newStep(x.id);
                  close();
                }}
              >
                <i style={{ background: x.color }} aria-hidden="true" />
                <b>{x.label}</b>
                <small>{x.hint}</small>
              </button>
            ))}
          </div>
          <p class="hint">Раздел этапа можно поменять потом в меню «⋯» этапа.</p>
        </Sheet>
      )}
      {sheet?.kind === 'cancel' && (
        <Sheet
          title={'Отменить запись этапа ' + (sheet.index + 1) + '?'}
          subtitle={when(sheet.a.date, sheet.a.time) + ' · ' + sheet.a.patient}
          confirmLabel="Да, отменить"
          danger
          onClose={close}
          onConfirm={() => {
            commit(cancelVisit(d, sheet.a.id), 'Запись этапа ' + (sheet.index + 1) + ' отменена', false);
            close();
          }}
        >
          <p class="hint">Этап снова станет «не записан», его можно будет записать на другую дату. В календаре запись останется отменённой.</p>
        </Sheet>
      )}
      {sheet?.kind === 'book' && (
        <BookSheet
          d={d}
          plan={plan}
          step={sheet.step}
          onClose={close}
          onBook={(date, time) => {
            commit(bookStep(d, plan.id, sheet.step.id, date, time).data, plan.patient + ': записан(а) на ' + when(date, time), false);
            close();
          }}
        />
      )}
      {sheet?.kind === 'pdf' && (
        <Sheet
          title="PDF готов"
          subtitle={pdfFileName(plan)}
          confirmLabel="Сохранить или отправить"
          onClose={close}
          onConfirm={async () => {
            try {
              const r = await sharePdf(sheet.blob, pdfFileName(plan));
              if (r !== 'cancelled') close();
            } catch (e) {
              showToast('Не получилось: ' + (e instanceof Error ? e.message : String(e)));
            }
          }}
        >
          <p class="hint">На iPhone откроется меню «Поделиться»: «Сохранить в Файлы», WhatsApp, Telegram или «Напечатать».</p>
        </Sheet>
      )}
    </div>
  );
}

// ---------- Карточка этапа ----------

function StepCard({
  d,
  step,
  index,
  active,
  onActivate,
  onItem,
  onMenu,
  onBook,
  onCancel,
  onSection,
}: {
  d: AppData;
  step: PlanStep;
  onSection: (s: PlanSection) => void;
  index: number;
  active: boolean;
  onActivate: () => void;
  onItem: (i: PlanItem) => void;
  onMenu: () => void;
  onBook: () => void;
  onCancel: (a: Appointment) => void;
}) {
  const st = stepState(d, step.id);
  return (
    <article class={'card stage-card' + (active ? ' active' : '')} onClick={onActivate}>
      <div class="stage-head">
        <span class={'step-num' + (st.kind === 'done' ? ' done' : st.kind === 'booked' ? ' next' : '')} aria-hidden="true">
          {st.kind === 'done' ? '✓' : index + 1}
        </span>
        <b class="stage-title">Этап {index + 1}</b>
        <b class="num nowrap">{rub(stepTotal(step))}</b>
        <button
          type="button"
          class="stage-menu"
          aria-label={'Действия с этапом ' + (index + 1)}
          onClick={(e) => {
            e.stopPropagation();
            onMenu();
          }}
        >
          ⋯
        </button>
      </div>

      {step.items.length === 0 && (
        <>
          <p class="hint" style={{ margin: '8px 0 0' }}>Пусто. {active ? 'Отметьте зубы на схеме и выберите услугу.' : 'Нажмите, чтобы добавлять услуги сюда.'}</p>
          <div class="field" style={{ marginTop: 10, fontSize: 13 }}>
            Раздел этапа
            <SectionSwitch value={sectionOf(step)} onPick={onSection} />
          </div>
        </>
      )}

      {step.items.map((it) => {
        const mark = markOf(serviceName(d, it.serviceId));
        return (
          <button
            type="button"
            class="item-row"
            onClick={(e) => {
              e.stopPropagation();
              onItem(it);
            }}
          >
            <i class={'item-dot' + (mark === 'canal' || mark === 'other' ? ' round' : '')} style={{ background: MARK_COLOR[mark] }} aria-hidden="true" />
            <span class="item-name">
              {serviceName(d, it.serviceId)}
              <small>{it.teeth}</small>
            </span>
            <span class="item-sum">
              {rub(itemTotal(it))}
              {it.qty > 1 && <small>{rub(it.price)} × {it.qty}</small>}
            </span>
          </button>
        );
      })}

      {step.items.length > 0 && (
        <div style={{ marginTop: 10 }}>
          {st.kind === 'done' && <span class="pchip pchip-done">сделано {shortDate(st.a.date)}</span>}
          {st.kind === 'booked' && (
            <>
              <button
                type="button"
                class="btn btn-book booked"
                onClick={(e) => {
                  e.stopPropagation();
                  goToDay(st.a.date);
                }}
              >
                <span>
                  ✓ {st.a.status === 'ok' ? 'Подтверждён' : 'Записан'}: {when(st.a.date, st.a.time)} ›
                </span>
              </button>
              <button
                type="button"
                class="link-danger"
                style={{ display: 'block', margin: '4px auto 0' }}
                onClick={(e) => {
                  e.stopPropagation();
                  onCancel(st.a);
                }}
              >
                Отменить запись этапа
              </button>
            </>
          )}
          {st.kind === 'none' &&
            (canBook(d, step) ? (
              <button
                type="button"
                class="btn btn-book"
                onClick={(e) => {
                  e.stopPropagation();
                  onBook();
                }}
              >
                Записать этап
              </button>
            ) : (
              <span class="hint">Первая услуга этапа удалена из списка услуг — замените её, чтобы записать.</span>
            ))}
        </div>
      )}
    </article>
  );
}

// ---------- Выбор раздела ----------

function SectionSwitch({ value, onPick }: { value: PlanSection; onPick: (s: PlanSection) => void }) {
  return (
    <div class="sec-switch" role="radiogroup" aria-label="Раздел этапа">
      {SECTIONS.map((x) => (
        <button
          type="button"
          role="radio"
          aria-checked={value === x.id}
          class={'pchip' + (value === x.id ? ' on' : '')}
          onClick={(e) => {
            e.stopPropagation();
            onPick(x.id);
          }}
        >
          <i style={{ background: x.color }} aria-hidden="true" />
          {x.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Пациент ----------

function PatientSheet({
  plan,
  initial,
  onClose,
  onSave,
}: {
  plan?: Plan;
  initial?: { lastName: string; firstName: string; middleName: string; phone: string };
  onClose: () => void;
  onSave: (input: PatientInput, allergy?: AllergyValue, section?: PlanSection) => void;
}) {
  const [allergy, setAllergy] = useState<AllergyValue | null>(null);
  const [section, setSection] = useState<PlanSection>('ther');
  const [lastName, setLast] = useState(plan?.lastName ?? initial?.lastName ?? '');
  const [firstName, setFirst] = useState(plan?.firstName ?? initial?.firstName ?? '');
  const [middleName, setMiddle] = useState(plan?.middleName ?? initial?.middleName ?? '');
  const [phone, setPhone] = useState(plan?.phone ?? initial?.phone ?? '');
  const val = (f: (s: string) => void) => (e: Event) => f((e.target as HTMLInputElement).value);
  return (
    <Sheet
      title={plan ? 'Пациент' : 'Новый план лечения'}
      {...(plan ? {} : { subtitle: 'Шаг 1 из 2: пациент. Дальше — зубы.' })}
      confirmLabel={plan ? 'Сохранить' : 'Дальше: зубы →'}
      confirmDisabled={!lastName.trim() && !firstName.trim()}
      focusFirstField={!plan}
      onClose={onClose}
      onConfirm={() => onSave({ lastName, firstName, middleName, phone }, allergy ?? undefined, section)}
    >
      <label class="field" for="pl-last">
        Фамилия
        <input id="pl-last" autoComplete="off" autoCapitalize="words" value={lastName} onInput={val(setLast)} />
      </label>
      <div class="grid2">
        <label class="field" for="pl-first">
          Имя
          <input id="pl-first" autoComplete="off" autoCapitalize="words" value={firstName} onInput={val(setFirst)} />
        </label>
        <label class="field" for="pl-middle">
          Отчество
          <input id="pl-middle" autoComplete="off" autoCapitalize="words" value={middleName} placeholder="необязательно" onInput={val(setMiddle)} />
        </label>
      </div>
      <label class="field" for="pl-phone">
        Телефон для напоминаний
        <input id="pl-phone" type="tel" autoComplete="off" value={phone} placeholder="+7" onInput={val(setPhone)} />
      </label>
      {!plan && <AllergyField id="pl-allergy" value={allergy ?? {}} onChange={setAllergy} />}
      {!plan && (
        <div class="field">
          Первый этап — раздел
          <SectionSwitch value={section} onPick={setSection} />
        </div>
      )}
      <p class="hint">{plan ? 'Имя и телефон поменяются и в будущих записях по этому плану.' : 'Имя нужно для обращения в PDF: «Уважаемый(ая) Марина».'}</p>
    </Sheet>
  );
}

// ---------- Услуга на зубы ----------

function ItemSheet({
  d,
  plan,
  stepId,
  teeth: initialTeeth,
  item,
  onClose,
  onSave,
}: {
  d: AppData;
  plan: Plan;
  stepId: string;
  teeth: string;
  item?: PlanItem | undefined;
  onClose: () => void;
  onSave: (next: AppData, message: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [serviceId, setServiceId] = useState(item?.serviceId ?? '');
  const [teeth, setTeeth] = useState(initialTeeth);
  const [price, setPrice] = useState(item?.price ?? 0);
  const [qty, setQty] = useState(item?.qty ?? teethCount(initialTeeth));
  const [askDelete, setAskDelete] = useState(false);
  const check = parseTeeth(teeth);
  const svc = d.services.find((s) => s.id === serviceId);
  const stepIndex = plan.steps.findIndex((s) => s.id === stepId);
  const q = query.trim().toLowerCase();
  const list = d.services.filter((s) => !q || s.name.toLowerCase().includes(q));

  if (askDelete && item) {
    return (
      <Sheet
        title="Убрать услугу из этапа?"
        subtitle={serviceName(d, item.serviceId) + ' · ' + item.teeth}
        confirmLabel="Да, убрать"
        onClose={() => setAskDelete(false)}
        onConfirm={() => onSave(deleteItem(d, plan.id, stepId, item.id), 'Услуга убрана из этапа')}
      />
    );
  }

  function save() {
    if (!check.ok || !svc) return;
    const input = { serviceId, teeth: check.value, price, qty };
    if (item) onSave(editItem(d, plan.id, stepId, item.id, input), 'Услуга изменена');
    else onSave(addItem(d, plan.id, stepId, input).data, svc.name + ' → этап ' + (stepIndex + 1));
  }

  return (
    <Sheet
      title={item ? 'Услуга в этапе ' + (stepIndex + 1) : isJaw(initialTeeth) ? initialTeeth[0]!.toUpperCase() + initialTeeth.slice(1) : (teethCount(initialTeeth) > 1 ? 'Зубы ' : 'Зуб ') + initialTeeth}
      confirmLabel={item ? 'Сохранить' : 'В этап ' + (stepIndex + 1)}
      confirmDisabled={!check.ok || !svc}
      onClose={onClose}
      onConfirm={save}
    >
      {item && (
        <label class="field" for="it-teeth">
          Зубы
          <input id="it-teeth" autoComplete="off" value={teeth} aria-invalid={!check.ok} onInput={(e) => setTeeth((e.target as HTMLInputElement).value)} />
        </label>
      )}
      {!check.ok && <p class="warn-text">{check.error}</p>}

      {!svc || !item ? (
        <>
          <label class="field" for="it-q">
            Услуга
            <input id="it-q" type="search" autoComplete="off" placeholder="Поиск: кариес, коронка…" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
          </label>
          <div class="svc-pick" role="listbox" aria-label="Услуги">
            {list.length === 0 && <p class="hint">Ничего не нашлось. Новую услугу можно добавить в разделе «Услуги».</p>}
            {list.map((s) => (
              <button
                type="button"
                role="option"
                aria-selected={s.id === serviceId}
                class={'svc-opt' + (s.id === serviceId ? ' on' : '')}
                onClick={() => {
                  setServiceId(s.id);
                  setPrice(s.price);
                }}
              >
                <span>{s.name}</span>
                <span class="nowrap">{rub(s.price)}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div class="field">
          Услуга
          <div class="svc-current">
            <span>{svc.name}</span>
            <button type="button" class="link-btn" onClick={() => setServiceId('')}>
              Другая
            </button>
          </div>
        </div>
      )}

      {svc && (
        <>
          <div class="grid2" style={{ alignItems: 'end' }}>
            <MoneyInput id="it-price" label="Цена за единицу" value={price} onInput={setPrice} />
            <div class="field">
              Количество
              <div class="stepper">
                <button type="button" aria-label="Меньше" disabled={qty <= 1} onClick={() => setQty(Math.max(1, qty - 1))}>
                  −
                </button>
                <b aria-live="polite">{qty}</b>
                <button type="button" aria-label="Больше" onClick={() => setQty(qty + 1)}>
                  +
                </button>
              </div>
            </div>
          </div>
          <div class="calc-row">
            <span>
              {rub(price)} × {qty}
            </span>
            <b class="num">{rub(price * qty)}</b>
          </div>
        </>
      )}
      {item && (
        <button type="button" class="link-danger" onClick={() => setAskDelete(true)}>
          Убрать из этапа
        </button>
      )}
    </Sheet>
  );
}

// ---------- Действия с этапом ----------

function StepMenu({ d, plan, step, onClose, onSave }: { d: AppData; plan: Plan; step: PlanStep; onClose: () => void; onSave: (next: AppData, message: string) => void }) {
  const index = plan.steps.findIndex((s) => s.id === step.id);
  const [askDelete, setAskDelete] = useState(false);
  const booked = stepState(d, step.id).kind !== 'none';
  if (askDelete) {
    return (
      <Sheet
        title={'Удалить этап ' + (index + 1) + '?'}
        subtitle={step.items.length ? 'Услуг в этапе: ' + step.items.length + ', ' + rub(stepTotal(step)) : 'Этап пустой.'}
        confirmLabel="Да, удалить"
        onClose={() => setAskDelete(false)}
        onConfirm={() => onSave(deleteStep(d, plan.id, step.id), 'Этап удалён')}
      >
        {booked && <p class="hint">Запись в календаре останется, только без пометки плана.</p>}
      </Sheet>
    );
  }
  return (
    <Sheet title={'Этап ' + (index + 1)} onClose={onClose}>
      <div class="btn-row">
        <button type="button" class="btn" disabled={index <= 0 || sectionOf(plan.steps[index - 1]!) !== sectionOf(step)} onClick={() => onSave(moveStep(d, plan.id, step.id, -1), 'Этап перемещён выше')}>
          ↑ Раньше
        </button>
        <button type="button" class="btn" disabled={index >= plan.steps.length - 1 || sectionOf(plan.steps[index + 1]!) !== sectionOf(step)} onClick={() => onSave(moveStep(d, plan.id, step.id, 1), 'Этап перемещён ниже')}>
          ↓ Позже
        </button>
      </div>
      <div class="field" style={{ marginTop: 14 }}>
        Раздел
        <SectionSwitch value={sectionOf(step)} onPick={(x) => (x === sectionOf(step) ? onClose() : onSave(setStepSection(d, plan.id, step.id, x), 'Этап перенесён ' + SECTIONS.find((s) => s.id === x)!.to))} />
      </div>
      {booked && <p class="hint">Цена в уже созданной записи не меняется при правке этапа — её можно поправить в самой записи на экране «День».</p>}
      <button type="button" class="link-danger" onClick={() => setAskDelete(true)}>
        Удалить этап
      </button>
    </Sheet>
  );
}

// ---------- Записать этап в календарь ----------

function BookSheet({ d, plan, step, onClose, onBook }: { d: AppData; plan: Plan; step: PlanStep; onClose: () => void; onBook: (date: string, time: string) => void }) {
  const today = todayIso();
  const nextShift = d.shifts.find((s) => s >= today) ?? today;
  const [date, setDate] = useState(nextShift);
  const [time, setTime] = useState('10:00');
  const minutes = step.items.reduce((m, i) => m + (d.services.find((s) => s.id === i.serviceId)?.minutes ?? 0), 0) || 60;
  const index = plan.steps.findIndex((s) => s.id === step.id);
  const clash = date && time ? findOverlap(d, date, time, minutes) : undefined;
  const [askClash, setAskClash] = useState(false);
  return (
    <>
    <Sheet
      title={'Записать этап ' + (index + 1)}
      subtitle={plan.patient + ' · ' + step.items.map((i) => serviceName(d, i.serviceId)).join(', ') + ' · ' + rub(stepTotal(step)) + ' · ' + minutes + ' мин'}
      confirmLabel="Да, записать"
      confirmDisabled={!date || !time}
      onClose={onClose}
      onConfirm={() => (clash ? setAskClash(true) : onBook(date, time))}
    >
      <div class="grid2">
        <label class="field" for="bk-date">
          Дата
          <input id="bk-date" type="date" min={today} value={date} onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
        </label>
        <label class="field" for="bk-time">
          Время
          <input id="bk-time" type="time" step={300} value={time} onInput={(e) => setTime((e.target as HTMLInputElement).value)} />
        </label>
      </div>
      {date && (
        <p class="hint">
          {weekdayShort(date)}: {isShift(d, date) ? 'смена' : 'смены нет'}.{!clash && time ? ' В это время свободно.' : ''} Длительность можно поправить в записи на экране «День».
        </p>
      )}
      {clash && (
        <p class="warn-text">
          Время пересекается: {clash.patient}, {clash.time}
        </p>
      )}
    </Sheet>
    {askClash && clash && <ClashSheet clash={clash} who={plan.patient} when={when(date, time)} yes="Да, записать" onClose={() => setAskClash(false)} onYes={() => onBook(date, time)} />}
    </>
  );
}
