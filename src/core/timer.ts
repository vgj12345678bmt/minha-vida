import type { AppEvent } from './types';

export interface TimerState {
  running: boolean;
  paused: boolean;
  activeMs: number; // tempo efetivo (sem pausas)
  pauseMs: number;
  startedAt?: number;
  endedAt?: number;
  lastPauseAt?: number;
  pauseCount: number;
}

/**
 * Calcula o tempo de uma atividade a partir dos eventos gravados com horário.
 * Não depende de relógio rodando: fechar o app não perde nada.
 */
export function computeTimer(events: AppEvent[], blockId: string, now: number): TimerState {
  const evs = events
    .filter((e) => e.blockId === blockId && !e.undone && ['start', 'pause', 'resume', 'finish'].includes(e.type))
    .sort((a, b) => a.ts - b.ts);
  let activeMs = 0;
  let pauseMs = 0;
  let runningSince: number | undefined;
  let pausedSince: number | undefined;
  let startedAt: number | undefined;
  let endedAt: number | undefined;
  let pauseCount = 0;
  for (const e of evs) {
    if (e.type === 'start') {
      if (startedAt === undefined) startedAt = e.ts;
      if (pausedSince !== undefined) {
        pauseMs += e.ts - pausedSince;
        pausedSince = undefined;
      }
      if (runningSince === undefined) runningSince = e.ts;
      endedAt = undefined;
    } else if (e.type === 'pause') {
      if (runningSince !== undefined) {
        activeMs += e.ts - runningSince;
        runningSince = undefined;
        pausedSince = e.ts;
        pauseCount++;
      }
    } else if (e.type === 'resume') {
      if (pausedSince !== undefined) {
        pauseMs += e.ts - pausedSince;
        pausedSince = undefined;
      }
      if (runningSince === undefined) runningSince = e.ts;
    } else if (e.type === 'finish') {
      if (runningSince !== undefined) activeMs += e.ts - runningSince;
      if (pausedSince !== undefined) pauseMs += e.ts - pausedSince;
      runningSince = undefined;
      pausedSince = undefined;
      endedAt = e.ts;
    }
  }
  const running = runningSince !== undefined;
  const paused = pausedSince !== undefined;
  if (running) activeMs += now - (runningSince as number);
  if (paused) pauseMs += now - (pausedSince as number);
  return { running, paused, activeMs, pauseMs, startedAt, endedAt, lastPauseAt: pausedSince, pauseCount };
}
