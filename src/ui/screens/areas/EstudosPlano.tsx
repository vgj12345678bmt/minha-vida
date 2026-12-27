// Plano de estudos importado: por curso, por classificação, projeto e dias. Filtros simples.
import { RestartStudyCard } from '../../components/Study';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, dayWord, formatMinutes, h12, monthName, parseYmd } from '../../../core/dates';
const mondayOf = (d: string) => addDays(d, -((parseYmd(d).getDay() + 6) % 7));
import { expectedBy, splitTitle, taskTitle, isOpen, leftMin, noTime, isStudy, itemsOn, progressOf, progressText, paceFinish, type StudyItem } from '../../../core/study';
import * as S from '../../../db/study';
import { usePersistent } from '../../hooks';
import { StudyList, StudySheet, useStudy } from '../../components/Study';
import { PassOnSheet } from '../../components/HojeExtras';
import { useUI } from '../../ui';
import { setMastheadSub } from '../../ui';

type View = 'hoje' | 'cursos' | 'avulsos' | 'projeto';
type Filter = 'todos' | 'pendentes' | 'essencial' | 'complementar' | 'feitos';
const FILTERS: [Filter, string][] = [['pendentes', 'Pendentes'], ['todos', 'Todos'], ['essencial', 'Essenciais'], ['complementar', 'Complementares'], ['feitos', 'Feitos']];

