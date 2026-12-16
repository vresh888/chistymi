// Экран «Услуги»: цена, материалы и время каждой работы.

import { useState } from 'preact/hooks';
import { rub } from '../calc/calc';
import type { Service } from '../calc/types';
import { addService, deleteService, openWithService, updateService, type ServiceInput } from '../app/actions';
import { importPriceList, missingFromPriceList } from '../app/priceList';
import { commit, data } from '../app/store';
import { IconPlus, IconRight } from '../ui/icons';
import { MoneyInput } from '../ui/MoneyInput';
import { Sheet } from '../ui/Sheet';

export function ServicesScreen() {
  const d = data.value!;
  const [editing, setEditing] = useState<Service | 'new' | null>(null);
  const missing = missingFromPriceList(d);
  const noCost = d.services.filter((s) => s.cost === 0).length;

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
        Себестоимость — материалы и лаборатория на одну работу. Новая цена не меняет уже созданные записи.
      </p>

      {d.services.length === 0 && (
        <div class="empty">
          Услуг пока нет. Добавьте работы, которые вы делаете: название, цену, материалы и сколько минут занимает.
        </div>
      )}

      {missing > 0 && (
        <section class="notice" style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: 17 }}>Прайс с сайта dr-kilikyan.ru</h2>
          <p class="hint">
            {d.services.length === 0 ? 'Можно сразу добавить услуги' : 'Можно добавить недостающие услуги'} с ценами сайта ({missing} шт.). Материалов на сайте нет — их нужно будет вписать; минуты указаны примерно.
          </p>
          <div class="btn-row">
            <button
              type="button"
              class="btn btn-primary"
              onClick={() => {
                const r = importPriceList(d);
                commit(r.data, 'Добавлено услуг из прайса: ' + r.added);
              }}
            >
              Добавить из прайса
            </button>
          </div>
        </section>
      )}

      {noCost > 0 && (
        <p class="warn-text" style={{ margin: '0 4px 12px' }}>
          Не указаны материалы: {noCost}. Пока их нет, «Чистыми» будет больше, чем на самом деле. Нажмите на услугу, чтобы вписать.
        </p>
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
                {s.minutes} мин ·{' '}
                {s.cost === 0 ? <span style={{ color: 'var(--warn)', fontWeight: 600 }}>материалы не указаны</span> : 'материалы ' + rub(s.cost)}
              </span>
              <span class="status status-done" style={{ display: 'block', marginTop: 2 }}>Остаётся {rub(s.price - s.cost)}</span>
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
  const [cost, setCost] = useState(s?.cost ?? 0);
  const [minutes, setMinutes] = useState(s?.minutes ?? 30);
  const [askDelete, setAskDelete] = useState(false);
  const valid = name.trim().length > 0 && price > 0 && minutes >= 5;
  const perHour = minutes > 0 ? ((price - cost) / minutes) * 60 : 0;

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
      <div class="grid2">
        <MoneyInput id="svc-price" label="Цена" value={price} onInput={setPrice} />
        <MoneyInput id="svc-cost" label="Материалы" value={cost} onInput={setCost} />
      </div>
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
          <span>Остаётся {rub(price - cost)}</span>
          <b class="num">{rub(perHour)}/ч</b>
        </div>
      )}
      {cost > price && <p class="warn-text">Материалы дороже цены: работа в минус.</p>}
      {s && <p class="hint">Новая цена — только для новых записей. Уже записанные пациенты сохранят прежнюю.</p>}
      {s && (
        <button type="button" class="link-danger" onClick={() => setAskDelete(true)}>
          Удалить услугу
        </button>
      )}
    </Sheet>
  );
}
