// Montar meu dia (v18), sempre em 6 passos: 1 compromisso, 2 que tal marcar, 3 passos dos objetivos,
// 4 estudos, 5 desafio, 6 seu dia. Nada entra sozinho: o plano de estudos só dá sugestões, em ordem.
// Tempo e horário já vêm definidos e ela muda. Banho, almoço e jantar vêm incluídos e podem sair.
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, fromMin, logicalDate, parseYmd } from '../../core/dates';
import { newId } from '../../core/ids';
import type { Category, PlanBlock, Settings } from '../../core/types';
import { isOpen, leftMin, splitTitle, taskTitle, type StudyItem } from '../../core/study';

const PROJ_STEP_MIN = 30;
const projStepsPref = () => { const n = Number(localStorage.getItem('mv:projSteps')); return n >= 1 && n <= 12 ? n : 2; };
import * as A from '../../db/actions';
import * as M from '../../db/modules';
import { db } from '../../db/db';
import { useUI } from '../ui';
import { dur } from './TimeJar';
import { Collapse, partOf } from './HojeLivro';

interface Sug { title: string; duration: number; category: Category; sub?: string }
const STEPS = ['compromisso', 'marcar', 'objetivos', 'estudos', 'desafio', 'seu dia'];
const WD = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MARCAR = ['unha', 'sobrancelha', 'laser', 'dermatologista', 'dentista', 'cabelo'];
const EXEMPLOS: { area: string; items: Sug[] }[] = [
  { area: 'Cuidar do corpo', items: [{ title: 'Academia', duration: 60, category: 'treino' }, { title: 'Caminhada', duration: 30, category: 'treino' }, { title: 'Exercício em casa', duration: 15, category: 'treino' }] },
  { area: 'Ler por prazer', items: [{ title: 'Leitura', duration: 10, category: 'lazer' }, { title: 'Terminar um capítulo', duration: 30, category: 'lazer' }] },
];
const FALTOU: Sug[] = [
  { title: 'Pausa', duration: 15, category: 'descanso' }, { title: 'Banho', duration: 20, category: 'autocuidado' }, { title: 'Lazer', duration: 60, category: 'lazer' },
  { title: 'Café da manhã', duration: 20, category: 'alimentacao' }, { title: 'Lanche', duration: 15, category: 'alimentacao' }, { title: 'Arrumar a casa', duration: 30, category: 'outro' },
];
const PINNED_TITLES = /^(banho da manhã|almoço|jantar)$/i;

type B = PlanBlock & { pinned?: boolean; late?: boolean };

/** Encaixa o que não tem hora fixa nos espaços livres, na ordem em que ela escolheu. */
export function pack(blocks: B[], wake: string, ds: number): B[] {
  const fixed = blocks.filter((b) => b.pinned || b.kind === 'fixed' || b.category === 'sono' || b.status !== 'planned');
  const free = blocks.filter((b) => !fixed.includes(b));
  const busy = fixed.filter((b) => b.category !== 'sono').map((b) => [dayMin(b.start, ds), dayMin(b.start, ds) + b.duration] as [number, number]).sort((a, b) => a[0] - b[0]);
  let t = dayMin(wake, ds);
  const out: B[] = [...fixed];
  for (const b of free) {
    for (;;) {
      const hit = busy.find(([s, e]) => t < e && t + b.duration > s);
      if (!hit) break;
      t = hit[1];
    }
    // o que passa da meia-noite não cabe: fica no fim do dia, na ordem, marcado para a parte "Não cabe"
    const late = t + b.duration > 1440;
    out.push({ ...b, start: fromMin(Math.min(t, 1435)), late });
    busy.push([t, t + b.duration]);
    busy.sort((a, c) => a[0] - c[0]);
    t += b.duration;
  }
  return out.map((b, i) => [b, i] as const).sort(([a, i], [c, j]) => dayMin(a.start, ds) - dayMin(c.start, ds) || i - j).map(([b]) => b);
}

