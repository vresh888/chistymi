// Переключатель «Аллергия: не знаю / нет / есть» и поле «на что».

export interface AllergyValue {
  allergy?: boolean | undefined;
  allergyNote?: string | undefined;
}

export function AllergyField({ id, value, onChange }: { id: string; value: AllergyValue; onChange: (v: AllergyValue) => void }) {
  const opts: [string, boolean | undefined][] = [
    ['Не знаю', undefined],
    ['Нет', false],
    ['Да, аллергик', true],
  ];
  return (
    <div class="field">
      <span id={id + '-l'}>Аллергия</span>
      <div class="tri" role="radiogroup" aria-labelledby={id + '-l'}>
        {opts.map(([label, v]) => (
          <button
            type="button"
            role="radio"
            aria-checked={value.allergy === v}
            class={'tri-btn' + (value.allergy === v ? ' on' : '') + (v === true ? ' danger' : '')}
            onClick={() => onChange({ ...value, allergy: v })}
          >
            {label}
          </button>
        ))}
      </div>
      {value.allergy === true && (
        <input
          id={id + '-note'}
          aria-label="На что аллергия"
          autoComplete="off"
          placeholder="На что: например, лидокаин, пенициллин"
          value={value.allergyNote ?? ''}
          onInput={(e) => onChange({ ...value, allergyNote: (e.target as HTMLInputElement).value })}
        />
      )}
    </div>
  );
}

/** Красная звёздочка рядом с именем аллергика. */
export function AllergyStar() {
  return (
    <span class="allergy-star" title="Аллергик" aria-label="Аллергик" role="img">
      ★
    </span>
  );
}
