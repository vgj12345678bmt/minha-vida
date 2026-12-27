// Plano de estudos na tela Hoje: uma tarefa por vez, o resto recolhido.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayWord, formatMinutes, h12, logicalDate } from '../../core/dates';
import { isOpen, itemsOn, leftMin, noTime, loadOf, nextTask, planStartPassed, shortWhileWaiting, subtasks, taskTitle, type StudyItem } from '../../core/study';
import { db } from '../../db/db';
import * as S from '../../db/study';
import { useUI } from '../ui';
import { IconCheck } from '../icons';
import { Sheet } from './Sheet';

const KIND_LABEL: Record<StudyItem['kind'], string> = { aula: 'Aula', avulso: 'Tema avulso', projeto: 'Projeto', revisao: 'Revisão' };
const STEP_LABEL: Record<string, string> = { planejar: 'Planejar', aplicar: 'Aplicar ao projeto', executar: 'Codex', testar: 'Testar', comando: 'Comando' };
export const RZ_STAGES = ['Enviei ao Codex', 'O retorno chegou', 'Testando'] as const;

export function kindLabel(i: StudyItem) {
  if (i.kind === 'aula') return i.course ?? 'Aula';
  if (i.kind === 'projeto') return 'Projeto · ' + (i.parte ?? (i.step ? STEP_LABEL[i.step] ?? i.step : ''));
  if (i.kind === 'avulso') return i.group ?? 'Tema avulso';
  return KIND_LABEL[i.kind];
}

export function useStudy() {
  const items = useLiveQuery(async () => (await db.studyItems.toArray()).filter((i) => !i.outOfPlan), [], undefined);
  const meta = useLiveQuery(() => db.studyMeta.get('main'), [], undefined);
  return { items: items ?? [], meta, ready: items !== undefined };
}

function useDone() {
  const ui = useUI();
  return {
    done: (i: StudyItem) => ui.run(() => S.markDone(i.id), `Feito: ${i.id}`),
    skip: (i: StudyItem, date: string) => ui.run(() => S.notToday(i.id, date), `${i.id} continua pendente`),
  };
}

