// Материалы и лаборатория за месяц: суммы по списку покупок. Отдельно, чтобы им пользовались и действия, и проверка данных.
import type { CostItem, MonthCosts } from './types';

/** Суммы месяца по списку покупок. */
export function costsFromItems(items: CostItem[]): MonthCosts {
  const sum = (k: CostItem['kind']) => items.filter((i) => i.kind === k).reduce((s, i) => s + i.amount, 0);
  return { materials: sum('materials'), lab: sum('lab'), items };
}
