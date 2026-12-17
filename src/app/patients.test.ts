import { describe, expect, it } from 'vitest';
import type { AppData } from '../calc/types';
import { emptyData } from '../storage/validate';
import { acceptVisit, addAppointment, cancelVisit } from './actions';
import { addPast, addPatient, addXrays, allXrayIds, deletePatient, editPatient, removePast, updatePast, findPatient, matchesQuery, removeXray, updateXray, nameKey, normPhone, patientOfAppointment, patientOfPlan, patients, setPatientInfo, splitName } from './patients';
import { addItem, addPlan, bookStep } from './plans';

const TODAY = '2026-12-16';

// Вымышленные пациенты.
function base(): AppData {
  const d = emptyData();
  d.services = [
    { id: 'caries', name: 'Лечение кариеса, пломба', price: 7000, cost: 800, minutes: 60 },
    { id: 'cons', name: 'Консультация', price: 1000, cost: 0, minutes: 30 },
  ];
  return d;
}

function visit(d: AppData, patient: string, phone: string | undefined, date: string, serviceId = 'caries') {
  return addAppointment(d, { patient, ...(phone ? { phone } : {}), serviceId, date, time: '10:00' });
}

describe('кто один и тот же человек', () => {
  it('телефон в любом виде', () => {
    expect(normPhone('+7 (900) 123-45-67')).toBe('9001234567');
    expect(normPhone('8 900 123 45 67')).toBe('9001234567');
    expect(normPhone('123')).toBe('');
    expect(nameKey('Орлова  Марина')).toBe(nameKey('марина орлова'));
  });

  it('карточка появляется сама при записи; записи с одним телефоном — один пациент', () => {
    let d = base();
    d = visit(d, 'Орлова Марина', '+7 900 123-45-67', '2026-12-02', 'cons').data;
    const r = visit(d, 'Марина О.', '8 900 123 45 67', '2026-12-16');
    d = acceptVisit(r.data, r.id, { paid: 5000, cost: 800 }).data;
    d = visit(d, 'Игорь М.', undefined, '2026-12-20').data;
    const list = patients(d, TODAY);
    expect(list).toHaveLength(2);
    const orlova = list.find((p) => p.key === 'p:9001234567')!;
    expect(orlova.visits).toHaveLength(2);
    expect(orlova).toMatchObject({ name: 'Марина О.', done: 1, paid: 5000, debt: 2000, since: '2026-12-02' });
    expect(orlova.visits[0]!.date).toBe('2026-12-16'); // новые сверху
    // У кого скоро визит — наверху.
    expect(list[0]!.name).toBe('Игорь М.');
    expect(list[0]!.next?.date).toBe('2026-12-20');
  });

  it('записи без телефона с тем же именем — один пациент', () => {
    let d = base();
    d = visit(d, 'Игорь М.', undefined, '2026-12-01').data;
    d = visit(d, 'игорь м', undefined, '2026-12-05').data;
    expect(patients(d, TODAY)).toHaveLength(1);
  });

  it('план по фамилии без телефона присоединяется к пациенту из записей, имя берётся из плана', () => {
    let d = base();
    d = visit(d, 'Орлова М.', undefined, '2026-12-02', 'cons').data;
    d = addPlan(d, { lastName: 'Орлова', firstName: 'Марина', middleName: 'Ивановна' }, TODAY).data;
    const list = patients(d, TODAY);
    expect(list).toHaveLength(1);
    expect(list[0]!.plans).toHaveLength(1);
    expect(list[0]!.name).toBe('Орлова Марина Ивановна');
    expect(patientOfPlan(d, d.plans[0]!, TODAY)?.key).toBe(list[0]!.key);
  });

  it('другая фамилия или другая буква имени — разные люди', () => {
    let d = base();
    d = visit(d, 'Орлова М.', undefined, '2026-12-02').data;
    d = addPlan(d, { lastName: 'Орлова', firstName: 'Нина' }, TODAY).data;
    d = addPlan(d, { lastName: 'Носова', firstName: 'Марина' }, TODAY).data;
    expect(patients(d, TODAY)).toHaveLength(3);
  });

  it('план без записей — своя карточка; запись этапа плана попадает в неё же', () => {
    let d = base();
    const p = addPlan(d, { lastName: 'Носов', firstName: 'Павел', phone: '+7 911 000-00-02' }, TODAY);
    d = addItem(p.data, p.id, p.stepId, { serviceId: 'caries', teeth: '36', price: 7000, qty: 1 }).data;
    expect(patients(d, TODAY)).toHaveLength(1);
    const r = bookStep(d, p.id, p.stepId, '2026-12-18', '12:00');
    const list = patients(r.data, TODAY);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ key: 'p:9110000002', name: 'Носов Павел' });
    expect(list[0]!.next?.date).toBe('2026-12-18');
    expect(patientOfAppointment(r.data, r.data.appointments[0]!, TODAY)?.key).toBe('p:9110000002');
  });

  it('отменённый визит — в истории, но не «следующий»', () => {
    let d = base();
    const r = visit(d, 'Игорь М.', '+7 911 222-33-44', '2026-12-20');
    d = cancelVisit(r.data, r.id);
    const p = patients(d, TODAY)[0]!;
    expect(p.visits).toHaveLength(1);
    expect(p.next).toBeUndefined();
  });
});

