import { describe, expect, it } from 'vitest';
import { emptyData } from '../storage/validate';
import { daysInMonth, monthGrid, monthTitle, repeatPreviousMonth, shiftMonth, shiftsIn } from './month';

describe('месяц', () => {
  it('переход между месяцами через год', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });

  it('число дней', () => {
    expect(daysInMonth('2026-12')).toBe(31);
    expect(daysInMonth('2027-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
  });

  it('декабрь 2026 начинается со вторника: одна пустая клетка', () => {
    const g = monthGrid('2026-12');
    expect(g[0]).toBeNull();
    expect(g[1]).toBe('2026-12-01');
    expect(g).toHaveLength(1 + 31);
  });

  it('месяц, начинающийся с понедельника, без пустых клеток', () => {
    expect(monthGrid('2027-02')[0]).toBe('2027-02-01');
  });

  it('название месяца с большой буквы', () => {
    expect(monthTitle('2026-12')).toBe('Декабрь');
  });
});

describe('повтор смен прошлого месяца', () => {
  it('те же числа, уже отмеченные смены сохраняются', () => {
    const d = emptyData();
    d.shifts = ['2026-11-02', '2026-11-04', '2026-11-30', '2026-12-10'];
    const r = repeatPreviousMonth(d, '2026-12');
    expect(shiftsIn(r, '2026-12')).toEqual(['2026-12-02', '2026-12-04', '2026-12-10', '2026-12-30']);
    expect(shiftsIn(r, '2026-11')).toHaveLength(3);
  });

  it('31-е число пропускается в коротком месяце', () => {
    const d = emptyData();
    d.shifts = ['2027-01-30', '2027-01-31'];
    expect(shiftsIn(repeatPreviousMonth(d, '2027-02'), '2027-02')).toEqual([]);
    expect(shiftsIn(repeatPreviousMonth(d, '2027-02'), '2027-02')).toHaveLength(0);
  });

  it('не меняет исходные данные', () => {
    const d = emptyData();
    d.shifts = ['2026-11-02'];
    repeatPreviousMonth(d, '2026-12');
    expect(d.shifts).toEqual(['2026-11-02']);
  });
});