export function Ring({ pct, size = 74 }: { pct: number; size?: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="ringbox" style={{ width: size, height: size }}>
      <svg viewBox="0 0 74 74" style={{ width: size, height: size }} aria-hidden="true">
        <circle cx="37" cy="37" r={r} fill="none" stroke="#e4e3dc" strokeWidth="7" />
        <circle cx="37" cy="37" r={r} fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(c * Math.min(100, pct)) / 100} ${c}`} />
      </svg>
      <b style={{ fontSize: size < 60 ? 13 : 17 }}>{pct}%</b>
    </div>
  );
}

export function ImportStudy({ again }: { again?: boolean }) {
  const ui = useUI();
  const ref = useRef<HTMLInputElement>(null);
  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const raw = JSON.parse(await f.text());
      const r = await S.importStudyFile(raw);
      const st = r.stored ? ` · ${r.stored} ${r.stored === 1 ? 'feita que saiu do plano ficou guardada' : 'feitas que saíram do plano ficaram guardadas'}` : '';
      ui.toast((r.newDates ? `Cronograma novo: o que faltava passou para as datas novas${r.kept ? ` · ${r.kept} com progresso preservado` : ''}` : `${r.study} temas e ${r.count - r.study} tarefas do projeto e revisões importados${r.kept ? ` · ${r.kept} com progresso preservado` : ''}`) + st, r.undo);
    } catch (e) {
      ui.toast(e instanceof Error && !(e instanceof SyntaxError) ? e.message : 'Não consegui ler este arquivo.');
    }
    if (ref.current) ref.current.value = '';
  };
  return (
    <>
      <input ref={ref} type="file" accept=".json,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} />
      {again ? (
        <button className="btn small" onClick={() => ref.current?.click()}>Importar de novo</button>
      ) : (
        <div className="card soft">
          <span className="label">Plano de estudos</span>
          <div className="ttl" style={{ marginTop: 4 }}>Importar meu plano</div>
          <p className="meta">Escolha o arquivo do seu plano (.json). Ele fica só neste aparelho e entra no seu backup. Importar de novo não apaga o que você já marcou.</p>
          <button className="btn primary" style={{ marginTop: 10 }} onClick={() => ref.current?.click()}>Escolher arquivo</button>
        </div>
      )}
    </>
  );
}

function applyFilter(list: StudyItem[], f: Filter, q: string) {
  const n = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const qq = n(q.trim());
  return list.filter((i) => {
    if (f === 'pendentes' && !isOpen(i)) return false;
    if (f === 'feitos' && isOpen(i)) return false;
    if (f === 'essencial' && i.priority !== 'essencial') return false;
    if (f === 'complementar' && i.priority !== 'complementar') return false;
    if (qq && !n(`${i.id} ${i.title} ${(i.topicos ?? []).join(' ')}`).includes(qq)) return false;
    return true;
  });
}

export function EstudosPlano({ today }: { today: string }) {
  const ui = useUI();
  const { items, meta, ready } = useStudy();
  const [view, setView] = usePersistent<View>('study:view2', 'hoje');
  const [passOn, setPassOn] = useState(false);
  const [filter, setFilter] = usePersistent<Filter>('study:filter', 'pendentes');
  const [q, setQ] = useState('');
  const [openSec, setOpenSec] = usePersistent<string | null>('study:open', null);
  const [detail, setDetail] = useState<StudyItem | null>(null);
  const study = useMemo(() => items.filter(isStudy), [items]);
  useEffect(() => {
    const f = () => { try { setView(JSON.parse(localStorage.getItem('mv:study:view2') ?? '"cursos"')); } catch { /* */ } setTimeout(() => document.getElementById('study-sections')?.scrollIntoView({ behavior: 'smooth' }), 80); };
    window.addEventListener('mv:study-view', f);
    return () => window.removeEventListener('mv:study-view', f);
  });
  const pn = meta?.goals.find((g) => g.key === 'projeto')?.name;
  const endTxt = meta ? `Termina em ${Number(meta.deadline.slice(8))} de ${monthName(Number(meta.deadline.slice(5, 7)) - 1)}` : 'Aulas e temas avulsos';
  useEffect(() => setMastheadSub('estudos', endTxt), [endTxt]);
  void pn;
  if (!ready) return null;
  if (!meta || !items.length) return <ImportStudy />;

  const p = progressOf(study);
  const rzAll = items.filter((i) => i.kind === 'projeto');
  // projeto sem cronograma (nenhuma tarefa pendente): some a aba e os números dele; o lembrete fica no Montar meu dia
  const rz = rzAll.some((i) => isOpen(i) || i.due || i.undated) ? rzAll : [];
  const hasCourses = study.some((i) => i.kind === 'aula');
  const views = (['hoje', 'cursos', 'avulsos', 'projeto'] as View[]).filter((v) => (v !== 'projeto' || rz.length > 0) && (v !== 'cursos' || hasCourses));
  const cur = (view === 'projeto' && !rz.length) || (view === 'cursos' && !hasCourses) ? 'hoje' : view;
  const exp = expectedBy(study, today);
  const copy = async () => {
    const txt = progressText(items, meta, today);
    try {
      await navigator.clipboard.writeText(txt);
      ui.toast('Progresso copiado. Cole na conversa com o Claude.');
    } catch {
      ui.toast('Não consegui copiar automaticamente.');
    }
  };
  const fmt = (d: string) => d.split('-').reverse().slice(0, 2).join('/');

  const sections: [string, StudyItem[]][] =
    view === 'cursos'
      ? meta.courses.map((c) => [c, study.filter((i) => i.course === c).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))])
      : view === 'avulsos'
        ? meta.groups.map((g) => [g, study.filter((i) => i.kind === 'avulso' && i.group === g).sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order)])
        : [];

  const mon = mondayOf(today);
  const inRange = (a: string, z: string) => study.filter((i) => i.date >= a && i.date <= z);
  const cnt = (l: StudyItem[]) => [l.filter((i) => !isOpen(i)).length, l.length] as const;
  const fin = paceFinish(study, today);
  const counts: [string, number, number][] = [
    ['Hoje', ...cnt(itemsOn(items, today).filter(isStudy))],
    ['Semana', ...cnt(inRange(mon, addDays(mon, 6)))],
    ['Mês', ...cnt(inRange(today.slice(0, 8) + '01', today.slice(0, 8) + '31'))],
  ];
  return (
    <div className="stack">
      <RestartStudyCard />
      <div className="seg" role="tablist" id="study-sections">
        {views.map((v) => (
          <button key={v} className={cur === v ? 'on' : ''} onClick={() => setView(v)}>{{ hoje: 'Hoje', cursos: 'Cursos', avulsos: 'Avulsos', projeto: pn ?? 'Projeto' }[v]}</button>
        ))}
      </div>
      <p className="meta tabhelp">{{
        hoje: 'O que é de hoje, na ordem. Toque para marcar, parar ou passar para outro dia.',
        projeto: rz.some((i) => i.due || i.undated) ? 'Cada entrega se marca sozinha e só fica feita quando você marcar. No dia, o projeto aparece como lembrete no Montar meu dia.' : 'As tarefas do seu projeto, em ordem: planejar, aplicar e executar.',
        cursos: 'As aulas de cada curso, na ordem do curso. Os filtros e a busca valem só aqui e em Avulsos.',
        avulsos: 'Temas soltos, sem curso. Ficam de preferência no dia das aulas do mesmo assunto.',
      }[cur]}</p>

      {(view === 'cursos' || view === 'avulsos') && (
        <>
          <div className="chips scroll">
            {FILTERS.map(([k, l]) => <button key={k} className={`chip${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}
          </div>
          <input type="search" placeholder={cur === 'cursos' ? 'Buscar nas aulas dos cursos' : 'Buscar nos temas avulsos'} value={q} onChange={(e) => setQ(e.target.value)} />
        </>
      )}

      {(view === 'cursos' || view === 'avulsos') && q.trim().length > 1 && sections.every(([, list]) => !applyFilter(list, filter, q).length) && (
        <div className="soft">
          Nada com "{q.trim()}" em {cur === 'cursos' ? 'Cursos' : 'Avulsos'}{filter !== 'todos' ? ` (filtro: ${FILTERS.find(([k]) => k === filter)?.[1]})` : ''}.{' '}
          <button className="link" onClick={() => { setView(view === 'cursos' ? 'avulsos' : 'cursos'); setFilter('todos'); }}>Procurar em {cur === 'cursos' ? 'Avulsos' : 'Cursos'}</button>
        </div>
      )}
      {sections.map(([name, list]) => {
        const shown = applyFilter(list, filter, q);
        const pr = progressOf(list);
        const open = openSec === name || q.trim().length > 1;
        if (q.trim() && !shown.length) return null;
        return (
          <div key={name} className="card">
            <button className="tap studysec" style={{ background: 'none', border: 0, padding: 0, width: '100%', textAlign: 'left' }} onClick={() => setOpenSec(open && openSec === name ? null : name)}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="ttl">{name}</span>
                <span className="meta">{pr.done}/{pr.total}</span>
              </div>
              <div className="progress"><div style={{ width: `${pr.pct}%` }} /></div>
            </button>
            {open && (shown.length ? <StudyList items={shown} onOpen={setDetail} date={today} showDate /> : <p className="meta">Nada neste filtro.</p>)}
          </div>
        );
      })}

      {cur === 'projeto' && rz.some((i) => i.due || i.undated) && <ProjChecklist items={rz} today={today} onOpen={setDetail} />}
      {cur === 'projeto' && !rz.some((i) => i.due || i.undated) && (
        <div className="card">
          <p className="meta" style={{ marginTop: 0 }}>Planejar, aplicar ao projeto e mandar ao Codex são passos separados. Só fica feito quando você marcar.</p>
          {(['planejar', 'aplicar', 'executar'] as const).map((st) => {
            const l = rz.filter((i) => i.step === st);
            const next = l.filter(isOpen).sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order).slice(0, 5);
            return (
              <div key={st} style={{ marginTop: 10 }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="grouplabel">{{ planejar: 'Planejar', aplicar: 'Aplicar ao projeto', executar: 'Codex: enviar, testar e corrigir' }[st]}</span>
                  <span className="meta">{l.length - l.filter(isOpen).length}/{l.length}</span>
                </div>
                <StudyList items={next} onOpen={setDetail} date={today} showDate plain />
              </div>
            );
          })}
        </div>
      )}

      {cur === 'hoje' && (() => {
        // casos do cronograma que ficaram de antes vêm primeiro, em ordem
        const before = items.filter((i) => i.noReflow && isOpen(i) && i.date < today).sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
        // o projeto tem a própria aba: aqui fica só o estudo
        const day = [...before, ...itemsOn(items, today)].filter((i) => i.kind !== 'projeto' || !(i.due || i.undated));
        const open = day.filter(isOpen);
        return (
          <div className="card">
            {day.length ? (
              <div className="livro estlist">
                {[...day].sort((x, y) => Number(!isOpen(x)) - Number(!isOpen(y)) || (x.time ?? '99').localeCompare(y.time ?? '99') || x.date.localeCompare(y.date) || x.order - y.order).map((i) => {
                  const sub = i.date < today ? `De ${fmt(i.date)}` : i.pergunta ?? splitTitle(i.title).subject ?? i.note ?? (i.topicos?.length ? `${i.topicos.length} subtópicos` : undefined);
                  const left = i.status === 'parcial' && i.minutesLeft ? i.minutesLeft : i.minutes;
                  return (
                    <div key={i.id} className={`acw${isOpen(i) ? '' : ' fe'}`}>
                      <div className="ac">
                        <button className="acb" onClick={() => setDetail(i)}>
                          {i.time && <span className="ach">{h12(i.time)}</span>}
                          <span className="acn"><span className="nm">{taskTitle(i)}</span>{sub && <span className="sj">{sub}</span>}{i.status === 'parcial' && <span className="sj">Parei aqui{i.stoppedAt ? `: ${i.stoppedAt}` : ''}</span>}</span>
                          <span className="acm">{isOpen(i) ? (noTime(i) ? '' : `${left} min`) : 'feito'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : <p className="meta">Nada do plano para hoje.</p>}
            {open.some((i) => leftMin(i) > 0) && <p className="pace">Falta {formatMinutes(open.reduce((s2, i) => s2 + leftMin(i), 0))}{fin ? <> · nesse ritmo, você termina em <b>{fmt(fin)}</b></> : null}</p>}
            {open.length > 0 && <button className="li" onClick={() => setPassOn(true)}>Passar o que falta</button>}
          </div>
        );
      })()}
      <div className="card">
        <div className="sf-count">
          {counts.map(([l, d, t]) => <div key={l}><span>{l}</span><b>{d} de {t}</b></div>)}
        </div>
        <div className="meta" style={{ marginTop: 6 }}>{p.done} de {p.total} temas · {formatMinutes(p.doneMin)} de {formatMinutes(p.min)}{rz.length ? ` · ${pn ?? 'Projeto'} ${rz.filter((i) => !isOpen(i)).length} de ${rz.length}` : ''}. Pelo plano original, até hoje seriam {exp}%.</div>
        <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
          <button className="btn small" onClick={copy}>Copiar meu progresso</button>
          <ImportStudy again />
        </div>
      </div>
      {passOn && <PassOnSheet date={today} onClose={() => setPassOn(false)} />}
      <p className="meta" style={{ textAlign: 'center' }}>Plano importado em {fmt(new Date(meta.importedAt).toISOString().slice(0, 10))} · {dayWord(today, today)}</p>
      {detail && <StudySheet item={items.find((i) => i.id === detail.id) ?? detail} all={items} date={today} onClose={() => setDetail(null)} />}
    </div>
  );
}

const BOOK = ['#E4C178', '#8FB8D8', '#9CC7AE', '#F2B9A0', '#D7A98A', '#A9C4E0', '#B5D6BF', '#E6CF8E', '#E3B9C2', '#C4CFA6', '#D8C3A5'];

/** Estante: cada livro é um curso e enche, na própria cor, conforme ela estuda. */
// eslint-disable-next-line react-refresh/only-export-components
export function Bookshelf({ books, onOpen }: { books: { key: string; name: string; pct: number }[]; onOpen: (k: string) => void }) {
  const tall = [100, 82, 96, 88, 92, 84, 98, 86, 94, 80, 90];
  return (
    <div className="shelfcard">
      <div className="shelf" role="list">
        {books.map((b, i) => {
          const c = BOOK[i % BOOK.length];
          return (
            <button key={b.key} role="listitem" className="book" style={{ height: `${tall[i % tall.length]}%` }} onClick={() => onOpen(b.key)} aria-label={`${b.name}: ${b.pct}% feito`}>
              <span className="cover" style={{ background: `color-mix(in srgb, ${c} 26%, #fff)` }}>
                <span className="fill" style={{ height: `${b.pct}%`, background: c }} />
                <span className="bands"><i /><i /></span>
                <span className="spine">{b.name}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="shelfboard" />
      <div className="pcts">{books.map((b) => <span key={b.key}>{b.pct}%</span>)}</div>
    </div>
  );
}

/** Checklist do projeto com vencimento fixo: atrasados no alto, Hoje / Pendentes / Concluídos e progresso por dia, categoria e total. */
function ProjChecklist({ items, today, onOpen }: { items: StudyItem[]; today: string; onOpen: (i: StudyItem) => void }) {
  const [tab, setTab] = usePersistent<'hoje' | 'pendentes' | 'feitos'>('study:projtab', 'hoje');
  const [showCats, setShowCats] = useState(false);
  const list = items.filter((i) => i.due || i.undated).sort((a, b) => a.originalDate.localeCompare(b.originalDate) || a.order - b.order);
  const noDates = list.every((i) => i.undated);
  if (noDates) return <ProjNoDates list={list} today={today} onOpen={onOpen} />;
  const done = (l: StudyItem[]) => l.filter((i) => !isOpen(i)).length;
  const late = list.filter((i) => isOpen(i) && i.originalDate < today);
  const due = list.reduce((m, i) => (i.due! > m ? i.due! : m), '');
  const fmt = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
  const days = [...new Set(list.map((i) => i.originalDate))];
  const cats = [...new Set(list.map((i) => i.area ?? 'Outros'))];
  const byDayCat = (l: StudyItem[]) =>
    [...new Set(l.map((i) => i.originalDate))].map((d) => {
      const ofDay = l.filter((i) => i.originalDate === d);
      return [d, [...new Set(ofDay.map((i) => i.area ?? 'Outros'))].map((c) => [c, ofDay.filter((i) => (i.area ?? 'Outros') === c)] as const)] as const;
    });
  const shown = tab === 'hoje' ? list.filter((i) => i.originalDate === today || (i.date === today && !isOpen(i))) : tab === 'pendentes' ? list.filter((i) => isOpen(i) && i.originalDate >= today) : list.filter((i) => !isOpen(i));
  const allDone = list.length > 0 && done(list) === list.length;
  return (
    <div className="stack projck">
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span className="grouplabel">Total</span>
          <span className="meta">{done(list)} de {list.length}{due ? ` · vence ${fmt(due)}` : ''}</span>
        </div>
        <div className="projbar" aria-hidden="true"><span style={{ width: `${list.length ? (100 * done(list)) / list.length : 0}%` }} /></div>
        <div className="projdays">
          {days.map((d) => { const l = list.filter((i) => i.originalDate === d); return (
            <div key={d} className={`projday${d === today ? ' now' : ''}${d < today && done(l) < l.length ? ' late' : ''}`}><b>{fmt(d)}</b><span>{done(l)}/{l.length}</span></div>
          ); })}
        </div>
        <button className="link" style={{ marginTop: 8 }} onClick={() => setShowCats(!showCats)} aria-expanded={showCats}>{showCats ? 'Esconder' : 'Ver'} o progresso por categoria</button>
        {showCats && (
          <div className="projcats">
            {cats.map((c) => { const l = list.filter((i) => (i.area ?? 'Outros') === c); return <div key={c} className="row" style={{ justifyContent: 'space-between' }}><span>{c}</span><span className="meta">{done(l)}/{l.length}</span></div>; })}
          </div>
        )}
      </div>
      {late.length > 0 && (
        <div className="card projlate">
          <span className="grouplabel">Atrasados · {late.length}</span>
          <p className="meta" style={{ margin: '2px 0 6px' }}>O vencimento continua {fmt(due)}. Aparecem primeiro nas sugestões do Montar meu dia, em ordem.</p>
          <StudyList items={late} onOpen={onOpen} date={today} showDate plain />
        </div>
      )}
      <div className="seg" role="tablist">
        {(['hoje', 'pendentes', 'feitos'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ hoje: 'Hoje', pendentes: 'Pendentes', feitos: 'Concluídos' }[t]}</button>)}
      </div>
      {!shown.length && <p className="meta" style={{ textAlign: 'center' }}>{tab === 'feitos' ? 'Nada marcado ainda.' : allDone ? 'Tudo entregue.' : tab === 'hoje' ? 'Nada previsto para hoje.' : 'Nada pendente daqui para frente.'}</p>}
      {byDayCat(shown).map(([d, groups]) => (
        <div key={d} className="card">
          {tab !== 'hoje' && <span className="grouplabel">{dayWord(d, today)} · {fmt(d)}</span>}
          {groups.map(([c, l]) => (
            <div key={c} style={{ marginTop: 8 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}><span className="projcat">{c}</span><span className="meta">{done(l)}/{l.length}</span></div>
              <StudyList items={l} onOpen={onOpen} date={today} plain />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Checklist do projeto sem datas: progresso total e por categoria, Pendentes e Concluídos, na ordem do arquivo. */
function ProjNoDates({ list, today, onOpen }: { list: StudyItem[]; today: string; onOpen: (i: StudyItem) => void }) {
  const [tab, setTab] = usePersistent<'pendentes' | 'feitos'>('study:projtab2', 'pendentes');
  const done = (l: StudyItem[]) => l.filter((i) => !isOpen(i)).length;
  const cats = [...new Set(list.map((i) => i.area ?? 'Outros'))];
  const shown = list.filter((i) => (tab === 'feitos' ? !isOpen(i) : isOpen(i)));
  return (
    <div className="stack projck">
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span className="grouplabel">Total</span>
          <span className="meta">{done(list)} de {list.length}</span>
        </div>
        <div className="projbar" aria-hidden="true"><span style={{ width: `${list.length ? (100 * done(list)) / list.length : 0}%` }} /></div>
        <div className="projcats">
          {cats.map((c) => { const l = list.filter((i) => (i.area ?? 'Outros') === c); return <div key={c} className="row" style={{ justifyContent: 'space-between' }}><span>{c}</span><span className="meta">{done(l)}/{l.length}</span></div>; })}
        </div>
      </div>
      <div className="seg" role="tablist">
        {(['pendentes', 'feitos'] as const).map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ pendentes: `Pendentes · ${list.length - done(list)}`, feitos: `Concluídos · ${done(list)}` }[t]}</button>)}
      </div>
      {!shown.length && <p className="meta" style={{ textAlign: 'center' }}>{tab === 'feitos' ? 'Nada marcado ainda.' : 'Tudo entregue.'}</p>}
      {cats.map((c) => { const l = shown.filter((i) => (i.area ?? 'Outros') === c); return l.length ? (
        <div key={c} className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}><span className="projcat">{c}</span><span className="meta">{done(list.filter((i) => (i.area ?? 'Outros') === c))}/{list.filter((i) => (i.area ?? 'Outros') === c).length}</span></div>
          <StudyList items={l} onOpen={onOpen} date={today} plain />
        </div>
      ) : null; })}
    </div>
  );
}
