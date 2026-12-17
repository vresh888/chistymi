import { describe, expect, it } from 'vitest';
import { emptyData } from '../storage/validate';
import { DEFAULT_CONSENT, pdfFileName, planDocument } from './planPdf';
import { addItem, addPlan, addStep } from './plans';
import { sideChart } from './atlasChart';

// Вымышленный пациент.
function plan() {
  const d = emptyData();
  d.services = [
    { id: 'caries', name: 'Лечение кариеса, пломба', price: 7000, cost: 0, minutes: 60 },
    { id: 'out', name: 'Удаление зуба, простое', price: 5000, cost: 0, minutes: 30 },
  ];
  let p = addPlan(d, { lastName: 'Орлова', firstName: 'Марина', middleName: 'Ивановна' }, '2026-12-01');
  let data = addItem(p.data, p.id, p.stepId, { serviceId: 'caries', teeth: '16, 26', price: 7000, qty: 2 }).data;
  const s2 = addStep(data, p.id);
  data = addItem(s2.data, p.id, s2.id, { serviceId: 'out', teeth: '38', price: 5000, qty: 1 }).data;
  addStep(data, p.id); // пустой этап в PDF не попадает
  return { data, plan: data.plans[0]! };
}

const texts = (x: unknown): string[] => JSON.stringify(x).match(/"text":"[^"]*"/g)?.map((t) => t.slice(8, -1)) ?? [];

describe('PDF плана', () => {
  it('шапка, этапы, итог и согласие', () => {
    const { data, plan: p } = plan();
    const doc = planDocument(data, p, '2026-12-16');
    const t = texts(doc.content);
    expect(t).toContain('План лечения');
    expect(t).toContain('Пациент:   Орлова Марина Ивановна');
    expect(t).toContain('16.12.2026');
    expect(t.some((x) => x.startsWith('Уважаемый(ая) Марина Ивановна,'))).toBe(true);
    expect(t).toContain('1 Этап');
    expect(t).toContain('2 Этап');
    expect(t).not.toContain('3 Этап');
    expect(t).toContain('14 000');
    expect(t).toContain('ИТОГО ПО ПРАЙСУ: 19 000 ₽');
    expect(t).toContain('16, 26');
    expect(t.some((x) => x.startsWith('Оплата лечения пациентом'))).toBe(true);
    expect(pdfFileName(p)).toBe('План лечения Орлова М..pdf');
  });

  it('свой текст согласия из настроек', () => {
    const { data, plan: p } = plan();
    data.settings.planConsent = 'Первый абзац.\n\nВторой абзац.';
    const t = texts(planDocument(data, p, '2026-12-16').content);
    expect(t).toContain('Первый абзац.');
    expect(t).toContain('Второй абзац.');
    expect(DEFAULT_CONSENT).toContain('доверяю квалификации врача');
  });

  it('схема зубов: все 32 номера и метки', () => {
    const marks = new Map([[16, ['fill' as const]], [38, ['out' as const]]]);
    const c = sideChart(marks, false);
    // 32 зуба-контура из атласа и 32 номера
    for (const n of [18, 11, 21, 28, 48, 41, 31, 38]) expect(c.svg).toContain('>' + n + '</text>');
    expect(c.svg).toContain('#20a35a');
    expect(c.svg).toContain('#e0262b');
    expect(c.svg.match(/<text /g)?.length).toBe(32);
    expect(c.svg.match(/<circle [^>]*#20a35a/g)?.length).toBe(1); // лечение — зелёный кружок
    const milk = sideChart(new Map([[55, ['fill' as const]]]), true);
    for (const n of [55, 51, 61, 65, 85, 81, 71, 75]) expect(milk.svg).toContain('>' + n + '</text>');
  });
});
