import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { logicalDate } from '../core/dates';
import { db } from '../db/db';

export function useNow(intervalMs = 15000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    const onVis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [intervalMs]);
  return now;
}

export function useSettings() {
  return useLiveQuery(() => db.settings.get('main'), [], null);
}

export function useToday(now: number, dayStartHour = 4) {
  return logicalDate(now, dayStartHour);
}

export function usePlan(date: string) {
  return useLiveQuery(() => db.plans.get(date), [date]);
}

export function useDayEvents(date: string) {
  return useLiveQuery(() => db.events.where('date').equals(date).toArray(), [date], []);
}

/** Estado que sobrevive a fechar o app ou trocar de tela. */
export function usePersistent<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem('mv:' + key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = (nv: T) => {
    setV(nv);
    try {
      localStorage.setItem('mv:' + key, JSON.stringify(nv));
    } catch {
      /* armazenamento cheio: mantém só em memória */
    }
  };
  return [v, set];
}
