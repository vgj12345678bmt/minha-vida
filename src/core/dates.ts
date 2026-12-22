// Datas locais e "dia lógico": o dia do app vira às `dayStartHour` (padrão 4h),
// para que dormir às 2h ou um plantão noturno não quebrem o dia.

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(date: string, n: number): string {
  const d = parseYmd(date);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function logicalDate(now: Date | number, dayStartHour = 4): string {
  const d = new Date(typeof now === 'number' ? now : now.getTime());
  d.setHours(d.getHours() - dayStartHour);
  return ymd(d);
}

export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function fromMin(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/**
 * Minutos desde a meia-noite do dia lógico. Horários antes de dayStartHour
 * pertencem ao fim do dia lógico (ex.: 01:00 vira 25:00).
 */
export function dayMin(hhmm: string, dayStartHour = 4): number {
  const m = toMin(hhmm);
  return m < dayStartHour * 60 ? m + 1440 : m;
}

/** Timestamp de um horário HH:MM dentro de um dia lógico. */
export function tsOf(date: string, hhmm: string, dayStartHour = 4): number {
  const d = parseYmd(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime() + dayMin(hhmm, dayStartHour) * 60000;
}

/** Minutos do dia lógico correspondentes ao instante `now`. */
export function nowDayMin(now: number, date: string, _dayStartHour = 4): number {
  const base = parseYmd(date);
  base.setHours(0, 0, 0, 0);
  return Math.floor((now - base.getTime()) / 60000);
}

export function hhmmOfTs(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function weekdayName(date: string): string {
  return WEEKDAYS[parseYmd(date).getDay()];
}

export function longDate(date: string): string {
  const d = parseYmd(date);
  const w = WEEKDAYS[d.getDay()];
  return `${w.charAt(0).toUpperCase()}${w.slice(1)} · ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
}

export function monthName(m: number): string {
  return MONTHS[m];
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatMinutes(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86400000);
}

/** "hoje", "amanhã", "ontem" ou "quinta, 24/12": nunca chama de amanhã um dia que não é amanhã. */
export function dayWord(date: string, today: string): string {
  if (date === today) return 'hoje';
  if (date === addDays(today, 1)) return 'amanhã';
  if (date === addDays(today, -1)) return 'ontem';
  const d = parseYmd(date);
  return `${WEEKDAYS[d.getDay()].split('-')[0]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** Exibição em 12 h, como ela pediu: "14:05" vira "2:05", "00:30" vira "12:30". Guardar continua em HH:MM. */
export function h12(hhmm: string | undefined | null): string {
  if (!hhmm) return '';
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]) % 12 || 12;
  return `${h}:${m[2]}`;
}

/** Minutos do dia (pode passar de 24 h) em 12 h. */
export function t12(min: number): string {
  return h12(fromMin(min));
}

/** Hora de um instante, em 12 h. */
export function clock12(ts?: number): string {
  return ts ? h12(hhmmOfTs(ts)) : '–';
}
