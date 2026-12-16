import { toast, undo } from '../app/store';

export function Toast() {
  const t = toast.value;
  if (!t) return null;
  return (
    <div class="toast" role="status">
      <span>{t.text}</span>
      {t.undo && (
        <button type="button" onClick={undo}>
          Отменить
        </button>
      )}
    </div>
  );
}
