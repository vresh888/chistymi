import { describe, expect, it } from 'vitest';
import { emptyData, validateData } from '../storage/validate';
import { importPriceList, missingFromPriceList, PRICE_LIST } from './priceList';

describe('прайс с сайта', () => {
  it('в прайсе 42 услуги, без повторов названий', () => {
    expect(PRICE_LIST).toHaveLength(42);
    expect(new Set(PRICE_LIST.map(([n]) => n)).size).toBe(42);
  });

  it('добавляет всё в пустое приложение, материалы 0', () => {
    const { data, added } = importPriceList(emptyData());
    expect(added).toBe(42);
    expect(data.services.find((s) => s.name === 'Коронка E-MAX')).toMatchObject({ price: 33000, cost: 0 });
    expect(() => validateData(data)).not.toThrow();
  });

  it('повторно не дублирует и не трогает исправленные врачом', () => {
    const first = importPriceList(emptyData()).data;
    first.services[0]!.cost = 150;
    const again = importPriceList(first);
    expect(again.added).toBe(0);
    expect(again.data.services[0]!.cost).toBe(150);
    expect(missingFromPriceList(again.data)).toBe(0);
  });
});
