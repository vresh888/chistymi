import type { ComponentType } from 'preact';
import { DayScreen } from '../screens/Day';
import { ServicesScreen } from '../screens/Services';
import { SettingsScreen } from '../screens/Settings';
import { ShiftsScreen } from '../screens/Shifts';
import { SummaryScreen } from '../screens/Summary';
import { needsBackup } from '../storage/backup';
import { PlansScreen } from '../screens/Plans';
import { PatientsScreen } from '../screens/Patients';
import { IconDay, IconPlans, IconServices, IconSettings, IconShifts, IconSummary } from '../ui/icons';
import { Toast } from '../ui/Toast';
import { openPlanId, tab, type Tab } from './nav';
import { data, loadError, meta } from './store';

const TABS: { id: Tab; label: string; Icon: ComponentType }[] = [
  { id: 'day', label: 'День', Icon: IconDay },
  { id: 'shifts', label: 'Смены', Icon: IconShifts },
  { id: 'plans', label: 'Планы', Icon: IconPlans },
  { id: 'summary', label: 'Итоги', Icon: IconSummary },
  { id: 'services', label: 'Услуги', Icon: IconServices },
  { id: 'settings', label: 'Настройки', Icon: IconSettings },
];

export function App() {
  if (loadError.value) {
    return (
      <div class="placeholder">
        <h1>Не удалось открыть данные</h1>
        <p>{loadError.value}</p>
        <p style={{ marginTop: 12 }}>Восстановить из резервной копии можно будет в «Настройках».</p>
      </div>
    );
  }
  if (!data.value) return <div class="placeholder" aria-busy="true">Загрузка…</div>;

  const current = tab.value;
  const backupDue = needsBackup(data.value, meta.value.lastBackupAt);
  return (
    <div class="app">
      <main>
        {current === 'day' && <DayScreen />}
        {current === 'shifts' && <ShiftsScreen />}
        {current === 'plans' && <PlansScreen />}
        {current === 'summary' && <SummaryScreen />}
        {current === 'services' && <ServicesScreen />}
        {current === 'settings' && <SettingsScreen />}
        {current === 'patients' && <PatientsScreen />}
      </main>
      <nav class="tabs" aria-label="Разделы">
        <div class="tabs-inner">
          {TABS.map(({ id, label, Icon }) => (
            <button
              type="button"
              class="tab"
              aria-current={current === id ? 'page' : undefined}
              onClick={() => {
                // Повторное нажатие на «Планы» возвращает к списку планов.
                if (id === 'plans' && current === 'plans') openPlanId.value = null;
                tab.value = id;
                scrollTo(0, 0);
              }}
            >
              <span class="tab-icon">
                <Icon />
                {id === 'settings' && backupDue && <span class="tab-dot" />}
              </span>
              {label}
              {id === 'settings' && backupDue && <span class="visually-hidden">: пора сохранить копию</span>}
            </button>
          ))}
        </div>
      </nav>
      <Toast />
    </div>
  );
}
