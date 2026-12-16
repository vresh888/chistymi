// Поле для суммы в рублях: цифровая клавиатура на iPhone, пустое поле = 0.

interface Props {
  label: string;
  value: number;
  onInput: (n: number) => void;
  id: string;
}

export function MoneyInput({ label, value, onInput, id }: Props) {
  return (
    <label class="field" for={id}>
      {label}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9 ]*"
        autoComplete="off"
        value={value ? String(value) : ''}
        placeholder="0"
        onInput={(e) => {
          const digits = (e.currentTarget as HTMLInputElement).value.replace(/\D/g, '');
          onInput(digits ? Number(digits) : 0);
        }}
      />
    </label>
  );
}