describe('поиск и правка', () => {
  it('поиск по слову имени и по цифрам телефона', () => {
    let d = base();
    d = visit(d, 'Орлова Марина', '+7 900 123-45-67', '2026-12-02').data;
    const p = patients(d, TODAY)[0]!;
    expect(matchesQuery(p, 'орл')).toBe(true);
    expect(matchesQuery(p, 'марина орл')).toBe(true);
    expect(matchesQuery(p, '4567')).toBe(true);
    expect(matchesQuery(p, '8 900 123')).toBe(true);
    expect(matchesQuery(p, 'игорь')).toBe(false);
  });

  it('правка имени и телефона меняет все записи и телефон плана; одинаковый телефон соединяет карточки', () => {
    let d = base();
    d = visit(d, 'Игорь М.', undefined, '2026-12-01').data;
    d = visit(d, 'Игорь Мельников', '+7 911 222-33-44', '2026-12-05').data;
    expect(patients(d, TODAY)).toHaveLength(2);
    const r = editPatient(d, 'n:' + nameKey('Игорь М.'), { name: 'Игорь Мельников', phone: '+7 911 222-33-44' }, TODAY);
    const list = patients(r.data, TODAY);
    expect(list).toHaveLength(1);
    expect(r.key).toBe('p:9112223344');
    expect(findPatient(r.data, r.key, TODAY)?.visits).toHaveLength(2);
  });

  it('аллергия и примечание сохраняются в карточке и не теряются, когда появился телефон', () => {
    let d = base();
    d = visit(d, 'Игорь М.', undefined, '2026-12-01').data;
    const key = 'n:' + nameKey('Игорь М.');
    d = setPatientInfo(d, key, { allergy: true, allergyNote: ' лидокаин ', note: 'Боится уколов' });
    expect(findPatient(d, key, TODAY)!.info).toEqual({ allergy: true, allergyNote: 'лидокаин', note: 'Боится уколов' });
    // Новая запись того же человека, теперь с телефоном: карточка получила новый адрес, сведения на месте.
    d = visit(d, 'Игорь М.', '+7 911 222-33-44', '2026-12-20').data;
    const list = patients(d, TODAY);
    expect(list).toHaveLength(1);
    expect(list[0]!.key).toBe('p:9112223344');
    expect(list[0]!.info.allergy).toBe(true);
    // Перезапись по новому адресу убирает старую копию.
    d = setPatientInfo(d, 'p:9112223344', { allergy: false, allergyNote: 'лидокаин' });
    expect(d.patientInfo).toEqual({ 'p:9112223344': { allergy: false } });
  });

  it('тёзка с другим телефоном не получает чужую аллергию', () => {
    let d = base();
    d = visit(d, 'Анна К.', '+7 900 000-00-01', '2026-12-01').data;
    d = visit(d, 'Анна К.', '+7 900 000-00-02', '2026-12-02').data;
    d = setPatientInfo(d, 'p:9000000001', { allergy: true });
    expect(findPatient(d, 'p:9000000002', TODAY)!.info).toEqual({});
  });

  it('правка телефона переносит аллергию', () => {
    let d = base();
    d = visit(d, 'Игорь М.', undefined, '2026-12-01').data;
    const key = 'n:' + nameKey('Игорь М.');
    d = setPatientInfo(d, key, { allergy: true, note: 'заметка' });
    const r = editPatient(d, key, { name: 'Игорь М.', phone: '+7 911 222-33-44' }, TODAY);
    expect(findPatient(r.data, r.key, TODAY)!.info).toEqual({ allergy: true, note: 'заметка' });
    expect(Object.keys(r.data.patientInfo)).toEqual(['p:9112223344']);
  });

  it('ФИО для нового плана', () => {
    expect(splitName('Орлова Марина')).toEqual({ lastName: 'Орлова', firstName: 'Марина', middleName: '' });
    expect(splitName('Игорь М.')).toEqual({ lastName: 'Игорь М.', firstName: '', middleName: '' });
  });
});

