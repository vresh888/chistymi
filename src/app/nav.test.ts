import { describe, expect, it } from 'vitest';
import { parseNav } from './nav';

describe('место после обновления страницы', () => {
  it('раздел, план и карточка возвращаются; день — только если сохранён сегодня', () => {
    const text = JSON.stringify({ tab: 'patients', day: '2026-12-20', savedOn: '2026-12-17', plan: 'pl1', patient: 'p:9001234567' });
    expect(parseNav(text, '2026-12-17')).toEqual({ tab: 'patients', day: '2026-12-20', plan: 'pl1', patient: 'p:9001234567' });
    expect(parseNav(text, '2026-12-18').day).toBeUndefined();
  });

  it('пусто или испорчено — начинаем с «Дня»', () => {
    expect(parseNav(null, '2026-12-17')).toEqual({});
    expect(parseNav('{не json', '2026-12-17')).toEqual({});
    expect(parseNav(JSON.stringify({ tab: 'чужое' }), '2026-12-17')).toEqual({});
  });
});
