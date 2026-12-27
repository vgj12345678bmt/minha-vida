// Mapa das metas de estudo: cada meta no centro, as etapas em trilha, com a porcentagem de cada uma.
import { formatMinutes, daysBetween } from '../../core/dates';
import { currentCourse, expectedBy, isOpen, isStudy, nextTask, progressOf, taskTitle } from '../../core/study';
import { Ring } from '../screens/areas/EstudosPlano';
import { useUI } from '../ui';
import { useStudy } from './Study';

function openStudy(view: string, sec: string | null) {
  try {
    localStorage.setItem('mv:study:view2', JSON.stringify(view === 'dias' ? 'hoje' : view));
    localStorage.setItem('mv:study:open', JSON.stringify(sec));
  } catch {
    /* sem armazenamento: abre na visão padrão */
  }
}

export function StudyGoalsMap({ today }: { today: string }) {
  const ui = useUI();
  const { items, meta } = useStudy();
  if (!meta || !items.length) return null;
  const study = items.filter(isStudy);
  const rzAll = items.filter((i) => i.kind === 'projeto');
  // Sem nenhuma tarefa do projeto pendente, o projeto não aparece aqui (vira só sugestão no Montar meu dia).
  const rz = rzAll.some(isOpen) ? rzAll : [];
  const p = progressOf(study);
  const exp = expectedBy(study, today);
  const pr = progressOf(rz);
  const prExp = expectedBy(rz, today);
  const cur = currentCourse(items, meta.courses);
  const left = Math.max(0, daysBetween(today, meta.deadline));
  const go = (view: string, sec: string | null) => {
    openStudy(view, sec);
    ui.goPage('estudos');
  };
  const nextRz = nextTask(rz, today) ?? rz.filter(isOpen).sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order)[0];
  const goals = meta.goals.length ? meta.goals : [{ key: 'r1', name: 'Estudos' }, { key: 'projeto', name: 'Projeto' }];

  return (
    <div className="goalmap" style={{ marginBottom: 16 }}>
      <div className="card">
        <div className="studyhead">
          <Ring pct={p.pct} />
          <div>
            <span className="label">{goals[0].name} · faltam {left} dias</span>
            <div className="ttl" style={{ marginTop: 2 }}>{p.done} de {p.total} temas</div>
            <div className="meta">Pelo plano, até hoje seriam {exp}% · você está em {p.pct}%</div>
          </div>
        </div>
        <div className="trail">
          {meta.courses.map((c) => {
            const l = study.filter((i) => i.course === c);
            const cp = progressOf(l);
            const done = cp.done === cp.total && cp.total > 0;
            return (
              <button key={c} className={`station${done ? ' done' : c === cur ? ' now' : ''}`} onClick={() => go('cursos', c)}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="ttl">{c}{c === cur ? ' · agora' : ''}</span>
                  <span className="meta">{cp.pct}% · {cp.done}/{cp.total}</span>
                </div>
                {c === cur && <div className="progress"><div style={{ width: `${cp.pct}%` }} /></div>}
              </button>
            );
          })}
          {meta.groups.length > 0 && (() => {
            const l = study.filter((i) => i.kind === 'avulso');
            const ap = progressOf(l);
            return (
              <button className="station" onClick={() => go('avulsos', null)}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="ttl">Temas avulsos (em paralelo)</span>
                  <span className="meta">{ap.pct}% · {ap.done}/{ap.total}</span>
                </div>
              </button>
            );
          })()}
        </div>
      </div>

      {rz.length > 0 && (
        <div className="card">
          <div className="studyhead">
            <Ring pct={pr.pct} />
            <div>
              <span className="label">{goals[1]?.name ?? 'Projeto'}</span>
              <div className="ttl" style={{ marginTop: 2 }}>{pr.done} de {pr.total} passos</div>
              <div className="meta">Pelo plano, até hoje seriam {prExp}% · {formatMinutes(pr.min - pr.doneMin)} pela frente</div>
            </div>
          </div>
          <div className="trail">
            {(['planejar', 'aplicar', 'executar'] as const).map((st) => {
              const l = rz.filter((i) => i.step === st);
              const sp = progressOf(l);
              if (!l.length) return null;
              return (
                <button key={st} className={`station${sp.done === sp.total && sp.total ? ' done' : ''}`} onClick={() => go('projeto', null)}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="ttl">{{ planejar: 'Planejar', aplicar: 'Aplicar ao projeto', executar: 'Codex: enviar, testar, corrigir' }[st]}</span>
                    <span className="meta">{sp.pct}% · {sp.done}/{sp.total}</span>
                  </div>
                </button>
              );
            })}
          </div>
          {nextRz && <p className="meta" style={{ marginBottom: 0 }}>Próximo: {taskTitle(nextRz)}</p>}
        </div>
      )}
    </div>
  );
}