describe('снимки в карточке', () => {
  it('добавить, подписать, убрать; снимки идут за пациентом, когда у него появился телефон', () => {
    let d = visit(base(), 'Игорь М.', undefined, '2026-12-02').data;
    let key = patients(d, TODAY)[0]!.key;
    expect(key.startsWith('n:')).toBe(true);
    d = addXrays(d, key, [{ id: 'x1', date: '2026-12-02', caption: 'ОПТГ' }, { id: 'x2', date: '2026-12-16' }], TODAY);
    // Новые сверху.
    expect(findPatient(d, key, TODAY)!.info.xrays!.map((x) => x.id)).toEqual(['x2', 'x1']);
    d = updateXray(d, key, 'x2', { date: '2026-12-15', caption: ' зуб 36 ' }, TODAY);
    expect(findPatient(d, key, TODAY)!.info.xrays![0]).toEqual({ id: 'x2', date: '2026-12-15', caption: 'зуб 36' });

    const r = editPatient(d, key, { name: 'Игорь М.', phone: '+7 900 555 11 22' }, TODAY);
    d = r.data;
    key = r.key;
    expect(key).toBe('p:9005551122');
    expect(findPatient(d, key, TODAY)!.info.xrays).toHaveLength(2);
    expect(allXrayIds(d).sort()).toEqual(['x1', 'x2']);

    d = removeXray(d, key, 'x1', TODAY);
    expect(allXrayIds(d)).toEqual(['x2']);
    d = removeXray(d, key, 'x2', TODAY);
    expect(d.patientInfo).toEqual({});
  });

  it('примечание и аллергия не стирают снимки', () => {
    let d = visit(base(), 'Анна К.', '+7 900 000 00 01', '2026-12-02').data;
    const key = 'p:9000000001';
    d = addXrays(d, key, [{ id: 'x1', date: '2026-12-02' }], TODAY);
    const p = findPatient(d, key, TODAY)!;
    d = setPatientInfo(d, key, { ...p.info, note: 'заметка', allergy: true });
    expect(findPatient(d, key, TODAY)!.info.xrays).toEqual([{ id: 'x1', date: '2026-12-02' }]);
  });
});
describe('удаление карточки', () => {
  it('уходят записи с оплатами, план, аллергия и снимки; другие пациенты не трогаются', () => {
    let d = base();
    const r = visit(d, 'Орлова Марина', '+7 900 123-45-67', '2026-12-02');
    d = acceptVisit(r.data, r.id, { paid: 7000, cost: 0 }).data;
    d = addPlan(d, { lastName: 'Орлова', firstName: 'Марина', middleName: '', phone: '8 900 123 45 67' }, TODAY).data;
    d = visit(d, 'Игорь М.', undefined, '2026-12-20').data;
    const key = 'p:9001234567';
    d = setPatientInfo(d, key, { allergy: true, xrays: [{ id: 'x1', date: '2026-12-02' }] });
    expect(findPatient(d, key, TODAY)!.plans).toHaveLength(1);

    d = deletePatient(d, key, TODAY);
    expect(findPatient(d, key, TODAY)).toBeUndefined();
    expect(d.appointments.map((a) => a.patient)).toEqual(['Игорь М.']);
    expect(d.plans).toEqual([]);
    expect(d.patientInfo).toEqual({});
    expect(allXrayIds(d)).toEqual([]);
  });
});
describe('карточка без записей и лечение до приложения', () => {
  it('новая карточка с прошлым лечением; потом запись с тем же телефоном — та же карточка', () => {
    let d = base();
    const r = addPatient(d, { name: 'Смирнова Ольга', phone: '+7 900 777 00 01', allergy: false }, TODAY);
    expect(r.existed).toBe(false);
    d = r.data;
    let p = findPatient(d, r.key, TODAY)!;
    expect(p.name).toBe('Смирнова Ольга');
    expect(p.phone).toBe('+7 900 777 00 01');
    expect(p.visits).toEqual([]);

    d = addPast(d, r.key, { date: '2025-03-10', name: 'Лечение кариеса, пломба', serviceId: 'caries', teeth: ' 36 ', price: 6500 }, 'h1', TODAY);
    d = addPast(d, r.key, { date: '2025-09-01', name: 'Чистка' }, 'h2', TODAY);
    p = findPatient(d, r.key, TODAY)!;
    expect(p.past.map((x) => x.id)).toEqual(['h2', 'h1']);
    expect(p.past[1]).toEqual({ id: 'h1', date: '2025-03-10', name: 'Лечение кариеса, пломба', serviceId: 'caries', teeth: '36', price: 6500 });
    expect(p.since).toBe('2025-03-10');
    // Прошлое лечение в доход не входит.
    expect(p.paid).toBe(0);

    // Повторно завести того же человека нельзя — откроется его карточка.
    expect(addPatient(d, { name: 'Ольга С.', phone: '8 900 777 00 01' }, TODAY).existed).toBe(true);

    d = visit(d, 'Смирнова О.', '8 (900) 777-00-01', '2026-12-20').data;
    const list = patients(d, TODAY);
    expect(list).toHaveLength(1);
    expect(list[0]!.visits).toHaveLength(1);
    expect(list[0]!.past).toHaveLength(2);
    expect(list[0]!.info.allergy).toBe(false);

    d = updatePast(d, list[0]!.key, 'h2', { date: '2025-09-02', name: 'Профгигиена', price: 4000 }, TODAY);
    d = removePast(d, list[0]!.key, 'h1', TODAY);
    expect(findPatient(d, list[0]!.key, TODAY)!.past).toEqual([{ id: 'h2', date: '2025-09-02', name: 'Профгигиена', price: 4000 }]);
  });

  it('без телефона — по имени; запись с тем же именем попадает в эту карточку', () => {
    let d = base();
    const r = addPatient(d, { name: 'Петров Пётр', phone: '' }, TODAY);
    d = addPast(r.data, r.key, { date: '2024-05-05', name: 'Удаление зуба', teeth: '48' }, 'h1', TODAY);
    d = visit(d, 'Пётр Петров', undefined, '2026-12-20').data;
    const list = patients(d, TODAY);
    expect(list).toHaveLength(1);
    expect(list[0]!.past).toHaveLength(1);
  });

  it('у карточки без записей можно поменять имя и телефон, её можно удалить', () => {
    let d = base();
    const r = addPatient(d, { name: 'Иванов Иван', phone: '' }, TODAY);
    d = addPast(r.data, r.key, { date: '2024-05-05', name: 'Пломба' }, 'h1', TODAY);
    const e = editPatient(d, r.key, { name: 'Иванов Иван Иванович', phone: '+7 900 100 20 30' }, TODAY);
    expect(e.key).toBe('p:9001002030');
    const p = findPatient(e.data, e.key, TODAY)!;
    expect(p.name).toBe('Иванов Иван Иванович');
    expect(p.past).toHaveLength(1);
    expect(patients(e.data, TODAY)).toHaveLength(1);
    expect(deletePatient(e.data, e.key, TODAY).patientInfo).toEqual({});
  });
});