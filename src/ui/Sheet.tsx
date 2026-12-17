// Окно, выезжающее снизу. На основе <dialog>: фокус, Esc и «Назад» на клавиатуре работают сами.

import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

interface Props {
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** Нижние кнопки. По умолчанию — «Отмена» и подтверждение. */
  confirmLabel?: string;
  onConfirm?: () => void;
  confirmDisabled?: boolean;
  /** Поставить курсор в первое поле. По умолчанию нет: на iPhone иначе сразу выезжает клавиатура и закрывает окно. */
  focusFirstField?: boolean;
  /** Кнопка подтверждения красная — для удаления. */
  danger?: boolean;
  /** Дополнительный класс окна — для своего вида (например, «Новая запись»). */
  tone?: string;
  children?: ComponentChildren;
}

let seq = 0;

export function Sheet({ title, subtitle, onClose, confirmLabel, onConfirm, confirmDisabled, focusFirstField, danger, tone, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useRef('sheet-title-' + ++seq).current;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const first = focusFirstField ? d?.querySelector<HTMLElement>('.sheet-body input, .sheet-body select, .sheet-body textarea') : null;
    (first ?? titleRef.current)?.focus();
    return () => d?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      class={tone ? 'sheet ' + tone : 'sheet'}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // Нажатие по затемнённому фону закрывает окно.
        if (e.target === ref.current) onClose();
      }}
    >
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!confirmDisabled) onConfirm?.();
        }}
      >
        <div class="sheet-grip" aria-hidden="true" />
        <h2 id={titleId} ref={titleRef} tabIndex={-1} style={{ outline: 'none' }}>
          {title}
        </h2>
        {subtitle && <p class="sheet-sub">{subtitle}</p>}
        {children && <div class="sheet-body">{children}</div>}
        <div class="sheet-actions">
          <button type="button" class={onConfirm ? 'btn btn-cancel' : 'btn btn-close'} onClick={onClose}>
            {onConfirm ? 'Отмена' : 'Закрыть'}
          </button>
          {onConfirm && (
            <button type="submit" class={danger ? 'btn btn-danger' : 'btn btn-primary'} disabled={confirmDisabled}>
              {confirmLabel ?? 'Готово'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
