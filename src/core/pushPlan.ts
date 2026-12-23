// Quais avisos o servidor deve mandar e quando. Recalculado a cada mudança;
// o servidor sempre troca a lista inteira, então avisos velhos somem sozinhos.
import { alarmBlocks, neutralTitle } from './ics';
import { tsOf } from './dates';
import type { Jar } from './jar';
import type { DayPlan } from './types';

export interface PushItem { at: number; title: string; body: string; tag: string }

export function pushItems(opts: {
  plans: DayPlan[];
  now: number;
  dayStartHour: number;
  sleepTime: string;
  jar?: Jar;
  woke: boolean;
  before?: number;
  sleepPrep?: number;
}): PushItem[] {
  const { now, dayStartHour } = opts;
  const before = opts.before ?? 10;
  const sleepPrep = opts.sleepPrep ?? 45;
  const out: PushItem[] = [];
  // Cada aviso tem etiqueta própria: com a mesma etiqueta, o iPhone troca o anterior em silêncio, sem tocar.
  const add = (at: number, title: string, body: string, tag: string) => { if (at > now + 30_000) out.push({ at, title, body, tag: `${tag}-${Math.round(at / 60_000)}`.slice(0, 64) }); };
  for (const plan of opts.plans) {
    for (const b of alarmBlocks(plan)) {
      const t = neutralTitle(b);
      add(tsOf(plan.date, b.start, dayStartHour) - before * 60_000, `Daqui a ${before} min: ${t}`, 'Toque para abrir o Farol.', `antes-${b.id}`.slice(0, 60));
    }
    const sleep = plan.blocks.find((b) => b.category === 'sono');
    const sleepAt = tsOf(plan.date, sleep?.start ?? opts.sleepTime, dayStartHour);
    if (sleepPrep > 0) add(sleepAt - sleepPrep * 60_000, `Daqui a ${sleepPrep} min você vai dormir`, 'Vai se ajeitando.', `dormir-${plan.date}`);
  }
  const jar = opts.jar;
  if (jar && opts.woke) {
    const cur = jar.current;
    if (cur?.running && cur.block) {
      const t = neutralTitle(cur.block);
      if (cur.remaining > 0) add(now + cur.remaining * 60_000, `Era para terminar ${t} agora`, 'O que você está fazendo?', 'previsto');
      add(now + Math.max(cur.remaining, 0) * 60_000 + 15 * 60_000, `Passou do previsto: ${t}`, 'Já terminou? Marque no Farol ou registre o tempo.', 'previsto2');
    } else if (cur?.block && opts.plans[0]) {
      const since = jar.enrolandoSince ?? tsOf(opts.plans[0].date, '00:00', 0) + cur.begin * 60_000;
      const at = Math.max(since + 15 * 60_000, now + 60_000);
      if (at - since <= 90 * 60_000) add(at, 'O que você está fazendo?', `Próximo: ${neutralTitle(cur.block)}. Não precisa do dia inteiro, só do próximo passo.`, 'enrolando');
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 150);
}
