// Окно «Время уже занято»: спросить, можно ли записать на то же время другую запись (решил владелец 17.12.2026).

import type { Appointment } from '../calc/types';
import { Sheet } from './Sheet';

const end = (a: Appointment) => {
  const m = Number(a.time.slice(0, 2)) * 60 + Number(a.time.slice(3, 5)) + a.minutes;
  return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};

export function ClashSheet({
  clash,
  who,
  when,
  yes,
  onClose,
  onYes,
}: {
  /** Запись, с которой пересекается время. */
  clash: Appointment;
  /** Кого записываем. */
  who: string;
  /** «17 декабря, 10:00». */
  when: string;
  /** Текст кнопки: «Да, записать» / «Да, перенести». */
  yes: string;
  onClose: () => void;
  onYes: () => void;
}) {
  return (
    <Sheet title="Время уже занято" subtitle={clash.patient + ', ' + clash.time + '–' + end(clash)} confirmLabel={yes} onClose={onClose} onConfirm={onYes}>
      <p class="hint">
        {who.trim() || 'Пациент'} на {when} попадает на то же время. Всё равно записать? В календаре будут две записи в одно время.
      </p>
    </Sheet>
  );
}
