// Saúde e treino (fichas, treino guiado, cardio, medidas) e Alimentação e sono (refeições, água, sono).
// Nada de metas corporais automáticas, classificações ou dietas: só registro simples e histórico.
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, longDate } from '../../../core/dates';
import { newId } from '../../../core/ids';
import type { Exercise, Ficha, MealFav, Settings, WorkoutSet } from '../../../core/types';
import * as A from '../../../db/actions';
import { db } from '../../../db/db';
import * as M from '../../../db/modules';
import { PageHead } from '../../components/PageHead';
import { Sheet } from '../../components/Sheet';
import { usePersistent } from '../../hooks';
import { useUI } from '../../ui';
import { checkNum } from '../../../core/validate';
import { Agua } from '../MinhaVida';

// ================= Saúde e treino =================
export function SaudePage({ settings, today }: { settings: Settings; today: string }) {
  const [tab, setTab] = usePersistent<'treino' | 'cardio' | 'medidas'>('healthTab', 'treino');
  return (
    <div>
      <PageHead title="Saúde e treino" sub="Registrar só o necessário" />
      <div className="seg" style={{ marginBottom: 16 }}>
        <button className={tab === 'treino' ? 'on' : ''} onClick={() => setTab('treino')}>Musculação</button>
        <button className={tab === 'cardio' ? 'on' : ''} onClick={() => setTab('cardio')}>Cardio</button>
        <button className={tab === 'medidas' ? 'on' : ''} onClick={() => setTab('medidas')}>Medidas</button>
      </div>
      {tab === 'treino' && <Fichas today={today} />}
      {tab === 'cardio' && <Cardio settings={settings} today={today} />}
      {tab === 'medidas' && <Medidas settings={settings} today={today} />}
    </div>
  );
}

