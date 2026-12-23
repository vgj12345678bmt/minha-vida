import { h12 } from './dates';
import { addDays, dayMin, pad, parseYmd } from './dates';
import type { DayPlan, PlanBlock } from './types';

function stamp(date: string, minutes: number): string {
  const d = parseYmd(date);
  d.setHours(0, 0, 0, 0);
  d.setMinutes(minutes);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}

function esc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
}

/** Blocos que merecem alarme no Calendário: âncoras e compromissos fixos (sem o sono). */
export function alarmBlocks(plan: DayPlan): PlanBlock[] {
  return plan.blocks.filter((b) => b.status === 'planned' && b.category !== 'sono' && !b.inside);
}

/** Texto discreto para a tela bloqueada: cuidados de saúde aparecem só como "Autocuidado". */
export function neutralTitle(b: PlanBlock): string {
  if (b.category === 'autocuidado' && !/^banho/i.test(b.title)) return `Autocuidado · ${h12(b.start)}`;
  return b.title;
}

/**
 * Gera um arquivo .ics com os alarmes do dia. O Calendário do iPhone toca esses alertas
 * sem internet. UID estável por dia+bloco para reimportar sem duplicar (quando o app de calendário respeita UID).
 */
export function buildIcs(plan: DayPlan, wakeTime: string | undefined, dayStartHour = 4, opts: { before?: number; sleepPrep?: number } = {}): string {
  const before = opts.before ?? 10;
  const sleepPrep = opts.sleepPrep ?? 45;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FAROL//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  const now = new Date();
  const dtstamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
  const add = (uid: string, title: string, startMin: number, dur: number, early = 0, note?: string, endNote?: string) => {
    const dur2 = Math.max(5, dur);
    // minutos além de 24h caem no dia seguinte do calendário
    const dateFor = (m: number) => (m >= 1440 ? addDays(plan.date, 1) : plan.date);
    const norm = (m: number) => (m >= 1440 ? m - 1440 : m);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}@minhavida`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${stamp(dateFor(startMin), norm(startMin))}`,
      `DTEND:${stamp(dateFor(startMin + dur2), norm(startMin + dur2))}`,
      `SUMMARY:${esc(title)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(note ?? title)}`,
      early ? `TRIGGER:-PT${early}M` : 'TRIGGER:PT0M',
      'END:VALARM',
      ...(endNote ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(endNote)}`, 'TRIGGER;RELATED=END:PT0M', 'END:VALARM'] : []),
      'END:VEVENT',
    );
  };
  if (wakeTime) add(`${plan.date}-acordar`, 'Acordar · abrir o Farol', dayMin(wakeTime, dayStartHour), 5);
  for (const b of alarmBlocks(plan)) {
    const t = neutralTitle(b);
    add(`${plan.date}-${b.sourceBlockId ?? b.id}`, t, dayMin(b.start, dayStartHour), b.duration, before, `Daqui a ${before} min: ${t}`, b.duration >= 15 ? `Era para terminar ${t} agora. O que você está fazendo?` : undefined);
  }
  const sleep = plan.blocks.find((b) => b.category === 'sono');
  if (sleep && sleepPrep > 0) {
    const m = dayMin(sleep.start, dayStartHour) - sleepPrep;
    add(`${plan.date}-preparar-dormir`, `Daqui a ${sleepPrep} min você vai dormir. Vai se ajeitando.`, m, 5);
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