/** Cartão da tela Hoje. Só aparece se o plano foi importado. */
export function StudyCard({ date, compact, onlyBehind }: { date: string; compact?: boolean; onlyBehind?: boolean }) {
  const ui = useUI();
  const { items, meta } = useStudy();
  const [stop, setStop] = useState<StudyItem | null>(null);
  const [detail, setDetail] = useState<StudyItem | null>(null);
  const [showAll, setShowAll] = useState(false);
  const { done, skip } = useDone();
  if (!meta || !items.length) return null;

  const yesterday = addDays(date, -1);
  const behind = items.filter((i) => i.date < date && isOpen(i));
  const day = itemsOn(items, date);
  const open = day.filter(isOpen);
  const t = nextTask(items, date);
  const holiday = meta.days.find((d) => d.date === date)?.holiday;
  const info = meta.days.find((d) => d.date === date);
  const waiting = t?.kind === 'projeto' && t.stage === RZ_STAGES[0] ? shortWhileWaiting(items, date) : undefined;
  const closeDay = (d: string) =>
    ui.run(async () => {
      const { result, undo } = await S.closeStudyDay(d);
      ui.toast(`${result.moved.length} pendência(s) remarcada(s)${result.overloaded.length ? ` · ${result.overloaded.length} dia(s) cheio(s)` : ''}`, undo);
    });

  return (
    <div className="study">
      {behind.length > 0 && (
        <div className="card soft studyclose">
          <div className="ttl">{behind.length === 1 ? 'Ficou 1 tarefa' : `Ficaram ${behind.length} tarefas`} de {dayWord(behind.reduce((m, i) => (i.date > m ? i.date : m), behind[0].date), date)}</div>
          <div className="meta">Elas continuam pendentes. Reorganizar coloca cada uma no dia com menos carga, sem mudar a ordem dos cursos.</div>
          <button className="btn small primary" style={{ marginTop: 10 }} onClick={() => closeDay(yesterday)}>Reorganizar pendências</button>
        </div>
      )}

      {onlyBehind ? null : holiday ? (
        <div className="card soft"><span className="label">Estudos</span><div className="ttl">{holiday}: dia livre</div></div>
      ) : t ? (
        <div className={`focus studyfocus${compact ? ' compact' : ''}`}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="pill">{t.priority === 'complementar' ? 'Complementar' : 'Estudo de hoje'}</span>
            <span className="meta">{open.length} de {day.length} · {formatMinutes(loadOf(items, date))}</span>
          </div>
          <button className="studytitle" onClick={() => setDetail(t)}>
            <span className="meta">{t.kind === 'aula' ? 'Aula' : kindLabel(t)}</span>
            <h2>{taskTitle(t)}</h2>
          </button>
          <p>
            {t.status === 'parcial' ? `Retomar de: ${t.stoppedAt ?? 'onde parou'} · faltam ${formatMinutes(leftMin(t))}` : formatMinutes(t.minutes)}
            {t.time ? ` · às ${h12(t.time)}` : ''}
            {t.kind !== 'projeto' && t.pergunta ? ` · ${t.pergunta}` : ''}
          </p>
          <Subtasks item={t} />
          {t.kind === 'projeto' && t.step === 'executar' && (
            <div className="chips scroll" style={{ margin: '4px 0 6px' }}>
              {RZ_STAGES.map((s) => (
                <button key={s} className={`chip${t.stage === s ? ' on' : ''}`} onClick={() => ui.run(() => S.setStage(t.id, t.stage === s ? undefined : s), t.stage === s ? 'Etapa desmarcada' : s)}>{s}</button>
              ))}
            </div>
          )}
          {waiting && (
            <button className="card soft tap waitbox" onClick={() => setDetail(waiting)}>
              <span className="label">Enquanto o Codex trabalha</span>
              <div className="ttl">{taskTitle(waiting)}</div>
              <div className="meta">{formatMinutes(leftMin(waiting))}</div>
            </button>
          )}
          <button className="btn big primary" onClick={() => done(t)}>Feito</button>
          <div className="actions3">
            <button className="btn small" onClick={() => setStop(t)}>Parei aqui</button>
            <button className="btn small" onClick={() => skip(t, date)}>Não fiz</button>
          </div>
        </div>
      ) : day.length ? (
        <div className="card soft"><span className="label">Estudos</span><div className="ttl">Tudo de hoje marcado como feito.</div></div>
      ) : null}

      {!onlyBehind && !holiday && day.length > 1 && (
        <div className="after">
          <button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Recolher o resto do dia' : `Ver o resto do dia (${open.length > 0 ? open.length - (t ? 1 : 0) : 0} pendentes)`}</button>
          {showAll && (
            <>
              {info?.trilha && <div className="meta" style={{ margin: '2px 0 6px' }}>Trilha: {info.trilha}</div>}
              <StudyList items={day.filter((i) => i.id !== t?.id)} onOpen={setDetail} date={date} />
              <button className="btn small" style={{ marginTop: 8 }} onClick={() => closeDay(date)}>Fechar o dia de estudos</button>
            </>
          )}
        </div>
      )}
      {stop && <StopSheet item={stop} onClose={() => setStop(null)} />}
      {detail && <StudySheet item={items.find((i) => i.id === detail.id) ?? detail} all={items} date={date} onClose={() => setDetail(null)} />}
    </div>
  );
}

