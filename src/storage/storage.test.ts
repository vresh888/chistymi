import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppData } from '../calc/types';
import { daysSinceBackup, makeBackup, needsBackup, readBackup, restoreBackup } from './backup';
import { SCHEMA, closeDb, loadData, loadMeta, saveData, saveMeta } from './db';
import { DataError, emptyData, validateData } from './validate';
import { cleanupImages, getImage, putImage } from './images';

// Вымышленные данные.
function sample(): AppData {
  return {
    settings: { rentMonthly: 90000, rentShifts: 12, assistantPerShift: 6000, otherMonthly: [{ id: 'o1', name: 'Связь', amount: 1200 }] },
    services: [{ id: 's1', name: 'Лечение кариеса', price: 6000, cost: 900, minutes: 60 }],
    appointments: [
      {
        id: 'a1',
        date: '2026-12-16',
        time: '09:00',
        minutes: 60,
        patient: 'Анна К.',
        phone: '+70000000000',
        serviceId: 's1',
        price: 6000,
        cost: 900,
        status: 'done',
        payments: [{ date: '2026-12-16', amount: 6000 }],
        comment: 'Боится уколов',
      },
    ],
    shifts: ['2026-12-16', '2026-12-02'],
    plans: [], patientInfo: {}, monthMaterials: {},
  };
}

beforeEach(() => {
  // Свежая пустая «память телефона» для каждого теста.
  globalThis.indexedDB = new IDBFactory();
});
afterEach(async () => {
  await closeDb();
});

describe('хранение на телефоне', () => {
  it('на новом телефоне — условия врача, без пациентов', async () => {
    const d = await loadData();
    expect(d).toEqual(emptyData());
    expect(d.settings.rentMonthly).toBe(90000);
    expect(d.settings.rentShifts).toBe(12);
    expect(d.settings.assistantPerShift).toBe(6000);
  });

  it('сохранённое читается обратно без потерь', async () => {
    await saveData(sample());
    await closeDb(); // как будто приложение закрыли и открыли снова
    const d = await loadData();
    expect(d.appointments).toEqual(sample().appointments);
    expect(d.settings).toEqual(sample().settings);
    expect(d.shifts).toEqual(['2026-12-02', '2026-12-16']); // смены упорядочены
  });

  it('повторное сохранение заменяет данные, а не дописывает', async () => {
    await saveData(sample());
    const d = sample();
    d.appointments = [];
    await saveData(d);
    expect((await loadData()).appointments).toEqual([]);
  });

  it('битые данные не сохраняются', async () => {
    const d = sample() as unknown as { settings: { rentShifts: number } };
    d.settings.rentShifts = 0;
    await expect(saveData(d as unknown as AppData)).rejects.toBeInstanceOf(DataError);
    expect(await loadData()).toEqual(emptyData());
  });

  it('метка последней копии хранится отдельно от данных', async () => {
    expect(await loadMeta()).toEqual({});
    await saveMeta({ lastBackupAt: '2026-12-09T10:00:00.000Z' });
    await saveData(sample());
    expect((await loadMeta()).lastBackupAt).toBe('2026-12-09T10:00:00.000Z');
  });
});

describe('резервная копия', () => {
  const now = new Date(2026, 11, 16, 20, 30);

  it('имя файла с датой', () => {
    expect(makeBackup(sample(), now).name).toBe('chistymi-kopiya-2026-12-16.json');
  });

  it('копия читается обратно без потерь', () => {
    const { text } = makeBackup(sample(), now);
    const { data, savedAt } = readBackup(text);
    expect(data).toEqual(validateData(sample()));
    expect(savedAt).toBe(now.toISOString());
  });

  it('восстановление заменяет данные на телефоне', async () => {
    await saveData(emptyData());
    const { name, text } = makeBackup(sample(), now);
    await restoreBackup(new File([text], name));
    expect((await loadData()).appointments).toHaveLength(1);
  });

  it('чужой файл не принимается и данные не трогаются', async () => {
    await saveData(sample());
    await expect(restoreBackup(new File(['{"hello":1}'], 'x.json'))).rejects.toThrow('Это не файл копии');
    await expect(restoreBackup(new File(['не json'], 'x.txt'))).rejects.toThrow('Это не файл копии');
    expect((await loadData()).appointments).toHaveLength(1);
  });

  it('повреждённая копия не принимается', () => {
    const f = JSON.parse(makeBackup(sample(), now).text);
    f.data.appointments[0].status = 'неизвестно';
    expect(() => readBackup(JSON.stringify(f))).toThrow(DataError);
    f.data.appointments[0].status = 'done';
    f.data.appointments[0].date = '16.12.2026';
    expect(() => readBackup(JSON.stringify(f))).toThrow(DataError);
  });

  it('копия от более новой версии приложения не принимается', () => {
    const f = JSON.parse(makeBackup(sample(), now).text);
    f.schema = SCHEMA + 1;
    expect(() => readBackup(JSON.stringify(f))).toThrow('более новой версией');
  });

  it('лишние поля в файле отбрасываются', () => {
    const f = JSON.parse(makeBackup(sample(), now).text);
    f.data.appointments[0].diagnosis = 'не храним';
    const { data } = readBackup(JSON.stringify(f));
    expect(data.appointments[0]).not.toHaveProperty('diagnosis');
  });
});

describe('напоминание о копии', () => {
  const now = new Date('2026-12-16T12:00:00Z');

  it('считает дни с последней копии', () => {
    expect(daysSinceBackup(undefined, now)).toBeNull();
    expect(daysSinceBackup('2026-12-09T12:00:00Z', now)).toBe(7);
    expect(daysSinceBackup('2026-12-16T08:00:00Z', now)).toBe(0);
  });

  it('напоминает раз в неделю, но не на пустом телефоне', () => {
    expect(needsBackup(emptyData(), undefined, now)).toBe(false);
    expect(needsBackup(sample(), undefined, now)).toBe(true);
    expect(needsBackup(sample(), '2026-12-12T12:00:00Z', now)).toBe(false);
    expect(needsBackup(sample(), '2026-12-09T12:00:00Z', now)).toBe(true);
  });
});

describe('снимки', () => {
  it('картинка сохраняется и читается; лишние убираются при уборке', async () => {
    await putImage('x1', new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }));
    await putImage('x2', new Blob([new Uint8Array([4])], { type: 'image/jpeg' }));
    const b = await getImage('x1');
    expect(b?.type).toBe('image/jpeg');
    expect([...new Uint8Array(await b!.arrayBuffer())]).toEqual([1, 2, 3]);
    await cleanupImages(['x1']);
    expect(await getImage('x2')).toBeUndefined();
    expect(await getImage('x1')).toBeDefined();
  });

  it('копия со снимками: картинки возвращаются на телефон', async () => {
    const d = sample();
    d.patientInfo = { 'p:0000000000': { xrays: [{ id: 'x1', date: '2026-12-16', caption: 'ОПТГ' }] } };
    const { name, text } = makeBackup(d, new Date('2026-12-16T10:00:00Z'), { x1: 'data:image/jpeg;base64,AQID' });
    expect(readBackup(text).images).toEqual({ x1: 'data:image/jpeg;base64,AQID' });
    await restoreBackup(new File([text], name));
    expect((await loadData()).patientInfo['p:0000000000']!.xrays![0]!.caption).toBe('ОПТГ');
    expect([...new Uint8Array(await (await getImage('x1'))!.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it('копия без снимков (старая) читается', () => {
    expect(readBackup(makeBackup(sample()).text).images).toEqual({});
  });
});