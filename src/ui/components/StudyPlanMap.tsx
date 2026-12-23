// Mapa das aulas: o objetivo no centro e o que fazer todo dia, toda semana e todo mês até o prazo,
// calculado do plano que ela importou (o que falta dividido pelos dias que ainda dá para estudar).
import { daysBetween } from '../../core/dates';
import { isOpen, isStudy, itemsOn, leftMin, progressOf, progressText, viableDays } from '../../core/study';
import { useUI } from '../ui';
import { hoursText } from './Book';
import { useStudy } from './Study';

export function StudyPlanMap({ today }: { today: string }) {
  const ui = useUI();
  const { items, meta } = useStudy();
  if (!meta || !items.length) return <p className="empty">Importe o plano de estudos em Menu › Estudos para ver o mapa.</p>;
  const days = Math.max(1, viableDays(meta, today).length);
  const open = items.filter(isOpen);
  const aulas = open.filter((i) => i.kind === 'aula').length;
  const avulsos = open.filter((i) => i.kind === 'avulso').length;
  const projeto = open.filter((i) => i.kind === 'projeto').length;
  const revis = open.filter((i) => i.kind === 'revisao').length;
  const min = open.reduce((n, i) => n + leftMin(i), 0);
  const per = (n: number, d: number) => Math.ceil((n / days) * d);
  const name = meta.goals.find((g) => g.key !== 'projeto')?.name ?? 'Estudos';
  const pname = meta.goals.find((g) => g.key === 'projeto')?.name ?? 'Projeto';
  const p = progressOf(items.filter(isStudy));
  const todayList = itemsOn(items, today);
  const todayDone = todayList.filter((i) => !isOpen(i)).length;
  const weeksLeft = Math.max(1, Math.ceil(daysBetween(today, meta.deadline) / 7));
  const rows = (d: number): [string, string][] => [
    ...(aulas ? [[`${per(aulas, d)} ${per(aulas, d) === 1 ? 'aula' : 'aulas'}`, 'na ordem dos cursos'] as [string, string]] : []),
    ...(avulsos ? [[`${per(avulsos, d)} ${per(avulsos, d) === 1 ? 'tema avulso' : 'temas avulsos'}`, 'em paralelo'] as [string, string]] : []),
    ...(projeto ? [[`${per(projeto, d)} ${per(projeto, d) === 1 ? 'tarefa' : 'tarefas'} de ${pname}`, ''] as [string, string]] : []),
    ...(revis && d >= 7 ? [[`${per(revis, d)} ${per(revis, d) === 1 ? 'revisão' : 'revisões'}`, ''] as [string, string]] : []),
  ];
  return (
    <div className="studymap">
      <div className="card smcenter">
        <h2>{name}</h2>
        <p className="meta">{p.done} de {p.total} temas · {p.pct}% · faltam {days} dias de estudo até {meta.deadline.split('-').reverse().slice(0, 2).join('/')}</p>
        <p className="meta">Hoje: {todayDone} de {todayList.length} feitos · cerca de {hoursText(Math.round(min / days))} por dia</p>
      </div>
      {([['Todo dia', 1], ['Toda semana', 7], ['Todo mês', 30]] as [string, number][]).map(([label, d]) => (
        <div key={label} className="card smnode">
          <div className="idxhead" style={{ marginTop: 0 }}>{label}</div>
          <div className="idx">
            {rows(Math.min(d, days)).map(([a, b]) => (
              <div key={a} className="idxrow"><span className="name">{a}</span><span className="lead" /><span className="end">{b}</span></div>
            ))}
            {label === 'Toda semana' && <div className="idxrow"><span className="name">Conferir o progresso</span><span className="lead" /><span className="end">domingo</span></div>}
            {label === 'Todo mês' && weeksLeft < 5 && <p className="meta">Faltam menos de 5 semanas: o mês é o que resta até o prazo.</p>}
          </div>
        </div>
      ))}
      <div className="linkrow">
        <button className="btn small" onClick={async () => { try { await navigator.clipboard.writeText(progressText(items, meta, today)); ui.toast('Progresso copiado. Cole na conversa com o Claude.'); } catch { ui.toast('Não consegui copiar automaticamente.'); } }}>Copiar meu progresso</button>
        <button className="link" onClick={() => { ui.setTab('mais'); ui.goPage('estudos'); }}>Abrir a estante de estudos</button>
      </div>
    </div>
  );
}
