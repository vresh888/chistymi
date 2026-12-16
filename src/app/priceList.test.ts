import { describe, expect, it } from 'vitest';
import { emptyData, validateData } from '../storage/validate';
import { defaultServices } from './priceList';

describe('начальные услуги с сайта', () => {
  it('42 услуги, без повторов названий и номеров', () => {
    const s = defaultServices();
    expect(s).toHaveLength(42);
    expect(new Set(s.map((x) => x.name)).size).toBe(42);
    expect(new Set(s.map((x) => x.id)).size).toBe(42);
  });

  it('новое приложение начинается с услуг сайта, материалы 0', () => {
    const d = emptyData();
    expect(d.services).toHaveLength(42);
    expect(d.services.find((s) => s.name === 'Коронка E-MAX')).toMatchObject({ price: 33000, cost: 0 });
    expect(() => validateData(d)).not.toThrow();
  });
});
