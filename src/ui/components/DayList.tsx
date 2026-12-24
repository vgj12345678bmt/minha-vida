// Hoje como lista simples: horário, nome e duração. A de agora em destaque;
// o que não cabe mais no dia fica cinza, no fim. Enrolando e Passou do previsto contam ao vivo.
import { t12, h12 } from '../../core/dates';
import type { Jar, JarLayer } from '../../core/jar';
import { dur } from './TimeJar';

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000)), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
};

export function DayList({ jar, sleepLabel, runningLeftMs, onTap }: { jar: Jar; sleepLabel: string; runningLeftMs?: number; onTap: (l: JarLayer) => void }) {
  const inside = jar.layers.filter((l) => !l.over);
  const over = jar.layers.filter((l) => l.over);
  const row = (l: JarLayer) => {
    const cur = l === jar.current;
    const right = l.over ? dur(l.duration) : l.running ? (jar.overrunMs > 0 ? `previsto ${dur(l.duration)}` : runningLeftMs !== undefined ? `faltam ${clock(runningLeftMs)}` : dur(l.duration)) : dur(l.duration);
    return (
      <button key={l.key} className={`dl${cur ? ' now' : ''}${l.over ? ' off' : ''}${l.dose ? ' dose' : ''}`} onClick={() => onTap(l)}
        aria-label={`${l.dose ? h12(l.dose.time) : t12(l.begin)}, ${l.title}, ${l.over ? 'não cabe mais hoje' : right}${cur ? ', agora' : ''}`}>
        <span className="dlt">{l.dose ? h12(l.dose.time) : l.over ? '' : t12(l.begin)}</span>
        <span className="dln">{l.title}</span>
        <span className="dld">{right}</span>
      </button>
    );
  };
  return (
    <div className="daylist">
      {jar.enrolandoMs > 0 && <div className="dlchip" role="timer">Enrolando <b>{clock(jar.enrolandoMs)}</b></div>}
      {jar.overrunMs > 0 && <div className="dlchip" role="timer">Passou do previsto <b>{clock(jar.overrunMs)}</b></div>}
      {inside.map(row)}
      <div className="dl sleep"><span className="dlt">{sleepLabel}</span><span className="dln">Dormir</span><span className="dld" /></div>
      {over.length > 0 && (
        <>
          <p className="dloff">Não cabe mais hoje</p>
          {over.map(row)}
        </>
      )}
      <p className="dldone">Já feito hoje: {jar.doneCount}</p>
    </div>
  );
}
