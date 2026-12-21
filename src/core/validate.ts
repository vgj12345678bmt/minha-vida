// Validação imediata dos formulários: o erro aparece enquanto digita e o botão Salvar fica desligado.

export const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

/** "8:00, 20:00" → ['08:00','20:00']; aponta horário inválido ou repetido. */
export function parseTimes(text: string): { times: string[]; error?: string } {
  const parts = text.split(/[,;\s]+/).map((t) => t.trim()).filter(Boolean);
  if (!parts.length) return { times: [], error: 'Informe ao menos um horário, por exemplo 08:00.' };
  const bad = parts.find((t) => !TIME_RE.test(t));
  if (bad) return { times: [], error: `“${bad}” não é um horário válido. Use de 00:00 a 23:59.` };
  const times = parts.map((t) => t.padStart(5, '0'));
  const dup = times.find((t, i) => times.indexOf(t) !== i);
  if (dup) return { times: [], error: `O horário ${dup} está repetido.` };
  return { times: [...times].sort() };
}

/**
 * Número opcional digitado pelo usuário. Aceita vírgula decimal.
 * Retorna error quando o texto não é número ou sai dos limites.
 */
export function checkNum(v: string | number | undefined, o: { min?: number; max?: number; int?: boolean; required?: boolean; label?: string; minExclusive?: boolean } = {}): string | undefined {
  const label = o.label ?? 'O valor';
  if (v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v))) return o.required ? `${label} é obrigatório.` : typeof v === 'number' ? `${label} precisa ser um número.` : undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n)) return `${label} precisa ser um número.`;
  if (o.int && !Number.isInteger(n)) return `${label} precisa ser um número inteiro.`;
  if (o.min !== undefined && (o.minExclusive ? n <= o.min : n < o.min)) return o.minExclusive ? `${label} precisa ser maior que ${o.min}.` : `${label} não pode ser menor que ${o.min}.`;
  if (o.max !== undefined && n > o.max) return `${label} não pode passar de ${o.max}.`;
  return undefined;
}

/** Primeiro erro de uma lista (ou undefined). */
export const firstError = (...errs: (string | undefined)[]) => errs.find(Boolean);