function Fichas({ today }: { today: string }) {
  const ui = useUI();
  const fichas = useLiveQuery(() => db.fichas.toArray(), [], []);
  const logs = useLiveQuery(() => db.workouts.orderBy('date').reverse().limit(30).toArray(), [], []);
  const [edit, setEdit] = useState<Partial<Ficha> | null>(null);
  const weekStart = addDays(today, -6);
  const thisWeek = logs.filter((l) => l.date >= weekStart).length;
  return (
    <div className="cols">
      <div>
        <div className="card soft" style={{ marginBottom: 14 }}>
          <span className="label">Últimos 7 dias</span>
          <div className="money" style={{ fontSize: 28, marginTop: 4 }}>{thisWeek} {thisWeek === 1 ? 'treino' : 'treinos'}</div>
        </div>
        <div className="section" style={{ marginTop: 0 }}><span className="label">Minhas fichas</span><button className="link" onClick={() => setEdit({ name: '', exercises: [] })}>+ Ficha</button></div>
        <div className="stack">
          {fichas.map((f) => (
            <div key={f.id} className="card">
              <div className="row">
                <button className="grow" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left' }} onClick={() => setEdit(f)}>
                  <div className="ttl">{f.name}</div>
                  <div className="meta">{f.exercises.length} exercícios</div>
                </button>
                <button className="btn primary small" onClick={() => ui.goPage(`treino-run:${today}::${f.id}`)}>Começar</button>
              </div>
            </div>
          ))}
          {!fichas.length && <div className="empty">Cadastre a ficha uma vez (ex.: corpo inteiro, 2× por semana, ~25 min). Depois é só tocar em Começar.</div>}
        </div>
      </div>
      <div>
        <div className="section"><span className="label">Histórico</span></div>
        <div className="list">
          {logs.map((l) => (
            <div key={l.id} className="li">
              <div className="grow"><div className="ttl">{l.fichaName}</div><div className="meta">{longDate(l.date)}{l.rpe ? ` · esforço ${l.rpe}/10` : ''}</div></div>
              <button className="link" onClick={() => ui.run(() => M.remove('workouts', l.id), 'Treino apagado')}>Apagar</button>
            </div>
          ))}
          {!logs.length && <div className="empty">Nenhum treino registrado ainda.</div>}
        </div>
      </div>
      {edit && <FichaSheet f={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function FichaSheet({ f, onClose }: { f: Partial<Ficha>; onClose: () => void }) {
  const ui = useUI();
  const [d, setD] = useState<Partial<Ficha>>(f);
  const [ex, setEx] = useState<Partial<Exercise>>({ sets: 3, reps: '10-12' });
  const exercises = d.exercises ?? [];
  return (
    <Sheet onClose={onClose} title={f.id ? 'Ficha' : 'Nova ficha'}>
      <div className="stack">
        <input type="text" placeholder="Nome (ex.: Corpo inteiro A)" value={d.name ?? ''} onChange={(e) => setD({ ...d, name: e.target.value })} />
        <div className="list">
          {exercises.map((e) => (
            <div key={e.id} className="li">
              <div className="grow"><div className="ttl">{e.name}</div><div className="meta">{e.sets}× {e.reps}{e.load ? ` · ${e.load} kg` : ''}{e.rest ? ` · descanso ${e.rest}s` : ''}{e.alt ? ` · alternativa: ${e.alt}` : ''}</div></div>
              <button className="link" onClick={() => setD({ ...d, exercises: exercises.filter((x) => x.id !== e.id) })}>Tirar</button>
            </div>
          ))}
          {!exercises.length && <div className="empty">Adicione os exercícios abaixo.</div>}
        </div>
        <div className="card stack">
          <span className="label">Exercício</span>
          <input type="text" placeholder="Nome (ex.: Leg press)" value={ex.name ?? ''} onChange={(e) => setEx({ ...ex, name: e.target.value })} />
          <div className="grid2">
            <label className="field"><span>Séries</span><input type="number" value={ex.sets ?? ''} onChange={(e) => setEx({ ...ex, sets: Number(e.target.value) })} /></label>
            <label className="field"><span>Repetições</span><input type="text" value={ex.reps ?? ''} onChange={(e) => setEx({ ...ex, reps: e.target.value })} /></label>
            <label className="field"><span>Carga (kg)</span><input type="number" inputMode="decimal" value={ex.load ?? ''} onChange={(e) => setEx({ ...ex, load: e.target.value ? Number(e.target.value) : undefined })} /></label>
            <label className="field"><span>Descanso (s)</span><input type="number" value={ex.rest ?? ''} onChange={(e) => setEx({ ...ex, rest: e.target.value ? Number(e.target.value) : undefined })} /></label>
          </div>
          <input type="text" placeholder="Alternativa se o aparelho estiver ocupado" value={ex.alt ?? ''} onChange={(e) => setEx({ ...ex, alt: e.target.value })} />
          <button className="btn" disabled={!ex.name?.trim()} onClick={() => { setD({ ...d, exercises: [...exercises, { id: newId(), name: ex.name!.trim(), sets: ex.sets ?? 3, reps: ex.reps ?? '10', load: ex.load, rest: ex.rest, alt: ex.alt || undefined }] }); setEx({ sets: 3, reps: '10-12' }); }}>+ Adicionar</button>
        </div>
        <button className="btn primary" disabled={!d.name?.trim()} onClick={() => ui.run(async () => { const r = await M.put('fichas', { ...d, name: d.name!.trim(), exercises } as Ficha); onClose(); return r.undo; }, 'Ficha salva')}>Salvar ficha</button>
        {f.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const u = await M.remove('fichas', f.id!); onClose(); return u; }, 'Ficha apagada')}>Apagar ficha</button>}
      </div>
    </Sheet>
  );
}

/** Treino guiado: segue a ficha, já com a última carga. Registra só o que mudar. */
export function TreinoRun({ date, blockId, fichaId }: { date: string; blockId?: string; fichaId?: string }) {
  const ui = useUI();
  const fichas = useLiveQuery(() => db.fichas.toArray(), [], []);
  const [fid, setFid] = useState<string | undefined>(fichaId || undefined);
  const ficha = fichas.find((f) => f.id === fid) ?? (fichas.length === 1 ? fichas[0] : undefined);
  const [last, setLast] = useState<Awaited<ReturnType<typeof M.lastWorkout>>>();
  const [sets, setSets] = usePersistent<Record<string, WorkoutSet[]>>(`treino:${date}:${ficha?.id ?? ''}`, {});
  const [alt, setAlt] = useState<Record<string, boolean>>({});
  const [rpe, setRpe] = useState<number>();
  useEffect(() => {
    if (ficha) M.lastWorkout(ficha.id).then(setLast);
  }, [ficha]);
  if (!ficha) {
    return (
      <div>
        <PageHead title="Treino" back="saude" />
        <div className="stack">
          {fichas.map((f) => <button key={f.id} className="card tap" onClick={() => setFid(f.id)}><div className="ttl">{f.name}</div><div className="meta">{f.exercises.length} exercícios</div></button>)}
          {!fichas.length && <div className="empty">Nenhuma ficha cadastrada. Cadastre em Mais › Saúde e treino.</div>}
        </div>
      </div>
    );
  }
  const toggleSet = (ex: Exercise, i: number) => {
    const cur = sets[ex.id] ?? [];
    const next = [...cur];
    next[i] = next[i] ? (undefined as unknown as WorkoutSet) : { reps: parseInt(ex.reps) || undefined, load: lastLoad(ex) };
    setSets({ ...sets, [ex.id]: next });
  };
  const lastLoad = (ex: Exercise) => {
    const e = last?.entries.find((x) => x.exId === ex.id && !x.usedAlt);
    const l = e?.sets.filter(Boolean).map((s) => s.load).filter((x): x is number => typeof x === 'number');
    return l?.length ? l[l.length - 1] : ex.load;
  };
  const setLoad = (ex: Exercise, load: number | undefined) => {
    const cur = (sets[ex.id] ?? []).map((s) => (s ? { ...s, load } : s));
    setSets({ ...sets, [ex.id]: cur.length ? cur : [{ load }] });
  };
  return (
    <div>
      <PageHead title={ficha.name} sub={last ? `Último: ${longDate(last.date)}` : 'Primeiro registro desta ficha'} back="saude" />
      <div className="stack">
        {ficha.exercises.map((ex) => {
          const done = (sets[ex.id] ?? []).filter(Boolean).length;
          const load = (sets[ex.id] ?? []).find(Boolean)?.load ?? lastLoad(ex);
          return (
            <div key={ex.id} className="card">
              <div className="row">
                <div className="grow">
                  <div className="ttl">{alt[ex.id] && ex.alt ? ex.alt : ex.name}</div>
                  <div className="meta">{ex.sets}× {ex.reps}{ex.rest ? ` · descanso ${ex.rest}s` : ''}</div>
                </div>
                {ex.alt && <button className="link" onClick={() => setAlt({ ...alt, [ex.id]: !alt[ex.id] })}>{alt[ex.id] ? 'Voltar ao original' : 'Aparelho ocupado'}</button>}
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <span className="meta">Carga</span>
                <div className="stepper">
                  <button onClick={() => setLoad(ex, Math.max(0, (load ?? 0) - 1))}>−</button>
                  <span>{load ?? '–'}</span>
                  <button onClick={() => setLoad(ex, (load ?? 0) + 1)}>+</button>
                </div>
                <span className="meta">kg</span>
                <div className="grow" />
                <div className="row" style={{ gap: 6 }}>
                  {Array.from({ length: ex.sets }, (_, i) => (
                    <button key={i} className={`check${sets[ex.id]?.[i] ? ' on' : ''}`} aria-label={`Série ${i + 1}`} onClick={() => toggleSet(ex, i)}>{sets[ex.id]?.[i] ? '✓' : i + 1}</button>
                  ))}
                </div>
              </div>
              {done === ex.sets && <div className="meta" style={{ marginTop: 6, color: 'var(--accent)' }}>Feito</div>}
            </div>
          );
        })}
        <div className="card">
          <span className="label">Esforço percebido (opcional)</span>
          <div className="chips" style={{ marginTop: 8 }}>
            {[3, 5, 7, 9].map((n) => <button key={n} className={`chip${rpe === n ? ' on' : ''}`} onClick={() => setRpe(rpe === n ? undefined : n)}>{n === 3 ? 'Leve' : n === 5 ? 'Moderado' : n === 7 ? 'Puxado' : 'Muito puxado'}</button>)}
          </div>
        </div>
        <button className="btn primary big" onClick={() => ui.run(async () => {
          const entries = ficha.exercises.map((ex) => ({ exId: ex.id, name: alt[ex.id] && ex.alt ? ex.alt : ex.name, usedAlt: !!alt[ex.id], sets: (sets[ex.id] ?? []).filter(Boolean) }));
          if (!entries.some((e) => e.sets.length)) throw new Error('Marque ao menos uma série feita.');
          const u = await M.saveWorkout({ date, fichaId: ficha.id, fichaName: ficha.name, entries, rpe }, blockId ? date : undefined, blockId || undefined);
          setSets({});
          ui.goPage('saude');
          return u;
        }, 'Treino registrado')}>Concluí o treino</button>
      </div>
    </div>
  );
}

function Cardio({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const logs = useLiveQuery(() => db.cardio.orderBy('date').reverse().limit(30).toArray(), [], []);
  const modes = settings.cardioModes ?? ['Caminhada', 'Corrida', 'Bicicleta', 'Elíptico'];
  // rascunho guardado: trocar de aba ou fechar o app não perde o que foi escolhido
  const [mode, setMode] = usePersistent('draft:cardio:mode', modes[0]);
  const [min, setMin] = usePersistent('draft:cardio:min', 30);
  const [km, setKm] = usePersistent('draft:cardio:km', '');
  const [day, setDay] = usePersistent('draft:cardio:day', '');
  const [newMode, setNewMode] = useState('');
  const week = logs.filter((l) => l.date >= addDays(today, -6)).reduce((s, l) => s + l.minutes, 0);
  const errKm = checkNum(km, { min: 0, minExclusive: true, max: 300, label: 'A distância' });
  const date = day && day <= today ? day : today;
  const last = logs[0];
  return (
    <div className="cols">
      <div>
        <div className="card soft" style={{ marginBottom: 14 }}><span className="label">Últimos 7 dias</span><div className="money" style={{ fontSize: 28, marginTop: 4 }}>{week} min</div></div>
        <div className="card stack">
          <div className="chips">{modes.map((m) => <button key={m} className={`chip${mode === m ? ' on' : ''}`} onClick={() => setMode(m)}>{m}</button>)}</div>
          <div className="row"><span className="grow">Duração</span><div className="stepper"><button onClick={() => setMin(Math.max(5, min - 5))}>−</button><span>{min}</span><button onClick={() => setMin(min + 5)}>+</button></div><span className="meta">min</span></div>
          <input type="text" inputMode="decimal" className={errKm ? 'invalid' : ''} placeholder="Distância em km (opcional)" value={km} onChange={(e) => setKm(e.target.value)} />
          <label className="field"><span>Dia (para registrar um dia anterior)</span><input type="date" max={today} value={day || today} onChange={(e) => setDay(e.target.value === today ? '' : e.target.value)} /></label>
          {errKm && <p className="err">{errKm}</p>}
          <button className="btn primary" disabled={!!errKm} onClick={() => ui.run(async () => { const r = await M.logCardio({ date, mode, minutes: min, km: km ? Number(km.replace(',', '.')) : undefined }); setKm(''); setDay(''); return r.undo; }, 'Cardio registrado')}>Registrar</button>
          {last && <button className="btn" onClick={() => ui.run(async () => (await M.logCardio({ date: today, mode: last.mode, minutes: last.minutes, km: last.km })).undo, `Registrado: ${last.mode}, ${last.minutes} min`)}>Repetir o último ({last.mode}, {last.minutes} min)</button>}
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <input type="text" placeholder="Nova modalidade favorita" value={newMode} onChange={(e) => setNewMode(e.target.value)} />
          <button className="btn" disabled={!newMode.trim()} onClick={() => ui.run(async () => { await A.saveSettings({ cardioModes: [...modes, newMode.trim()] }); setNewMode(''); }, 'Adicionada')}>+</button>
        </div>
      </div>
      <div>
        <div className="section"><span className="label">Histórico</span></div>
        <div className="list">
          {logs.map((l) => (
            <div key={l.id} className="li">
              <div className="grow"><div className="ttl">{l.mode} · {l.minutes} min{l.km ? ` · ${l.km} km` : ''}</div><div className="meta">{longDate(l.date)}{l.km ? ` · ${(l.minutes / l.km).toFixed(1).replace('.', ',')} min/km` : ''}</div></div>
              <button className="link" onClick={() => ui.run(() => M.remove('cardio', l.id), 'Apagado')}>Apagar</button>
            </div>
          ))}
          {!logs.length && <div className="empty">Nenhum cardio registrado ainda.</div>}
        </div>
      </div>
    </div>
  );
}

function Medidas({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const names = settings.measureNames ?? ['Peso (kg)', 'Cintura (cm)', 'Quadril (cm)', 'Braço (cm)', 'Coxa (cm)'];
  const logs = useLiveQuery(() => db.measures.orderBy('date').toArray(), [], []);
  const [vals, setVals] = usePersistent<Record<string, string>>('draft:medidas', {});
  const [day, setDay] = usePersistent('draft:medidas:day', '');
  const [newName, setNewName] = useState('');
  const lastOf = (n: string) => [...logs].reverse().find((l) => l.values[n] !== undefined);
  const errs = Object.fromEntries(Object.entries(vals).filter(([, v]) => v.trim()).map(([k, v]) => [k, checkNum(v, { min: 0, minExclusive: true, max: 999, label: k.split(' (')[0] })]));
  const err = Object.values(errs).find(Boolean);
  return (
    <div className="cols">
      <div>
        <div className="card stack">
          <span className="label">Novo registro (só o que quiser)</span>
          {names.map((n) => (
            <label key={n} className="field"><span>{n}{lastOf(n) ? ` · último: ${lastOf(n)!.values[n]}` : ''}</span><input type="text" inputMode="decimal" className={errs[n] ? 'invalid' : ''} value={vals[n] ?? ''} onChange={(e) => setVals({ ...vals, [n]: e.target.value })} /></label>
          ))}
          <label className="field"><span>Data da medição</span><input type="date" max={today} value={day || today} onChange={(e) => setDay(e.target.value === today ? '' : e.target.value)} /></label>
          {err && <p className="err">{err}</p>}
          <button className="btn primary" disabled={!!err || !Object.values(vals).some((v) => v.trim())} onClick={() => ui.run(async () => {
            const values = Object.fromEntries(Object.entries(vals).filter(([, v]) => v.trim()).map(([k, v]) => [k, Number(v.replace(',', '.'))]));
            const r = await M.logMeasure({ date: day && day <= today ? day : today, values });
            setVals({});
            setDay('');
            return r.undo;
          }, 'Registrado')}>Salvar</button>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <input type="text" placeholder="Outra medida (ex.: Panturrilha (cm))" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className="btn" disabled={!newName.trim()} onClick={() => ui.run(async () => { await A.saveSettings({ measureNames: [...names, newName.trim()] }); setNewName(''); }, 'Adicionada')}>+</button>
        </div>
        <p className="meta" style={{ marginTop: 10 }}>Sem metas automáticas e sem julgamento: oscilações são normais. Registre na frequência que for boa para você.</p>
      </div>
      <div>
        {names.map((n) => {
          const pts = logs.filter((l) => l.values[n] !== undefined).map((l) => ({ d: l.date, v: l.values[n] }));
          if (pts.length < 2) return null;
          return <Trend key={n} name={n} pts={pts} />;
        })}
        <div className="section"><span className="label">Registros</span></div>
        <div className="list">
          {[...logs].reverse().slice(0, 20).map((l) => (
            <div key={l.id} className="li">
              <div className="grow"><div className="ttl">{longDate(l.date)}</div><div className="meta">{Object.entries(l.values).map(([k, v]) => `${k.split(' (')[0]} ${v}`).join(' · ')}</div></div>
              <button className="link" onClick={() => ui.run(() => M.remove('measures', l.id), 'Apagado')}>Apagar</button>
            </div>
          ))}
          {!logs.length && <div className="empty">Nenhum registro ainda.</div>}
        </div>
      </div>
    </div>
  );
}

function Trend({ name, pts }: { name: string; pts: { d: string; v: number }[] }) {
  const W = 300, H = 70;
  const vs = pts.map((p) => p.v);
  const min = Math.min(...vs), max = Math.max(...vs);
  const span = max - min || 1;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1)) * (W - 8) + 4},${H - 6 - ((p.v - min) / span) * (H - 14)}`).join(' ');
  return (
    <div className="card" style={{ marginBottom: 10 }}>
      <div className="row"><span className="label grow">{name}</span><span className="meta num">{vs[0]} → {vs[vs.length - 1]}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 70, marginTop: 6 }}><path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></svg>
    </div>
  );
}

// ================= Alimentação e sono =================
const MEALS = ['Café da manhã', 'Almoço', 'Lanche', 'Jantar'];

export function AlimentacaoPage({ settings, today }: { settings: Settings; today: string }) {
  const [tab, setTab] = usePersistent<'refeicoes' | 'agua' | 'sono'>('foodTab', 'refeicoes');
  return (
    <div>
      <PageHead title="Alimentação e sono" sub="Favoritos em um toque" />
      <div className="seg" style={{ marginBottom: 16 }}>
        <button className={tab === 'refeicoes' ? 'on' : ''} onClick={() => setTab('refeicoes')}>Refeições</button>
        <button className={tab === 'agua' ? 'on' : ''} onClick={() => setTab('agua')}>Água</button>
        <button className={tab === 'sono' ? 'on' : ''} onClick={() => setTab('sono')}>Sono</button>
      </div>
      {tab === 'refeicoes' && <Refeicoes today={today} />}
      {tab === 'agua' && <Agua settings={settings} today={today} />}
      {tab === 'sono' && <Sono settings={settings} today={today} />}
    </div>
  );
}

function Refeicoes({ today }: { today: string }) {
  const ui = useUI();
  const favs = useLiveQuery(() => db.mealFavs.toArray(), [], []);
  const logs = useLiveQuery(() => db.meals.where('date').equals(today).toArray(), [today], []);
  const hour = new Date().getHours();
  const [meal, setMeal] = useState(hour < 10 ? MEALS[0] : hour < 15 ? MEALS[1] : hour < 18 ? MEALS[2] : MEALS[3]);
  const [text, setText] = useState('');
  const [plan, setPlan] = usePersistent<Record<string, string>>('mealPlan', {});
  const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return (
    <div className="cols">
      <div>
        <div className="chips" style={{ marginBottom: 10 }}>{MEALS.map((m) => <button key={m} className={`chip${meal === m ? ' on' : ''}`} onClick={() => setMeal(m)}>{m}</button>)}</div>
        {favs.length > 0 && (
          <>
            <span className="label" style={{ marginBottom: 8 }}>Favoritas (um toque)</span>
            <div className="chips" style={{ marginBottom: 12 }}>
              {favs.map((f) => <button key={f.id} className="chip" onClick={() => ui.run(() => M.logMeal(meal, f.name), `${meal}: ${f.name}`)}>{f.name}</button>)}
            </div>
          </>
        )}
        <div className="row">
          <input type="text" placeholder="O que comi (texto livre)" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn primary" disabled={!text.trim()} onClick={() => ui.run(async () => { const u = await M.logMeal(meal, text.trim()); setText(''); return u; }, 'Registrado')}>Ok</button>
        </div>
        {text.trim() && <button className="link" onClick={() => ui.run(async () => { const r = await M.saveMealFav({ name: text.trim(), meal } as MealFav); return r.undo; }, 'Virou favorita')}>Salvar “{text.trim()}” como favorita</button>}
        <div className="section"><span className="label">Hoje</span></div>
        <div className="list">
          {logs.sort((a, b) => a.ts - b.ts).map((l) => (
            <div key={l.id} className="li">
              <div className="grow"><div className="ttl">{l.text}</div><div className="meta">{l.meal} · {new Date(l.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div></div>
              <button className="link" onClick={() => ui.run(() => M.remove('meals', l.id), 'Apagado')}>Apagar</button>
            </div>
          ))}
          {!logs.length && <div className="empty">Nada registrado hoje. Registrar é opcional.</div>}
        </div>
      </div>
      <div>
        <div className="section"><span className="label">Planejar a semana (opcional)</span></div>
        <div className="list">
          {WD.map((d, i) => (
            <div key={d} className="li">
              <span className="time">{d}</span>
              <input type="text" placeholder="Almoço/jantar, marmita de plantão…" value={plan[i] ?? ''} onChange={(e) => setPlan({ ...plan, [i]: e.target.value })} style={{ border: 0, minHeight: 36, padding: 6 }} />
            </div>
          ))}
        </div>
        <p className="meta" style={{ marginTop: 10 }}>Sem contagem de calorias e sem dietas. Ingredientes que faltam podem ir para a caixa de entrada como compra.</p>
        {favs.length > 0 && (
          <>
            <div className="section"><span className="label">Favoritas</span></div>
            <div className="list">{favs.map((f) => <div key={f.id} className="li"><div className="grow">{f.name}</div><button className="link" onClick={() => ui.run(() => M.remove('mealFavs', f.id), 'Removida')}>Tirar</button></div>)}</div>
          </>
        )}
      </div>
    </div>
  );
}

function Sono({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const logs = useLiveQuery(() => db.sleep.orderBy('date').reverse().limit(14).toArray(), [], []);
  const [bed, setBed] = useState('');
  const [wake, setWake] = useState('');
  const [rested, setRested] = useState<1 | 2 | 3>();
  const y = addDays(today, -1);
  const hh = (ts?: number) => (ts ? new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '–');
  const dur = (a?: number, b?: number) => (a && b && b > a ? `${Math.floor((b - a) / 3600000)} h ${Math.round(((b - a) % 3600000) / 60000)} min` : '–');
  const withDur = logs.filter((l) => l.bed && l.wake && l.wake > l.bed);
  const avg = withDur.length ? withDur.reduce((s, l) => s + (l.wake! - l.bed!), 0) / withDur.length : undefined;
  const toTs = (date: string, t: string, nextDay: boolean) => new Date(`${nextDay ? addDays(date, 1) : date}T${t}:00`).getTime();
  return (
    <div className="cols">
      <div>
        <div className="card soft" style={{ marginBottom: 14 }}>
          <span className="label">Planejado</span>
          <div className="ttl" style={{ marginTop: 4 }}>Dormir às {settings.sleepTime} · acordar às {settings.wakeTime}</div>
          {avg && <div className="meta" style={{ marginTop: 4 }}>Média real das últimas noites registradas: {dur(0, avg)}</div>}
        </div>
        <div className="grid2" style={{ marginBottom: 12 }}>
          <button className="btn" onClick={() => ui.run(() => A.logSleepStart(), 'Boa noite. Registrado.')}>Fui dormir agora</button>
          <button className="btn" onClick={() => ui.run(async () => { await A.logWakeUp(); }, 'Bom dia. Registrado.')}>Acordei agora</button>
        </div>
        <div className="card stack">
          <span className="label">Registrar a noite passada</span>
          <div className="grid2">
            <label className="field"><span>Deitei às</span><input type="time" value={bed} onChange={(e) => setBed(e.target.value)} /></label>
            <label className="field"><span>Acordei às</span><input type="time" value={wake} onChange={(e) => setWake(e.target.value)} /></label>
          </div>
          <div className="chips">{([[1, 'Cansada'], [2, 'Ok'], [3, 'Descansada']] as const).map(([n, l]) => <button key={n} className={`chip${rested === n ? ' on' : ''}`} onClick={() => setRested(rested === n ? undefined : n)}>{l}</button>)}</div>
          <button className="btn primary" disabled={!bed || !wake} onClick={() => ui.run(async () => {
            const bedTs = toTs(y, bed, Number(bed.slice(0, 2)) < 12);
            const wakeTs = toTs(y, wake, true);
            const before = await db.sleep.get(y);
            await db.sleep.put({ date: y, bed: bedTs, wake: wakeTs, rested });
            setBed(''); setWake('');
            return async () => { if (before) await db.sleep.put(before); else await db.sleep.delete(y); };
          }, 'Noite registrada')}>Salvar</button>
        </div>
      </div>
      <div>
        <div className="section"><span className="label">Últimas noites</span></div>
        <div className="list">
          {logs.map((l) => (
            <div key={l.date} className="li">
              <div className="grow"><div className="ttl">{longDate(l.date)}</div><div className="meta">{hh(l.bed)} → {hh(l.wake)} · {dur(l.bed, l.wake)}{l.rested ? ` · ${['', 'cansada', 'ok', 'descansada'][l.rested]}` : ''}</div></div>
              <button className="link" onClick={() => ui.run(async () => { const b = await db.sleep.get(l.date); await db.sleep.delete(l.date); return async () => void (b && (await db.sleep.put(b))); }, 'Apagado')}>Apagar</button>
            </div>
          ))}
          {!logs.length && <div className="empty">Nenhuma noite registrada. O plano de sono não conta como sono real.</div>}
        </div>
        <p className="meta" style={{ marginTop: 10 }}>Informação para você planejar o descanso, não um diagnóstico.</p>
      </div>
    </div>
  );
}
