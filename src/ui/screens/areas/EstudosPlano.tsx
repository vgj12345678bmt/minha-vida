// Plano de estudos importado: por curso, por classificação, projeto e dias. Filtros simples.
import { RestartStudyCard, StudyCard } from '../../components/Study';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, dayWord, formatMinutes, parseYmd, weekdayName } from '../../../core/dates';
const mondayOf = (d: string) => addDays(d, -((parseYmd(d).getDay() + 6) % 7));
import { expectedBy, isOpen, isStudy, itemsOn, loadOf, progressOf, progressText, viableDays, paceFinish, type StudyItem } from '../../../core/study';
import * as S from '../../../db/study';
import { usePersistent } from '../../hooks';
import { StudyList, StudySheet, useStudy } from '../../components/Study';
import { useUI } from '../../ui';
import { setMastheadSub } from '../../ui';

type View = 'cursos' | 'avulsos' | 'projeto' | 'dias';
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
      ui.toast(`${r.study} temas e ${r.count - r.study} tarefas do projeto e revisões importados${r.kept ? ` · ${r.kept} com progresso preservado` : ''}`, r.undo);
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
  const [view, setView] = usePersistent<View>('study:view', 'projeto');
  const [filter, setFilter] = usePersistent<Filter>('study:filter', 'pendentes');
  const [q, setQ] = useState('');
  const [openSec, setOpenSec] = usePersistent<string | null>('study:open', null);
  const [detail, setDetail] = useState<StudyItem | null>(null);
  const [dayOpen, setDayOpen] = useState<string | null>(null);
  const study = useMemo(() => items.filter(isStudy), [items]);
  useEffect(() => {
    const f = () => { try { setView(JSON.parse(localStorage.getItem('mv:study:view') ?? '"cursos"')); } catch { /* */ } setTimeout(() => document.getElementById('study-sections')?.scrollIntoView({ behavior: 'smooth' }), 80); };
    window.addEventListener('mv:study-view', f);
    return () => window.removeEventListener('mv:study-view', f);
  });
  const pn = meta?.goals.find((g) => g.key === 'projeto')?.name;
  useEffect(() => setMastheadSub('estudos', pn ? `Aulas, avulsos e ${pn}` : 'Aulas e temas avulsos'), [pn]);
  if (!ready) return null;
  if (!meta || !items.length) return <ImportStudy />;

  const p = progressOf(study);
  const rz = items.filter((i) => i.kind === 'projeto');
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

  const books = [
    ...meta.courses.map((c) => ({ key: c, name: c, list: study.filter((i) => i.course === c), view: 'cursos' as View })),
    { key: '__avulsos', name: 'Temas avulsos', list: study.filter((i) => i.kind === 'avulso'), view: 'avulsos' as View },
  ].filter((b) => b.list.length);

  const mon = mondayOf(today);
  const inRange = (a: string, z: string) => study.filter((i) => i.date >= a && i.date <= z);
  const cnt = (l: StudyItem[]) => [l.filter((i) => !isOpen(i)).length, l.length] as const;
  const todayList = itemsOn(items, today).filter(isStudy);
  const todayDone = todayList.filter((i) => !isOpen(i)).length;
  const todayOpen = todayList.length - todayDone;
  const fin = paceFinish(study, today);
  const counts: [string, number, number][] = [
    ['Hoje', ...cnt(itemsOn(items, today).filter(isStudy))],
    ['Semana', ...cnt(inRange(mon, addDays(mon, 6)))],
    ['Mês', ...cnt(inRange(today.slice(0, 8) + '01', today.slice(0, 8) + '31'))],
  ];
  return (
    <div className="stack">
      <div className="card studyfront">
        <div className="sf-top">
          <div className="minijar" aria-hidden="true">
            {todayOpen > 0 && <i className="mj-now">agora</i>}
            {Array.from({ length: Math.min(todayDone, 6) }).map((_, k) => <i key={k} className="mj-done">✓</i>)}
          </div>
          <div className="sf-main"><RestartStudyCard /><StudyCard date={today} /></div>
        </div>
      </div>
      <div className="sf-count">
        {counts.slice(1).map(([l, d, t]) => <div key={l} className="card"><span>{l}</span><b>{d} de {t}</b></div>)}
      </div>
      <p className="pace">{fin ? <>Nesse ritmo, você termina em <b>{fmt(fin)}</b>{fin > meta.deadline ? <> (o prazo é {fmt(meta.deadline)})</> : null}.</> : 'Ainda não há histórico suficiente para estimar quando você termina. Depois de alguns dias marcando, a data aparece aqui.'}</p>
      <div className="card">
        <div className="newshead"><h2>Minha estante</h2><button className="link" onClick={() => document.getElementById('study-sections')?.scrollIntoView({ behavior: 'smooth' })}>Ver todos</button></div>
        <Bookshelf books={books.map((b) => ({ key: b.key, name: b.name, pct: progressOf(b.list).pct }))} onOpen={(k) => { const b = books.find((x) => x.key === k)!; setView(b.view); setOpenSec(b.view === 'cursos' ? b.key : null); setTimeout(() => document.getElementById('study-sections')?.scrollIntoView({ behavior: 'smooth' }), 50); }} />
      </div>
      <div className="card">
        <div className="studyhead">
          <Ring pct={p.pct} />
          <div>
            <span className="label">Até {fmt(meta.deadline)}</span>
            <div className="ttl" style={{ marginTop: 2 }}>{p.done} de {p.total} temas feitos</div>
            <div className="meta">{formatMinutes(p.doneMin)} de {formatMinutes(p.min)} · Projeto {rz.filter((i) => !isOpen(i)).length} de {rz.length}</div>
            <div className="meta">Pelo plano original, até hoje seriam {exp}%.</div>
          </div>
        </div>
        <div className="row" style={{ marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
          <button className="btn small primary" onClick={copy}>Copiar meu progresso</button>
          <ImportStudy again />
        </div>
      </div>

      <div className="seg" role="tablist" id="study-sections">
        {(['projeto', 'dias', 'cursos', 'avulsos'] as View[]).map((v) => (
          <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{{ cursos: 'Cursos', avulsos: 'Avulsos', projeto: 'Projeto', dias: 'Dias' }[v]}</button>
        ))}
      </div>
      <p className="meta tabhelp">{{
        projeto: 'As tarefas do seu projeto, em ordem: planejar, aplicar e executar.',
        dias: 'O que cai em cada dia até o prazo. Toque num dia para ver as aulas e temas dele.',
        cursos: 'As aulas de cada curso, na ordem do curso. Os filtros e a busca valem só aqui e em Avulsos.',
        avulsos: 'Temas soltos, sem curso. Ficam de preferência no dia das aulas do mesmo assunto.',
      }[view]}</p>

      {view !== 'dias' && view !== 'projeto' && (
        <>
          <div className="chips scroll">
            {FILTERS.map(([k, l]) => <button key={k} className={`chip${filter === k ? ' on' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}
          </div>
          <input type="search" placeholder={view === 'cursos' ? 'Buscar nas aulas dos cursos' : 'Buscar nos temas avulsos'} value={q} onChange={(e) => setQ(e.target.value)} />
        </>
      )}

      {(view === 'cursos' || view === 'avulsos') && q.trim().length > 1 && sections.every(([, list]) => !applyFilter(list, filter, q).length) && (
        <div className="soft">
          Nada com "{q.trim()}" em {view === 'cursos' ? 'Cursos' : 'Avulsos'}{filter !== 'todos' ? ` (filtro: ${FILTERS.find(([k]) => k === filter)?.[1]})` : ''}.{' '}
          <button className="link" onClick={() => { setView(view === 'cursos' ? 'avulsos' : 'cursos'); setFilter('todos'); }}>Procurar em {view === 'cursos' ? 'Avulsos' : 'Cursos'}</button>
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

      {view === 'projeto' && (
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

      {view === 'dias' && (
        <div className="card">
          <p className="meta" style={{ marginTop: 0 }}>Carga que falta em cada dia até o prazo. Dias acima de {formatMinutes(meta.overloadMin)} aparecem como cheios: nada é escondido.</p>
          {viableDays(meta, today).map((d) => {
            const day = itemsOn(items, d);
            const total = day.reduce((s, i) => s + i.minutes, 0);
            const left = loadOf(items, d);
            const over = left > meta.overloadMin;
            const max = Math.max(total, meta.overloadMin, 1);
            return (
              <div key={d}>
                <button className={`daybar${over ? ' over' : ''}`} onClick={() => setDayOpen(dayOpen === d ? null : d)}>
                  <span className="d">{d === today ? 'Hoje' : `${weekdayName(d).slice(0, 3)} ${fmt(d)}`}</span>
                  <span className="bar2"><i style={{ width: `${((total - left) / max) * 100}%` }} /><i className="p" style={{ width: `${(left / max) * 100}%` }} /></span>
                  <span className="n">{formatMinutes(left)}{over ? ' · cheio' : ''}</span>
                </button>
                {dayOpen === d && <div style={{ padding: '6px 0 10px' }}><StudyList items={day} onOpen={setDetail} date={today} /></div>}
              </div>
            );
          })}
          {items.some((i) => isOpen(i) && i.date < today) && <p className="note">Há tarefas de dias anteriores ainda pendentes. Use "Reorganizar pendências" na tela Hoje.</p>}
        </div>
      )}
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