const h12x = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}`; };
const shift = (hhmm: string, d: number) => fromMin(Math.max(0, Math.min(1439, dayMin(hhmm, 0) + d)));

export function MontarSheet({ date, settings, step: step0 }: { date: string; settings: Settings; step?: number }) {
  const ui = useUI();
  const ds = settings.dayStartHour;
  const today = logicalDate(Date.now(), ds);
  const [step, setStep] = useState(Math.max(1, Math.min(6, step0 ?? 1)));
  const [blocks, setBlocks] = useState<B[] | null>(null);
  const [wake, setWake] = useState(settings.wakeTime || '08:00');
  const [sleep, setSleep] = useState(settings.sleepTime);
  const [hasAppt, setHasAppt] = useState<boolean | null>(null);
  const [apptName, setApptName] = useState('');
  const [apptTime, setApptTime] = useState('14:00');
  const [apptMin, setApptMin] = useState(60);
  const [custom, setCustom] = useState('');
  const [chal, setChal] = useState<{ text: string; area?: string; objectiveId?: string }[]>([]);
  const [chalSugs, setChalSugs] = useState<{ text: string; area?: string; objectiveId?: string }[]>([]);
  const [moreStudy, setMoreStudy] = useState(false);
  const [moreProj, setMoreProj] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const objectives = useLiveQuery(() => db.objectives.filter((o) => o.state === 'active').toArray(), [], []);
  const studies = useLiveQuery(async () => (await db.studyItems.toArray()).filter((i) => !i.outOfPlan), [], []);
  const meta = useLiveQuery(() => db.studyMeta.get('main'), [], undefined);
  const [, bump] = useState(0);
  const saveProjSteps = (n: number) => { localStorage.setItem('mv:projSteps', String(Math.max(1, Math.min(12, n)))); bump((x) => x + 1); };
  const complementar = useMemo(() => new Set(studies.filter((x) => x.priority === 'complementar').map((x) => x.id)), [studies]);
  const existingChal = useLiveQuery(() => db.challenges.where('date').equals(date).toArray(), [date], []);

  useEffect(() => {
    void A.ensurePlan(date, true).then((p) => {
      let bs: B[] = p.blocks.filter((b) => b.status !== 'skipped').map((b) => ({ ...b, pinned: b.kind === 'fixed' || PINNED_TITLES.test(b.title.trim()) || b.status !== 'planned' }));
      const banho = bs.find((b) => /^banho da manhã$/i.test(b.title.trim()));
      if (banho) setWake(banho.start);
      const sono = bs.find((b) => b.category === 'sono');
      if (sono) setSleep(sono.start);
      const fresh = !bs.some((b) => b.category !== 'sono' && !/^banho da manhã$/i.test(b.title.trim()));
      if (fresh) {
        bs.push({ id: newId(), title: 'Almoço', start: '12:30', duration: 45, category: 'alimentacao', kind: 'flexible', status: 'planned', pinned: true });
        bs.push({ id: newId(), title: 'Jantar', start: '19:30', duration: 40, category: 'alimentacao', kind: 'flexible', status: 'planned', pinned: true });
      }
      if (bs.some((b) => b.kind === 'fixed')) setHasAppt(true);
      bs = bs.sort((a, b) => dayMin(a.start, ds) - dayMin(b.start, ds));
      setBlocks(bs);
    });
    void M.suggestChallenges(date, 6).then(setChalSugs);
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (existingChal.length && !chal.length) setChal(existingChal.filter((c) => c.state !== 'skip').map((c) => ({ text: c.text, area: c.area, objectiveId: c.objectiveId }))); }, [existingChal.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // estudos: primeiro os de hoje (e os que ficaram de antes), depois os dias seguintes, em sequência
  const { todayList, nextList } = useMemo(() => {
    const open = studies.filter(isOpen).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || a.order - b.order);
    // os de hoje (e os que ficaram de antes) na ordem do dia do plano: aulas na sequência, depois temas, revisões e projeto
    const rank = (i: StudyItem) => ({ aula: 0, avulso: 1, revisao: 2, projeto: 3 } as Record<string, number>)[i.kind] ?? 4;
    const todayL = open.filter((i) => i.date <= date).sort((a, b) => rank(a) - rank(b) || (a.course ?? '').localeCompare(b.course ?? '') || (a.seq ?? 0) - (b.seq ?? 0) || a.originalDate.localeCompare(b.originalDate) || a.order - b.order);
    // o projeto sem datas não entra aqui: ele aparece como lembrete no passo dos objetivos
    return { todayList: todayL, nextList: open.filter((i) => i.date > date && i.kind !== 'projeto') };
  }, [studies, date]);

  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') ui.close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [ui]);
  if (!blocks) return null;
  const has = (title: string) => blocks.some((b) => b.title.trim().toLowerCase() === title.toLowerCase());
  const add = (s: Sug, extra?: Partial<B>) => setBlocks((bs) => [...(bs ?? []), { id: newId(), title: s.title, start: wake, duration: s.duration, category: s.category, kind: 'flexible', status: 'planned', ...extra }]);
  const removeT = (title: string) => setBlocks((bs) => (bs ?? []).filter((b) => b.title.trim().toLowerCase() !== title.toLowerCase() || b.status !== 'planned'));
  const toggle = (s: Sug) => (has(s.title) ? removeT(s.title) : add(s));
  const inDay = (id: string) => blocks.some((b) => b.studyId === id);
  const studyBlock = (x: StudyItem): B => ({ id: newId(), title: taskTitle(x), start: wake, duration: leftMin(x), category: x.kind === 'projeto' ? 'planejamento' : 'estudo', kind: 'flexible', status: 'planned', studyId: x.id });
  const toggleStudy = (it: StudyItem) => {
    if (inDay(it.id)) { setBlocks(blocks.filter((b) => b.studyId !== it.id || b.status !== 'planned')); return; }
    // escolher uma aula mais adiante traz junto as anteriores do curso
    const prev = it.kind === 'aula' && it.course ? studies.filter((x) => x.kind === 'aula' && x.course === it.course && isOpen(x) && (x.seq ?? 0) < (it.seq ?? 0) && !inDay(x.id)).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)) : [];
    setBlocks([...blocks, ...[...prev, it].map(studyBlock)]);
    if (prev.length) ui.toast(`Junto ${prev.length === 1 ? 'veio a aula anterior' : `vieram as ${prev.length} aulas anteriores`} do curso`);
  };
  // Projeto sem cronograma: um lembrete genérico "Nome · N etapas", com − e +, sem dizer qual etapa.
  const projName = meta?.goals.find((g) => g.key === 'projeto')?.name ?? '';
  // lembrete genérico quando o projeto não tem tarefas com data (checklist sem datas ou nenhuma tarefa)
  const projOpen = studies.some((x) => x.kind === 'projeto' && isOpen(x) && !x.undated);
  const showProj = !!projName && !projOpen;
  const projBlock = blocks.find((b) => b.projSteps && b.status === 'planned');
  const projN = projBlock?.projSteps ?? projStepsPref();
  const projTitle = (n: number) => `${projName} · ${n} ${n === 1 ? 'etapa' : 'etapas'}`;
  const setProj = (n: number | null) => {
    if (n !== null) saveProjSteps(n);
    setBlocks((bs) => {
      const rest = (bs ?? []).filter((b) => !(b.projSteps && b.status === 'planned'));
      if (n === null) return rest;
      const nb: B = { id: projBlock?.id ?? newId(), title: projTitle(n), start: wake, duration: n * PROJ_STEP_MIN, category: 'planejamento', kind: 'flexible', status: 'planned', projSteps: n };
      // entra antes dos temas complementares: são eles que dão lugar quando o dia não comporta tudo
      const ci = rest.findIndex((b) => b.status === 'planned' && !b.pinned && b.studyId && complementar.has(b.studyId));
      return ci < 0 ? [...rest, nb] : [...rest.slice(0, ci), nb, ...rest.slice(ci)];
    });
  };
  const nowStart = date === today ? fromMin(Math.ceil(Math.round((Date.now() - new Date(`${date}T00:00:00`).getTime()) / 60000) / 5) * 5) : wake;
  const lateStart = dayMin(nowStart, ds) > dayMin(wake, ds);
  // montando hoje depois da hora: o que estava preso a um horário que já passou (ex.: banho às 8) anda junto, a partir de agora
  const packed = pack(lateStart ? blocks.map((b) => (b.pinned && b.status === 'planned' && b.kind !== 'fixed' && b.category !== 'sono' && dayMin(b.start, ds) < dayMin(nowStart, ds) ? { ...b, pinned: false } : b)) : blocks, lateStart ? nowStart : wake, ds);
  const shown = packed.filter((b) => b.category !== 'sono');
  const used = shown.filter((b) => b.status === 'planned').reduce((n, b) => n + b.duration, 0);
  const nowM = date === today ? dayMin(nowStart, ds) : 0;
  const room = dayMin(sleep, ds) + (dayMin(sleep, ds) < 720 ? 1440 : 0) - Math.max(dayMin(wake, ds), nowM) - used;
  const word = date === today ? 'hoje' : date === addDays(today, 1) ? 'amanhã' : `${parseYmd(date).getDate()}/${parseYmd(date).getMonth() + 1}`;
  const d = parseYmd(date);
  const save = () => ui.run(async () => {
    const u = await A.setDayBlocks(date, packed.map(({ pinned: _p, late: _l, ...b }) => b), lateStart ? undefined : wake, sleep);
    const u2 = await M.setDayChallenges(date, chal);
    ui.close();
    return async () => { await u2(); await u(); };
  }, `Dia de ${word} montado`);
  const next = () => (step < 6 ? setStep(step + 1) : save());
  const back = () => (step > 1 ? setStep(step - 1) : ui.close());
  const chip = (s: Sug, on: boolean, onClick: () => void) => (
    <button key={s.title} className="opt" aria-pressed={on} onClick={onClick}>
      <span className="on">{s.title}{s.sub && <small>{s.sub}</small>}</span><span className="mm">{dur(s.duration)}</span>
    </button>
  );
  const studyRow = (it: StudyItem) => {
    const sub = it.noReflow && it.date < date ? `Ficou de ${it.date.split('-').reverse().slice(0, 2).join('/')}` : it.kind === 'projeto' ? it.note ?? it.group : splitTitle(it.title).subject;
    return (
      <button key={it.id} className="opt" aria-pressed={inDay(it.id)} onClick={() => toggleStudy(it)}>
        <span className="on">{it.kind === 'projeto' && it.group ? it.title : taskTitle(it)}{sub && <small>{sub}</small>}</span><span className="mm">{dur(leftMin(it))}</span>
      </button>
    );
  };
  // estudo do dia e entregas do projeto em listas separadas, para a lista longa do projeto não esconder os casos
  const todayStudy = todayList.filter((i) => i.kind !== 'projeto');
  const todayProj = todayList.filter((i) => i.kind === 'projeto');
  const todayMin = todayStudy.reduce((n, i) => n + leftMin(i), 0);
  const allTodayIn = todayStudy.length > 0 && todayStudy.every((i) => inDay(i.id));
  const setB = (id: string, p: Partial<B>) => setBlocks(blocks.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const body = (() => {
    switch (step) {
      case 1: return (
        <>
          <h2 className="wq">Você tem algum compromisso {word}?</h2>
          <div className="yn">
            <button className="opt c" aria-pressed={hasAppt === true} onClick={() => setHasAppt(true)}>Sim</button>
            <button className="opt c" aria-pressed={hasAppt === false} onClick={() => { setHasAppt(false); setStep(2); }}>Não</button>
          </div>
          {hasAppt && (
            <div className="wform">
              {blocks.filter((b) => b.kind === 'fixed').map((b) => (
                <div key={b.id} className="opt static"><span className="on">{b.title}</span><span className="mm">{h12x(b.start)}</span>
                  <button className="li" onClick={() => setBlocks(blocks.filter((x) => x.id !== b.id))}>Tirar</button></div>
              ))}
              <label>O que é<input type="text" value={apptName} placeholder="Ex.: Dentista" onChange={(e) => setApptName(e.target.value)} /></label>
              <div className="pm wide"><span>Às</span><button aria-label="Meia hora antes" onClick={() => setApptTime(shift(apptTime, -30))}>−30</button><b>{h12x(apptTime)}</b><button aria-label="Meia hora depois" onClick={() => setApptTime(shift(apptTime, 30))}>+30</button></div>
              <div className="pm wide"><span>Dura</span><button aria-label="Menos 15 minutos" onClick={() => setApptMin(Math.max(15, apptMin - 15))}>−15</button><b>{dur(apptMin)}</b><button aria-label="Mais 15 minutos" onClick={() => setApptMin(apptMin + 15)}>+15</button></div>
              <button className="go wide" disabled={!apptName.trim()} onClick={() => { add({ title: apptName.trim(), duration: apptMin, category: 'outro' }, { kind: 'fixed', start: apptTime, pinned: true }); setApptName(''); }}>Pôr no dia</button>
            </div>
          )}
        </>
      );
      case 2: return (
        <>
          <h2 className="wq">Que tal marcar alguma coisa?</h2>
          <p className="wp">Tocar coloca uma tarefa de 5 minutos no seu dia, só para marcar.</p>
          <div className="opts">{MARCAR.map((m) => { const s: Sug = { title: `Marcar ${m}`, duration: 5, category: 'autocuidado' }; return chip(s, has(s.title), () => toggle(s)); })}</div>
          <AddOwn value={custom} setValue={setCustom} label="Marcar outra coisa" onAdd={(t) => add({ title: /^marcar /i.test(t) ? t : `Marcar ${t}`, duration: 5, category: 'autocuidado' })} />
        </>
      );
      case 3: {
        const mine = objectives.map((o) => ({ area: o.title, items: (o.actions ?? []).filter((a) => !a.weekdays?.length || a.weekdays.includes(d.getDay())).map((a): Sug => ({ title: a.text, duration: a.duration, category: a.category ?? 'outro' })) })).filter((g) => g.items.length);
        const groups = mine.length || showProj ? mine : EXEMPLOS;
        return (
          <>
            <h2 className="wq">Pelos seus objetivos, o ideal seria</h2>
            <p className="wp">Escolha um passo, mesmo pequeno.</p>
            {groups.map((g) => (
              <section key={g.area}><h3 className="wh">{g.area}</h3><div className="opts">{g.items.map((s) => chip(s, has(s.title), () => toggle(s)))}</div></section>
            ))}
            {showProj && (
              <section>
                <h3 className="wh">{projName}</h3>
                <div className="opts projsteps">
                  {chip({ title: projTitle(projN), duration: projN * PROJ_STEP_MIN, category: 'planejamento' }, !!projBlock, () => setProj(projBlock ? null : projN))}
                  <button className="btn small" aria-label="Menos uma etapa" disabled={projN <= 1} onClick={() => (projBlock ? setProj(projN - 1) : saveProjSteps(projN - 1))}>−</button>
                  <button className="btn small" aria-label="Mais uma etapa" disabled={projN >= 12} onClick={() => (projBlock ? setProj(projN + 1) : saveProjSteps(projN + 1))}>+</button>
                </div>
              </section>
            )}
            {!mine.length && !showProj && <p className="wp q">São exemplos. Depois virão dos objetivos que você cadastrar.</p>}
          </>
        );
      }
      case 4: return (
        <>
          <h2 className="wq">O que você quer estudar?</h2>
          <p className="wp">São sugestões do plano, em ordem. Só entra o que você tocar.</p>
          {!studies.length && <p className="wp q">Sem plano de estudos importado.</p>}
          {todayStudy.length > 0 && (
            <section>
              <div className="wsh"><h3 className="wh">Sugestões para {word}</h3><span>{todayStudy.length} {todayStudy.length === 1 ? 'item' : 'itens'} · {dur(todayMin)}</span></div>
              <button className="li strong" onClick={() => {
                if (allTodayIn) setBlocks(blocks.filter((b) => !b.studyId || b.status !== 'planned' || !todayStudy.some((i) => i.id === b.studyId)));
                else setBlocks([...blocks, ...todayStudy.filter((i) => !inDay(i.id)).map(studyBlock)]);
              }}>{allTodayIn ? 'Tirar todos' : 'Escolher todos'}</button>
              <div className="opts">{todayStudy.map(studyRow)}</div>
            </section>
          )}
          {todayProj.length > 0 && (
            <section>
              <div className="wsh"><h3 className="wh">{projName || 'Projeto'} · {word}</h3><span>{todayProj.length} {todayProj.length === 1 ? 'entrega' : 'entregas'}, em ordem</span></div>
              <div className="opts">{todayProj.slice(0, moreProj ? todayProj.length : 6).map(studyRow)}</div>
              {!moreProj && todayProj.length > 6 && <button className="li" onClick={() => setMoreProj(true)}>Mostrar as outras {todayProj.length - 6}</button>}
            </section>
          )}
          {nextList.length > 0 && (
            <section>
              <div className="wsh"><h3 className="wh">{nextList.some((i) => i.undated) ? 'Seguintes, em ordem' : 'Dos próximos dias'}</h3><span>em sequência</span></div>
              <div className="opts">{nextList.slice(0, moreStudy ? 40 : 8).map(studyRow)}</div>
              {!moreStudy && nextList.length > 8 && <button className="li" onClick={() => setMoreStudy(true)}>Mostrar mais</button>}
            </section>
          )}
        </>
      );
      case 5: return (
        <>
          <h2 className="wq">Que tal um desafio?</h2>
          <p className="wp">Um só já vale. Se não quiser, é só continuar.</p>
          <div className="opts">
            {[...chal.filter((c) => !chalSugs.some((x) => x.text === c.text)), ...chalSugs].map((c) => {
              const on = chal.some((x) => x.text === c.text);
              return (
                <button key={c.text} className="opt" aria-pressed={on} onClick={() => setChal(on ? chal.filter((x) => x.text !== c.text) : [...chal, c])}>
                  <span className="on">{c.text}{c.area && <small>{c.area}</small>}</span>
                </button>
              );
            })}
          </div>
          <AddOwn value={custom} setValue={setCustom} label="Outro desafio" onAdd={(t) => setChal([...chal, { text: t, area: 'Meus desafios' }])} />
        </>
      );
      default: return (
        <>
          <div className="pm wide"><span>Acordar</span><button aria-label="Acordar mais cedo" onClick={() => setWake(shift(wake, -15))}>−15</button><b>{h12x(wake)}</b><button aria-label="Acordar mais tarde" onClick={() => setWake(shift(wake, 15))}>+15</button></div>
          {(['manha', 'tarde', 'noite', 'naocabe'] as const).map((k) => {
            const list = shown.filter((b) => k === 'naocabe' ? b.late : !b.late && ((k === 'noite' && dayMin(b.start, ds) >= 1440) || partOf(Math.max(360, dayMin(b.start, ds))) === k));
            if (!list.length) return null;
            return (
              <section key={k} className={`wpart p-${k}`}>
                <h3 className="wh">{k === 'manha' ? 'Manhã' : k === 'tarde' ? 'Tarde' : k === 'noite' ? 'Noite' : 'Não cabe hoje'}</h3>{k === 'naocabe' && <p className="quiet">Passa da meia-noite. Tire algo, diminua o tempo ou deixe para outro dia.</p>}
                {list.map((b) => (
                  <div key={b.id} className="wrow">
                    <button className="opt static" aria-expanded={edit === b.id} onClick={() => setEdit(edit === b.id ? null : b.id)}>
                      <span className="hh">{h12x(b.start)}</span><span className="on">{b.title}</span><span className="mm">{dur(b.duration)}</span>
                    </button>
                    <Collapse open={edit === b.id}>
                      <div className="acop">
                        <span className="pm"><button aria-label="Mais cedo" onClick={() => setB(b.id, { start: shift(b.start, -15), pinned: true })}>−15</button><b>{h12x(b.start)}</b><button aria-label="Mais tarde" onClick={() => setB(b.id, { start: shift(b.start, 15), pinned: true })}>+15</button></span>
                        <span className="pm"><button aria-label="Menos 5 minutos" onClick={() => setB(b.id, { duration: b.duration <= 5 ? 0 : b.duration - 5 })}>−5</button><b>{dur(b.duration) || 'sem tempo'}</b><button aria-label="Mais 5 minutos" onClick={() => setB(b.id, { duration: b.duration + 5 })}>+5</button></span>
                        {b.status === 'planned' && <button className="li" onClick={() => { setEdit(null); setBlocks(blocks.filter((x) => x.id !== b.id)); }}>Tirar</button>}
                      </div>
                    </Collapse>
                  </div>
                ))}
              </section>
            );
          })}
          <div className="pm wide"><span>Dormir</span><button aria-label="Dormir mais cedo" onClick={() => setSleep(shift(sleep, -15))}>−15</button><b>{h12x(sleep)}</b><button aria-label="Dormir mais tarde" onClick={() => setSleep(shift(sleep, 15))}>+15</button></div>
          <h3 className="wh">Faltou alguma coisa?</h3>
          <div className="opts row">{FALTOU.map((s) => <button key={s.title} className="opt c" onClick={() => add(s)}>{s.title}</button>)}</div>
          <AddOwn value={custom} setValue={setCustom} label="Outra coisa" onAdd={(t) => add({ title: t, duration: 30, category: 'outro' })} />
        </>
      );
    }
  })();

  return (
    <div className="wz" role="dialog" aria-label={`Montar ${word}`}>
      <div className="wz-hd">
        <button className="mn" onClick={back} aria-label={step > 1 ? 'Voltar' : 'Fechar'}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">{step > 1 ? <path d="M15 5l-7 7 7 7" /> : <path d="M6 6l12 12M18 6L6 18" />}</svg>
          <span>{step > 1 ? 'Voltar' : 'Fechar'}</span>
        </button>
        <p><b>Montar {word}</b><br />{WD[d.getDay()]}, {d.getDate()} · {step} de 6, {STEPS[step - 1]}</p>
      </div>
      <div className="wz-bar" aria-hidden="true">{STEPS.map((s, k) => <i key={s} className={k < step ? 'on' : ''} />)}</div>
      <div className="wz-body" key={step}>
        {step === 6 && <div className="wz-top"><h2>Seu dia</h2><p>Toque para mudar o tempo ou o horário.</p></div>}
        {body}
      </div>
      <div className="wz-ft">
        <p><b>{room >= 0 ? dur(room) : `−${dur(-room)}`}</b><br />{room >= 0 ? 'livres' : 'passa da hora de dormir'}</p>
        <button className="go" onClick={next}>{step < 6 ? 'Continuar' : 'Está pronto'}</button>
      </div>
    </div>
  );
}

function AddOwn({ value, setValue, label, onAdd }: { value: string; setValue: (v: string) => void; label: string; onAdd: (t: string) => void }) {
  return (
    <div className="addown">
      <input type="text" value={value} placeholder={label} aria-label={label} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && value.trim()) { onAdd(value.trim()); setValue(''); } }} />
      <button className="go2" disabled={!value.trim()} onClick={() => { onAdd(value.trim()); setValue(''); }}>Acrescentar</button>
    </div>
  );
}
