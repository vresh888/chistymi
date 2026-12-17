// Экран «Услуги»: цена и время каждой работы. Материалы и лаборатория — за месяц одной суммой (в «Итогах»).

import { useState } from 'preact/hooks';
import { rub } from '../calc/calc';
import type { Service } from '../calc/types';
import { addService, deleteService, openWithService, updateService, type ServiceInput } from '../app/actions';
import { commit, data } from '../app/store';
import { IconPlus, IconRight } from '../ui/icons';
import { MoneyInput } from '../ui/MoneyInput';
import { Sheet } from '../ui/Sheet';

export function ServicesScreen() {
  const d = data.value!;
  const [editing, setEditing] = useState<Service | 'new' | null>(null);

  return (
    <div class="screen">
      <div class="daybar" style={{ paddingLeft: 4 }}>
        <h1>Услуги</h1>
        <button type="button" class="btn btn-primary" onClick={() => setEditing('new')}>
          <IconPlus />
          Добавить
        </button>
      </div>
      <p class="hint" style={{ margin: '6px 4px 14px' }}>
        Новая цена не меняет уже созданные записи. Материалы и лаборатория вносятся за месяц в «Итогах» — по каждой покупке, сумма складывается сама.
      </p>

      {d.services.length === 0 && (
        <div class="empty">
          Услуг пока нет. Добавьте работы, которые вы делаете: название, цену и сколько минут занимает.
        </div>
      )}


      <div class="list">
        {d.services.map((s) => (
          <button type="button" class="card svc" onClick={() => setEditing(s)} aria-label={'Изменить услугу: ' + s.name}>
            <span class="svc-main">
              <span class="card-line">
                <b>{s.name}</b>
                <b class="num">{rub(s.price)}</b>
              </span>
              <span class="card-sub" style={{ display: 'block' }}>
                {s.minutes} мин{s.minutes >= 5 ? ' · ' + rub((s.price / s.minutes) * 60) + '/ч' : ''}
              </span>
            </span>
            <span class="dim" aria-hidden="true"><IconRight /></span>
          </button>
        ))}
      </div>

      {editing && (
        <ServiceSheet
          s={editing === 'new' ? undefined : editing}
          openCount={editing === 'new' ? 0 : openWithService(d, editing.id)}
          onClose={() => setEditing(null)}
          onSave={(input) => {
            if (editing === 'new') commit(addService(d, input).data, 'Услуга добавлена: ' + input.name.trim());
            else commit(updateService(d, editing.id, input), 'Услуга изменена');
            setEditing(null);
          }}
          onDelete={() => {
            if (editing === 'new') return;
            commit(deleteService(d, editing.id), 'Услуга удалена: ' + editing.name);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function ServiceSheet({
  s,
  openCount,
  onClose,
  onSave,
  onDelete,
}: {
  s?: Service | undefined;
  openCount: number;
  onClose: () => void;
  onSave: (input: ServiceInput) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(s?.name ?? '');
  const [price, setPrice] = useState(s?.price ?? 0);
  const cost = s?.cost ?? 0;
  const [minutes, setMinutes] = useState(s?.minutes ?? 30);
  const [askDelete, setAskDelete] = useState(false);
  const valid = name.trim().length > 0 && price > 0 && minutes >= 5;
  const perHour = minutes > 0 ? (price / minutes) * 60 : 0;

  if (askDelete && s) {
    return (
      <Sheet
        title={'Удалить услугу «' + s.name + '»?'}
        subtitle="Прошлые записи сохранят свои цены и останутся в итогах."
        confirmLabel="Да, удалить"
        onClose={() => setAskDelete(false)}
        onConfirm={onDelete}
      >
        {openCount > 0 && (
          <p class="warn-text">
            Есть будущие записи с этой услугой: {openCount}. Они останутся, но в них будет написано «Услуга удалена».
          </p>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet
      title={s ? s.name : 'Новая услуга'}
      confirmLabel={s ? 'Сохранить' : 'Добавить'}
      confirmDisabled={!valid}
      focusFirstField={!s}
      onClose={onClose}
      onConfirm={() => onSave({ name, price, cost, minutes })}
    >
      <label class="field" for="svc-name">
        Название
        <input id="svc-name" autoComplete="off" value={name} placeholder="Например: пломба" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      </label>
      <MoneyInput id="svc-price" label="Цена" value={price} onInput={setPrice} />
      <label class="field" for="svc-min">
        Минут на работу
        <input
          id="svc-min"
          type="text"
          inputMode="numeric"
          value={minutes ? String(minutes) : ''}
          onInput={(e) => setMinutes(Number((e.target as HTMLInputElement).value.replace(/\D/g, '')) || 0)}
        />
      </label>
      {price > 0 && minutes >= 5 && (
        <div class="pill" style={{ background: 'var(--gum)', marginTop: 0 }}>
          <span>За час работы</span>
          <b class="num">{rub(perHour)}/ч</b>
        </div>
      )}
      {s && <p class="hint">Новая цена — только для новых записей. Уже записанные пациенты сохранят прежнюю.</p>}
      {s && (
        <button type="button" class="link-danger" onClick={() => setAskDelete(true)}>
          Удалить услугу
        </button>
      )}
    </Sheet>
  );
}
