// Простые линейные значки. Цвет берут от текста.

const base = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 2,
  'stroke-linecap': 'round' as const,
  'stroke-linejoin': 'round' as const,
  'aria-hidden': 'true' as const,
};

export const IconDay = () => (
  <svg {...base}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
);
export const IconShifts = () => (
  <svg {...base}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
);
export const IconPlans = () => (
  <svg {...base}><rect x="5" y="4" width="14" height="17" rx="3" /><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3" /></svg>
);
export const IconSummary = () => (
  <svg {...base}><path d="M5 20V11M12 20V5M19 20v-6" /></svg>
);
export const IconServices = () => (
  <svg {...base}><path d="M7 3c-2.5 0-4 2-4 4.5 0 3 1.5 4.5 2 8 .4 3 1 5.5 2.5 5.5S9.5 17 10 15c.4-1.4 1.1-2 2-2s1.6.6 2 2c.5 2 1 6 2.5 6s2.1-2.5 2.5-5.5c.5-3.5 2-5 2-8C21 5 19.5 3 17 3c-2 0-3 1-5 1S9 3 7 3z" /></svg>
);
export const IconSettings = () => (
  <svg {...base}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
);
export const IconLeft = () => (
  <svg {...base} width={20} height={20} stroke-width={2.2}><path d="M15 6l-6 6 6 6" /></svg>
);
export const IconRight = () => (
  <svg {...base} width={20} height={20} stroke-width={2.2}><path d="M9 6l6 6-6 6" /></svg>
);
export const IconDown = () => (
  <svg {...base} width={16} height={16} stroke-width={2.4}><path d="M6 9l6 6 6-6" /></svg>
);
export const IconPlus = () => (
  <svg {...base} width={18} height={18} stroke-width={2.4}><path d="M12 5v14M5 12h14" /></svg>
);
export const IconChat = () => (
  <svg {...base} width={18} height={18} stroke-width={2.2}><path d="M21 12a9 9 0 0 1-13.5 7.8L3 21l1.3-4.4A9 9 0 1 1 21 12z" /></svg>
);