/** Lista com seções: essencial, projeto, complementares no fim. */
export function StudyList({ items, onOpen, date, showDate, plain }: { items: StudyItem[]; onOpen: (i: StudyItem) => void; date: string; showDate?: boolean; plain?: boolean }) {
  const ui = useUI();
  const secs: [string, StudyItem[]][] = [
    ['Essencial', items.filter((i) => i.kind !== 'projeto' && i.priority !== 'complementar')],
    ['Projeto', items.filter((i) => i.kind === 'projeto')],
    ['Complementares', items.filter((i) => i.kind !== 'projeto' && i.priority === 'complementar')],
  ];
  return (
    <div className="stack tight">
      {secs.filter(([, l]) => l.length).map(([name, l]) => (
        <div key={name}>
          {!plain && <span className="grouplabel">{name}</span>}
          {l.map((i) => (
            <div key={i.id} className={`li studyli${i.status === 'feito' ? ' done' : ''}`}>
              <button
                className={`check${i.status === 'feito' ? ' on' : ''}`}
                aria-label={i.status === 'feito' ? 'Desmarcar' : 'Marcar como feito'}
                onClick={() => ui.run(() => (i.status === 'feito' ? S.markPending(i.id) : S.markDone(i.id)), i.status === 'feito' ? `${i.id} voltou a pendente` : `Feito: ${i.id}`)}
              >
                {i.status === 'feito' && <IconCheck />}
              </button>
              <button className="grow studyrow" onClick={() => onOpen(i)}>
                <span className="ttl">{i.time ? <b className="studytime">{h12(i.time)}</b> : null}{i.kind === 'projeto' && i.group ? i.title : taskTitle(i)}</span>
                <span className="meta">
                  {i.kind === 'projeto' && i.group ? i.group : !noTime(i) && i.minutes > 0 ? formatMinutes(leftMin(i) || i.minutes) : ''}
                  {i.kind === 'projeto' && subtasks(i).length ? ` · ${(i.subsDone ?? []).length} de ${subtasks(i).length} ${subtasks(i).length === 1 ? 'passo' : 'passos'}` : ''}
                  {i.status === 'parcial' ? ' · parcial' : ''}
                  {showDate ? ` · ${i.undated ? 'sem data' : dayWord(i.date, date)}` : ''}
                  {i.date !== i.originalDate && !i.undated ? ' · remarcada' : ''}
                </span>
              </button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function StopSheet({ item, onClose }: { item: StudyItem; onClose: () => void }) {
  const ui = useUI();
  const STEPS = item.kind === 'projeto' ? ['Planejando', 'Enviado ao Codex', 'Testando', 'Corrigindo'] : ['Abertura', 'Explicação', 'Prática', 'Questões', 'Correção', 'Caderno'];
  const [where, setWhere] = useState(item.stoppedAt ?? '');
  const [left, setLeft] = useState(item.minutesLeft ?? Math.max(5, Math.round(leftMin(item) / 2 / 5) * 5));
  return (
    <Sheet onClose={onClose} title="Parei aqui">
      <p className="meta">{taskTitle(item)}</p>
      <span className="label">Onde parei</span>
      <div className="chips" style={{ margin: '6px 0 8px' }}>
        {STEPS.map((s) => <button key={s} className={`chip${where === s ? ' on' : ''}`} onClick={() => setWhere(s)}>{s}</button>)}
      </div>
      <input type="text" placeholder="Ou escreva (ex.: questão 3)" value={where} onChange={(e) => setWhere(e.target.value)} />
      <span className="label" style={{ display: 'block', marginTop: 12 }}>Quanto falta</span>
      <div className="stepper" style={{ marginTop: 6 }}>
        <button aria-label="Menos 5 minutos" onClick={() => setLeft(Math.max(5, left - 5))}>−</button>
        <span style={{ minWidth: 70 }}>{formatMinutes(left)}</span>
        <button aria-label="Mais 5 minutos" onClick={() => setLeft(left + 5)}>+</button>
      </div>
      <button className="btn big primary" style={{ marginTop: 14 }} onClick={() => { ui.run(() => S.stoppedHere(item.id, where, left), 'Guardado onde você parou'); onClose(); }}>Guardar</button>
    </Sheet>
  );
}

export function StudySheet({ item, all, date, onClose }: { item: StudyItem; all: StudyItem[]; date: string; onClose: () => void }) {
  const ui = useUI();
  const [stop, setStop] = useState(false);
  const [newDate, setNewDate] = useState(item.undated ? '' : item.date);
  const rel = (item.related ?? []).map((r) => ({ ...r, it: all.find((x) => x.id === r.id) })).filter((r) => r.it);
  const fmt = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
  return (
    <Sheet onClose={onClose} title={item.id} full>
      <span className="meta">{kindLabel(item)}{item.module ? ` · ${item.module}` : ''}{item.cenario ? ` · ${item.cenario}` : ''}</span>
      <h2 style={{ margin: '6px 0 8px' }}>{item.kind === 'projeto' ? taskTitle(item) : item.title}</h2>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <span className={`badge${item.priority === 'complementar' ? ' grey' : ''}`}>{item.priority === 'complementar' ? 'Complementar' : 'Essencial'}</span>
        {item.minutes > 0 && !noTime(item) && <span className="badge grey">{formatMinutes(item.minutes)}</span>}
        <span className={`badge${item.status === 'feito' ? '' : item.status === 'parcial' ? ' warn' : ' grey'}`}>{item.status === 'feito' ? 'Feito' : item.status === 'parcial' ? `Parcial · faltam ${formatMinutes(leftMin(item))}` : 'Pendente'}</span>
      </div>
      {item.stoppedAt && item.status === 'parcial' && <p className="note">Parei em: {item.stoppedAt}</p>}
      {item.objetivo && <><span className="label studylabel">Objetivo</span><p>{item.objetivo}</p></>}
      {item.pergunta && <><span className="label studylabel">Pergunta central</span><p>{item.pergunta}</p></>}
      {subtasks(item).length ? <><span className="label studylabel">{item.kind === 'projeto' ? 'Passos' : item.noReflow ? 'Subtópicos' : 'Tópicos'}</span><Subtasks item={item} /></> : null}
      {item.pratica && <><span className="label studylabel">Prática</span><p>{item.pratica}</p></>}
      {item.linkProj && <><span className="label studylabel">Entregas do projeto relacionadas</span><p className="meta">{item.linkProj}. Uma não marca a outra.</p></>}
      {item.note && <><span className="label studylabel">Texto do plano</span><p className="meta">{item.title} — {item.note}</p></>}
      <span className="label studylabel">Horário (opcional)</span>
      <div className="row" style={{ marginTop: 6 }}>
        <input type="time" style={{ flex: 1 }} value={item.time ?? ''} onChange={(e) => ui.run(() => S.setTime(item.id, e.target.value), e.target.value ? `${item.id} às ${e.target.value}` : 'Horário tirado')} />
        {item.time && <button className="btn small" onClick={() => ui.run(() => S.setTime(item.id, ''), 'Horário tirado')}>Tirar</button>}
      </div>
      {rel.length > 0 && (
        <>
          <span className="label studylabel">Também visto em</span>
          {rel.map((r) => <p key={r.id} className="meta">{taskTitle(r.it!)} ({r.kind}{r.it!.status === 'feito' ? ', já feito' : ''})</p>)}
        </>
      )}
      <span className="label studylabel">Data</span>
      {item.undated ? <p className="meta">Sem data: fica no checklist, em ordem. Se quiser, escolha um dia.</p> : <p className="meta">
        Prevista para {fmt(item.originalDate)}{item.date !== item.originalDate ? ` · agora em ${fmt(item.date)} (${dayWord(item.date, date)})` : ` (${dayWord(item.date, date)})`}
        {item.moves?.length ? ` · remarcada ${item.moves.length}x` : ''}
      </p>}
      <div className="row" style={{ marginTop: 6 }}>
        <input type="date" style={{ flex: 1 }} value={newDate} onChange={(e) => setNewDate(e.target.value)} />
        <button className="btn small" disabled={!newDate || newDate === item.date} onClick={() => ui.run(() => S.moveTo(item.id, newDate), `${item.id} agora em ${fmt(newDate)}`)}>Mudar data</button>
      </div>
      <div className="btnrow two">
        {item.status === 'feito' ? (
          <button className="btn" onClick={() => ui.run(() => S.markPending(item.id), `${item.id} voltou a pendente`)}>Desmarcar feito</button>
        ) : (
          <button className="btn primary" onClick={() => { ui.run(() => S.markDone(item.id), `Feito: ${item.id}`); onClose(); }}>Feito</button>
        )}
        {item.status !== 'feito' && <button className="btn" onClick={() => setStop(true)}>Parei aqui</button>}
      </div>
      {stop && <StopSheet item={item} onClose={() => setStop(false)} />}
    </Sheet>
  );
}

/** Passos/tópicos marcáveis um a um. Marcar todos não conclui a tarefa: você toca em Feito. */
export function Subtasks({ item }: { item: StudyItem }) {
  const ui = useUI();
  const subs = subtasks(item);
  if (!subs.length) return null;
  const done = new Set(item.subsDone ?? []);
  return (
    <div className="subtasks">
      {subs.map((x) => (
        <button key={x} className={`subtask${done.has(x) ? ' on' : ''}`} onClick={() => ui.run(() => S.toggleSub(item.id, x), done.has(x) ? 'Passo desmarcado' : 'Passo marcado')}>
          <span className={`check${done.has(x) ? ' on' : ''}`}>{done.has(x) && <IconCheck />}</span>
          <span>{x}</span>
        </button>
      ))}
    </div>
  );
}

/** O plano de estudos começou num dia que já passou e nada foi marcado: oferecer recomeçar. */
export function RestartStudyCard() {
  const ui = useUI();
  const settings = useLiveQuery(() => db.settings.get('main'), []);
  const items = useLiveQuery(() => db.studyItems.toArray(), [], []);
  const meta = useLiveQuery(() => db.studyMeta.get('main'), []);
  if (!settings || !meta || !items.length) return null;
  const today = logicalDate(Date.now(), settings.dayStartHour);
  const first = planStartPassed(items, today);
  if (!first) return null;
  const hr = new Date().getHours();
  if (first === today && hr >= settings.dayStartHour && hr < 20) return null;
  const tomorrow = addDays(today, 1);
  const dm = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
  return (
    <div className="card restartcard">
      <h3>Recomeçar o plano de estudos?</h3>
      <p className="meta">{first < today ? `Ele começava em ${dm(first)} e nada foi marcado ainda.` : 'Nada foi marcado ainda.'} Tudo é redistribuído até o prazo, na ordem dos cursos, sem cortar nada.</p>
      <div className="row" style={{ gap: 8, marginTop: 10 }}>
        {first < today && <button className="btn primary grow" onClick={() => ui.run(() => S.restartStudyPlan(today), `Plano recomeça hoje, ${dm(today)}`)}>A partir de hoje ({dm(today)})</button>}
        <button className={`btn grow${first < today ? '' : ' primary'}`} onClick={() => ui.run(() => S.restartStudyPlan(tomorrow), `Plano recomeça em ${dm(tomorrow)}`)}>A partir de {dm(tomorrow)}</button>
      </div>
    </div>
  );
}

/** Dentro do pote: detalhes da aula que é a atividade de agora (sem repetir o cartão). */
export function StudyNow({ id, date, compact }: { id: string; date: string; compact?: boolean }) {
  const { items } = useStudy();
  const [stop, setStop] = useState<StudyItem | null>(null);
  const [detail, setDetail] = useState(false);
  const t = items.find((i) => i.id === id);
  if (!t) return null;
  if (compact) return (
    <>
      <button className="li" onClick={() => setDetail(true)}>{t.kind === 'aula' ? 'Ver a aula' : t.topicos?.length ? 'Ver os subtópicos' : 'Ver detalhes'}</button>
      {detail && <StudySheet item={t} all={items} date={date} onClose={() => setDetail(false)} />}
    </>
  );
  const meta = [t.status === 'parcial' ? `Retomar de: ${t.stoppedAt ?? 'onde parou'}` : '', t.kind !== 'projeto' && t.pergunta ? t.pergunta : ''].filter(Boolean).join(' · ');
  return (
    <div className="studynow">
      {meta && <p className="studyq">{meta}</p>}
      <Subtasks item={t} />
      <div className="linkrow" style={{ justifyContent: 'center' }}>
        <button className="link" onClick={() => setStop(t)}>Parei aqui</button>
        <button className="link" onClick={() => setDetail(true)}>Ver a aula</button>
      </div>
      {stop && <StopSheet item={stop} onClose={() => setStop(null)} />}
      {detail && <StudySheet item={t} all={items} date={date} onClose={() => setDetail(false)} />}
    </div>
  );
}
