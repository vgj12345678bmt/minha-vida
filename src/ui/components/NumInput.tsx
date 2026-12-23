// Campo de número que deixa apagar tudo (o 0 não fica preso) e seleciona o valor ao tocar,
// para digitar por cima sem precisar apagar.
import { useState, type InputHTMLAttributes } from 'react';

export function NumInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const { value, onChange, onFocus, onBlur, inputMode, ...rest } = props;
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === undefined || value === null ? '' : String(value));
  return (
    <input
      {...rest}
      type="text"
      inputMode={inputMode ?? 'decimal'}
      pattern="[0-9]*[.,]?[0-9]*"
      value={shown}
      onFocus={(e) => { setDraft(shown); e.currentTarget.select(); onFocus?.(e); }}
      onBlur={(e) => { setDraft(null); onBlur?.(e); }}
      onChange={(e) => {
        const v = e.target.value.replace(',', '.').replace(/[^0-9.]/g, '');
        setDraft(v);
        e.target.value = v;
        onChange?.(e);
      }}
    />
  );
}
