// Mapa de objetivos: um mapa mental em anéis.
// Centro = Minha vida. Anéis = horizontes (1 ano mais perto do centro, 1 semana na borda).
// Linhas ligam cada objetivo ao objetivo maior do qual faz parte.
import { useEffect, useState } from 'react';
import { suggestionsFor, type Sugg } from '../../core/suggestions';
import { StudyPlanMap } from '../components/StudyPlanMap';
import { GoalScene, type SceneGoal } from '../components/GoalScene';
import { useStudy } from '../components/Study';
import { isStudy, paceFinish, progressOf } from '../../core/study';
import { useLiveQuery } from 'dexie-react-hooks';
import { alignment, ALIGNMENT_LABEL, ALIGNMENT_OPTIONS } from '../../core/objectives';
import { newId } from '../../core/ids';
import { FREQ_LABEL, HORIZON_LABEL, type ActionFreq, type DayPlan, type Horizon, type Objective, type ObjectiveAction } from '../../core/types';
import { actionProgress } from '../../core/objplan';
import { daysBetween, logicalDate, h12 } from '../../core/dates';
import { checkNum, firstError } from '../../core/validate';
import type { Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { PageHead } from '../components/PageHead';
import { Sheet } from '../components/Sheet';
import { usePersistent } from '../hooks';
import { useUI } from '../ui';
import { setMastheadSub } from '../ui';
import { NumInput } from '../components/NumInput';

export const AREAS = ['Saúde', 'Autocuidado', 'Estudos', 'Carreira', 'Finanças', 'Desenvolvimento pessoal', 'Lazer', 'Experiências'];
const AREA_COLOR: Record<string, string> = {
  Saúde: '#5b8f6f', Autocuidado: '#2f5d47', Estudos: '#47658a', Carreira: '#8a5a8f', Finanças: '#a7692a',
  'Desenvolvimento pessoal': '#6d7f3a', Lazer: '#4f8a8b', Experiências: '#b0606b',
};
const colorOf = (area?: string) => (area && AREA_COLOR[area]) || '#7d8b84';
const HORIZONS: Horizon[] = ['1a', '6m', '3m', '1m', '1s'];
const RING: Record<Horizon, number> = { '1a': 62, '6m': 98, '3m': 132, '1m': 164, '1s': 194 };

export function ObjetivosPage({ today, onBack }: { today: string; onBack?: () => void }) {
  const all = useLiveQuery(() => db.objectives.toArray(), [], []);
  const [view, setView] = usePersistent<'mapa' | 'lista'>('objView', 'mapa');
  const [h, setH] = usePersistent<Horizon | 'todos'>('objH', 'todos');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<Objective> | null>(null);
  const visible = all.filter((o) => o.state !== 'done');
  const list = visible.filter((o) => h === 'todos' || o.horizon === h);
  const sel = all.find((o) => o.id === open);

  return (
    <div>
      <PageHead onBack={onBack} title="Visão por prazo" sub="De 1 ano até esta semana" right={<button className="btn primary small" onClick={() => setEditing({ horizon: '1m' })}>+ Novo</button>} />
      <div className="seg" style={{ marginBottom: 14 }}>
        <button className={view === 'mapa' ? 'on' : ''} onClick={() => setView('mapa')}>Mapa</button>
        <button className={view === 'lista' ? 'on' : ''} onClick={() => setView('lista')}>Lista</button>
      </div>

      {view === 'mapa' ? (
        <>
          <MindMap objectives={visible} today={today} onOpen={setOpen} />
          {!visible.length && (
            <div className="empty">
              Comece por um objetivo grande (1 ano) e depois ligue a ele metas menores. Nada precisa estar em todos os horizontes.
            </div>
          )}
          <div className="chips" style={{ marginTop: 12 }}>
            {[...new Set(visible.map((o) => o.area ?? 'Outra'))].map((a) => (
              <span key={a} className="row meta" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 5, background: colorOf(a), display: 'inline-block' }} />{a}</span>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="chips scroll" style={{ marginBottom: 12 }}>
            {(['todos', '1s', '1m', '3m', '6m', '1a'] as const).map((x) => (
              <button key={x} className={`chip${h === x ? ' on' : ''}`} onClick={() => setH(x)}>{x === 'todos' ? 'Todos' : HORIZON_LABEL[x]}</button>
            ))}
          </div>
          <div className="stack">
            {list.map((o) => <ObjectiveCard key={o.id} o={o} all={all} today={today} onOpen={() => setOpen(o.id)} />)}
            {!list.length && <div className="empty">Nenhum objetivo aqui ainda.</div>}
          </div>
        </>
      )}

      {sel && !editing && <ObjectiveSheet o={sel} all={all} today={today} onClose={() => setOpen(null)} onEdit={() => setEditing(sel)} onChild={() => setEditing({ parentId: sel.id, area: sel.area, horizon: nextHorizon(sel.horizon) })} />}
      {editing && (
        <Sheet onClose={() => setEditing(null)} title={editing.id ? 'Editar objetivo' : 'Novo objetivo'}>
          <ObjectiveForm o={editing} all={all} onDone={(id) => { setEditing(null); if (id) setOpen(id); }} />
        </Sheet>
      )}
    </div>
  );
}

const nextHorizon = (h: Horizon): Horizon => ({ '1a': '6m', '6m': '3m', '3m': '1m', '1m': '1s', '1s': '1s' } as const)[h];

function MindMap({ objectives, today, onOpen }: { objectives: Objective[]; today: string; onOpen: (id: string) => void }) {
  const S = 420;
  const C = S / 2;
  // ângulo: agrupa por área (setores) e, dentro da área, segue a árvore pai → filhos
  const areas = [...new Set(objectives.map((o) => o.area ?? 'Outra'))];
  const pos = new Map<string, { x: number; y: number; a: number }>();
  const ids = new Set(objectives.map((o) => o.id));
  const kids = (id: string) => objectives.filter((c) => c.parentId === id);
  const roots: Objective[] = [];
  for (const ar of areas) {
    objectives
      .filter((o) => (o.area ?? 'Outra') === ar && (!o.parentId || !ids.has(o.parentId)))
      .sort((a, b) => HORIZONS.indexOf(a.horizon) - HORIZONS.indexOf(b.horizon))
      .forEach((o) => roots.push(o));
  }
  // folhas ganham fatias iguais do círculo; cada objetivo maior fica no meio dos seus filhos
  const leafCount = (o: Objective, seen = new Set<string>()): number => {
    if (seen.has(o.id)) return 0;
    seen.add(o.id);
    const k = kids(o.id);
    return k.length ? k.reduce((s, c) => s + leafCount(c, seen), 0) : 1;
  };
  const total = Math.max(1, roots.reduce((s, r) => s + leafCount(r), 0));
  let slot = 0;
  const ordered: Objective[] = [];
  const place = (o: Objective): number => {
    if (ordered.includes(o)) return pos.get(o.id)?.a ?? 0;
    ordered.push(o);
    const k = kids(o.id).filter((c) => !ordered.includes(c));
    const a = k.length ? k.map(place).reduce((s, x) => s + x, 0) / k.length : -Math.PI / 2 + ((slot++ + 0.5) / total) * Math.PI * 2;
    const r = RING[o.horizon];
    pos.set(o.id, { x: C + r * Math.cos(a), y: C + r * Math.sin(a), a });
    return a;
  };
  roots.forEach(place);
  const short = (t: string) => (t.length > 18 ? `${t.slice(0, 17)}…` : t);
  return (
    <div className="map-wrap">
      <svg viewBox={`-60 -24 ${S + 120} ${S + 60}`} role="img" aria-label="Mapa de objetivos">
        {HORIZONS.map((h) => (
          <g key={h}>
            <circle cx={C} cy={C} r={RING[h]} fill="none" stroke="currentColor" strokeOpacity={0.09} strokeDasharray="3 5" />
            <text x={C} y={C - RING[h] + 11} textAnchor="middle" fontSize="8.5" fill="currentColor" fillOpacity={0.38} fontWeight={700} letterSpacing="0.06em">{HORIZON_LABEL[h].toUpperCase()}</text>
          </g>
        ))}
        {ordered.map((o) => {
          const p = pos.get(o.id)!;
          const parent = o.parentId ? pos.get(o.parentId) : undefined;
          const from = parent ?? { x: C, y: C };
          return <line key={`l${o.id}`} x1={from.x} y1={from.y} x2={p.x} y2={p.y} stroke={colorOf(o.area)} strokeOpacity={parent ? 0.55 : 0.22} strokeWidth={parent ? 1.6 : 1.1} />;
        })}
        <circle cx={C} cy={C} r={36} fill="var(--accent)" />
        <text x={C} y={C + 4} textAnchor="middle" fontSize="11" fontWeight={800} fill="var(--accent-ink)">Minha vida</text>
        {ordered.map((o) => {
          const p = pos.get(o.id)!;
          const al = alignment(o, today);
          const warn = al.status === 'risco' || al.status === 'abaixo';
          const pct = o.total ? Math.min(1, (o.done ?? 0) / o.total) : undefined;
          // rótulo para fora, na direção do raio: nunca em cima do centro
          const cx = Math.cos(p.a), cy = Math.sin(p.a);
          const lx = p.x + cx * 18, ly = p.y + cy * 18 + 4;
          const anchor = Math.abs(cx) < 0.35 ? 'middle' : cx > 0 ? 'start' : 'end';
          return (
            <g key={o.id} className="map-node" onClick={() => onOpen(o.id)} role="button" aria-label={o.title}>
              <circle cx={p.x} cy={p.y} r={16} fill="transparent" />
              <circle cx={p.x} cy={p.y} r={10} fill={o.state === 'future' ? 'var(--card)' : colorOf(o.area)} stroke={colorOf(o.area)} strokeWidth={2} />
              {pct !== undefined && pct > 0 && (
                <circle cx={p.x} cy={p.y} r={13} fill="none" stroke={colorOf(o.area)} strokeWidth={2.2} strokeDasharray={`${pct * 81.7} 81.7`} transform={`rotate(-90 ${p.x} ${p.y})`} strokeLinecap="round" />
              )}
              {warn && <circle cx={p.x + 8} cy={p.y - 8} r={4} fill="#d08a2e" stroke="var(--card)" strokeWidth={1.5} />}
              <text x={lx} y={cy > 0.35 ? ly + 6 : cy < -0.35 ? ly - 4 : ly} textAnchor={anchor} fontSize="12" fontWeight={650} fill="currentColor" paintOrder="stroke" stroke="var(--card)" strokeWidth={4} strokeLinejoin="round">{short(o.title)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function ObjectiveCard({ o, all, today, onOpen }: { o: Objective; all: Objective[]; today: string; onOpen: () => void }) {
  const a = alignment(o, today);
  const parent = all.find((p) => p.id === o.parentId);
  return (
    <button className="card tap" onClick={onOpen}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <div className="ttl">{o.title}</div>
          <div className="meta">{HORIZON_LABEL[o.horizon]}{o.area ? ` · ${o.area}` : ''}{parent ? ` · parte de ${parent.title}` : ''}{o.state === 'future' ? ' · futuro' : ''}</div>
        </div>
        <span className={`badge${a.status === 'abaixo' || a.status === 'risco' ? ' warn' : a.status === 'sem-dados' ? ' grey' : ''}`}>{ALIGNMENT_LABEL[a.status]}</span>
      </div>
      {o.total !== undefined && <div className="progress"><div style={{ width: `${Math.min(100, ((o.done ?? 0) / o.total) * 100)}%` }} /></div>}
      <div className="meta">{a.message}</div>
    </button>
  );
}

function ObjectiveSheet({ o, all, today, onClose, onEdit, onChild }: { o: Objective; all: Objective[]; today: string; onClose: () => void; onEdit: () => void; onChild: () => void }) {
  const ui = useUI();
  const a = alignment(o, today);
  const parent = all.find((p) => p.id === o.parentId);
  const children = all.filter((c) => c.parentId === o.id && c.state !== 'done');
  const warn = a.status === 'abaixo' || a.status === 'risco';
  const fmt = (n?: number) => (n === undefined ? '–' : (Math.round(n * 10) / 10).toLocaleString('pt-BR'));
  return (
    <Sheet onClose={onClose} title={o.title}>
      <div className="stack">
        <div className="row wrap">
          <span className="badge">{HORIZON_LABEL[o.horizon]}</span>
          {o.area && <span className="badge grey">{o.area}</span>}
          <span className={`badge${warn ? ' warn' : ''}`}>{ALIGNMENT_LABEL[a.status]}</span>
        </div>
        {o.motivation && <p style={{ fontStyle: 'italic' }}>“{o.motivation}”</p>}
        {parent && <p className="meta">Parte de: {parent.title}</p>}

        {o.total !== undefined && (
          <div className="card">
            <div className="row"><b className="grow">{o.done ?? 0} de {o.total} {o.unit ?? ''}</b>
              <div className="stepper">
                <button aria-label="Menos um" onClick={() => ui.run(() => A.addProgress(o.id, -1))}>−</button>
                <button aria-label="Mais um" onClick={() => ui.run(() => A.addProgress(o.id, 1), `+1 ${o.unit ?? ''}`)}>+</button>
              </div>
            </div>
            <div className="progress"><div style={{ width: `${Math.min(100, ((o.done ?? 0) / o.total) * 100)}%` }} /></div>
            {a.status !== 'sem-dados' && a.status !== 'concluido' && (
              <div>
                <div className="kv"><span>Faltam</span><b>{fmt(a.remaining)} {o.unit ?? ''}</b></div>
                <div className="kv"><span>Dias até o prazo / disponíveis</span><b>{fmt(a.daysLeft)} / {fmt(a.availableDays)}</b></div>
                <div className="kv"><span>Ritmo necessário</span><b>{fmt(a.neededPerDay)} por dia</b></div>
                <div className="kv"><span>Seu ritmo real</span><b>{fmt(a.currentPerDay)} por dia</b></div>
                {a.plannedPerDay !== undefined && <div className="kv"><span>Ritmo do seu plano</span><b>{fmt(a.plannedPerDay)} por dia</b></div>}
                {a.hoursNeeded !== undefined && <div className="kv"><span>Horas necessárias</span><b>{fmt(a.hoursNeeded)} h</b></div>}
                {a.hoursAvailable !== undefined && <div className="kv"><span>Horas reservadas até o prazo</span><b>{fmt(a.hoursAvailable)} h</b></div>}
              </div>
            )}
          </div>
        )}
        {o.milestones && o.milestones.length > 0 && (
          <div className="list">
            {o.milestones.map((m) => (
              <button key={m.id} className={`li${m.done ? ' done' : ''}`} onClick={() => ui.run(async () => { const before = structuredClone(o); await A.saveObjective({ ...o, milestones: o.milestones!.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)) }); return async () => void (await db.objectives.put(before)); })}>
                <span className={`check${m.done ? ' on' : ''}`} />
                <span className="grow ttl">{m.text}</span>
              </button>
            ))}
          </div>
        )}
        <p className="meta">{a.message}</p>
        {warn && (
          <div className="note">
            O plano atual não alcança o prazo. Escolha um caminho (nada muda sozinho):
            <div className="chips" style={{ marginTop: 10 }}>
              {ALIGNMENT_OPTIONS.map((opt) => <button key={opt} className="chip" onClick={onEdit}>{opt}</button>)}
            </div>
          </div>
        )}
        {o.nextAction && <div className="soft">Próxima ação: <b>{o.nextAction}</b></div>}
        {children.length > 0 && <p className="meta">Metas menores ligadas: {children.map((c) => c.title).join(' · ')}</p>}
        <div className="grid2">
          {o.nextAction && <button className="btn primary" style={{ gridColumn: 'span 2' }} onClick={() => ui.run(() => A.setPriority(today, { text: o.nextAction!, objectiveId: o.id }), 'Virou a prioridade de hoje')}>Usar como prioridade de hoje</button>}
          <button className="btn" onClick={onChild}>+ Meta menor ligada</button>
          <button className="btn" onClick={onEdit}>Editar</button>
          <button className="btn" onClick={() => ui.run(async () => { const before = { ...o }; await A.saveObjective({ ...o, state: o.state === 'done' ? 'active' : 'done' }); onClose(); return async () => void (await db.objectives.put(before)); }, 'Objetivo concluído')}>Concluir</button>
          <button className="btn danger" onClick={() => ui.run(async () => { const u = await A.deleteObjective(o.id); onClose(); return u; }, 'Objetivo apagado')}>Apagar</button>
        </div>
      </div>
    </Sheet>
  );
}

const fmtH = (h: number) => `${(Math.round(h * 10) / 10).toLocaleString('pt-BR')} h`;

export function ObjectiveForm({ o, all, onDone }: { o: Partial<Objective>; all: Objective[]; onDone: (id?: string) => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<Objective>>(o);
  const [more, setMore] = useState(!!o.id);
  const [ms, setMs] = useState('');
  const set = (k: keyof Objective, v: unknown) => setF({ ...f, [k]: v === '' ? undefined : v });
  const num = (v: string) => (v === '' ? undefined : Number(v.replace(',', '.')));
  const err = firstError(
    checkNum(f.total, { min: 0, minExclusive: true, label: 'A quantidade total' }),
    checkNum(f.done, { min: 0, max: f.total, label: 'O que já foi feito' }),
    checkNum(f.minPerUnit, { min: 0, minExclusive: true, max: 1440, label: 'Minutos por unidade' }),
    checkNum(f.hoursPerWeek, { min: 0, max: 112, label: 'Horas por semana' }),
    checkNum(f.daysPerWeek, { min: 1, max: 7, int: true, label: 'Dias por semana' }),
  );
  // análise de viabilidade AO VIVO, antes de salvar
  const today = logicalDate(Date.now());
  const live = !err && f.total && f.deadline ? alignment({ createdAt: Date.now(), ...f, state: 'active' } as Objective, today) : undefined;
  const fits = live?.hoursNeeded !== undefined && live.hoursAvailable !== undefined && f.minPerUnit ? Math.min(f.total!, (f.done ?? 0) + Math.floor((live.hoursAvailable * 60) / f.minPerUnit)) : undefined;
  return (
    <div className="stack">
      <input type="text" placeholder="Objetivo. Ex.: Concluir o curso de ATB" value={f.title ?? ''} autoFocus onChange={(e) => set('title', e.target.value)} />
      <span className="label">Horizonte</span>
      <div className="chips">
        {(['1s', '1m', '3m', '6m', '1a'] as const).map((x) => (
          <button key={x} className={`chip${f.horizon === x ? ' on' : ''}`} onClick={() => set('horizon', x)}>{HORIZON_LABEL[x]}</button>
        ))}
      </div>
      <span className="label">Área</span>
      <div className="chips">
        {AREAS.map((x) => (
          <button key={x} className={`chip${f.area === x ? ' on' : ''}`} onClick={() => set('area', f.area === x ? undefined : x)}>{x}</button>
        ))}
      </div>
      <input type="text" placeholder="Próxima ação concreta (opcional)" value={f.nextAction ?? ''} onChange={(e) => set('nextAction', e.target.value)} />
      {!more ? (
        <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setMore(true)}>Mais detalhes: quantidade, prazo, tempo (opcional)</button>
      ) : (
        <>
          <input type="text" placeholder="Por que isso importa para mim?" value={f.motivation ?? ''} onChange={(e) => set('motivation', e.target.value)} />
          <div className="grid2">
            <label className="field"><span>Quantidade total</span><NumInput inputMode="decimal" value={f.total ?? ''} onChange={(e) => set('total', num(e.target.value))} /></label>
            <label className="field"><span>Unidade</span><input type="text" placeholder="aulas" value={f.unit ?? ''} onChange={(e) => set('unit', e.target.value)} /></label>
            <label className="field"><span>Já feito</span><NumInput inputMode="decimal" value={f.done ?? ''} onChange={(e) => set('done', num(e.target.value))} /></label>
            <label className="field"><span>Prazo</span><input type="date" value={f.deadline ?? ''} onChange={(e) => set('deadline', e.target.value)} /></label>
            <label className="field"><span>Minutos por unidade</span><NumInput inputMode="decimal" value={f.minPerUnit ?? ''} onChange={(e) => set('minPerUnit', num(e.target.value))} /></label>
            <label className="field"><span>Horas por semana reservadas</span><NumInput inputMode="decimal" value={f.hoursPerWeek ?? ''} onChange={(e) => set('hoursPerWeek', num(e.target.value))} /></label>
            <label className="field"><span>Dias disponíveis por semana</span><NumInput min={1} max={7} value={f.daysPerWeek ?? ''} onChange={(e) => set('daysPerWeek', num(e.target.value))} /></label>
            <label className="field"><span>Prioridade</span>
              <select value={f.priority ?? ''} onChange={(e) => set('priority', e.target.value ? (Number(e.target.value) as 1 | 2 | 3) : undefined)}>
                <option value="">—</option><option value="1">Alta</option><option value="2">Média</option><option value="3">Baixa</option>
              </select>
            </label>
          </div>
          {err && <p className="err">{err}</p>}
          {live && live.status !== 'sem-dados' && (
            <div className={`soft${live.status === 'risco' || live.status === 'abaixo' ? ' warnbox' : ''}`}>
              {live.status === 'risco' && live.hoursNeeded !== undefined && live.hoursAvailable !== undefined && live.hoursAvailable < live.hoursNeeded ? (
                <>
                  <b>Essa meta precisa de um ajuste.</b>
                  <div>Você precisa de {fmtH(live.hoursNeeded)} e tem {fmtH(live.hoursAvailable)} reservadas até o prazo.</div>
                  {fits !== undefined && <div>Nesse ritmo, conclui {fits} de {f.total} {f.unit ?? ''}. Faltam {fmtH(live.hoursNeeded - live.hoursAvailable)}.</div>}
                  <div className="meta" style={{ marginTop: 6 }}>Opções: estender o prazo, diminuir a quantidade ou reservar mais horas. Nada muda sozinho.</div>
                </>
              ) : (
                <><b>{ALIGNMENT_LABEL[live.status]}.</b> {live.message}</>
              )}
            </div>
          )}
          <input type="text" placeholder="Critério de conclusão (metas sem número)" value={f.criterion ?? ''} onChange={(e) => set('criterion', e.target.value)} />
          <span className="label">Marcos (para metas sem número)</span>
          {(f.milestones ?? []).map((m) => (
            <div key={m.id} className="row"><span className="grow">{m.text}</span><button className="link" onClick={() => set('milestones', f.milestones!.filter((x) => x.id !== m.id))}>Tirar</button></div>
          ))}
          <div className="row">
            <input type="text" placeholder="Novo marco" value={ms} onChange={(e) => setMs(e.target.value)} />
            <button className="btn" disabled={!ms.trim()} onClick={() => { set('milestones', [...(f.milestones ?? []), { id: newId(), text: ms.trim(), done: false }]); setMs(''); }}>+</button>
          </div>
          <select value={f.parentId ?? ''} onChange={(e) => set('parentId', e.target.value)}>
            <option value="">Não faz parte de outro objetivo</option>
            {all.filter((x) => x.id !== f.id && x.state !== 'done').map((x) => <option key={x.id} value={x.id}>Parte de: {x.title}</option>)}
          </select>
          <label className="row meta"><input type="checkbox" checked={f.state === 'future'} onChange={(e) => set('state', e.target.checked ? 'future' : 'active')} /> Objetivo futuro (ainda não ativo)</label>
        </>
      )}
      <div className="btnrow">
        <button className="btn primary" disabled={!f.title?.trim() || !f.horizon || !!err} onClick={() => ui.run(async () => { const saved = await A.saveObjective({ ...f, title: f.title!.trim(), horizon: f.horizon! }); onDone(saved.id); }, 'Objetivo salvo')}>Salvar</button>
        <button className="btn ghost" onClick={() => onDone()}>Cancelar</button>
      </div>
    </div>
  );
}

/* ================= Aba Objetivos: um objetivo no centro, ligado ao que fazer ================= */

const FREQS: ActionFreq[] = ['dia', 'semana', 'mes'];
const FREQ_STYLE: Record<ActionFreq, { ink: string; soft: string; dot: string }> = {
  dia: { ink: '#8a4e25', soft: '#f3e9de', dot: '#c77d4a' },
  semana: { ink: '#2f4f7a', soft: '#e3eaf4', dot: '#4a6fa5' },
  mes: { ink: '#5b4a86', soft: '#ece8f5', dot: '#7a68a8' },
};
const WEEK = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function whenText(a: ObjectiveAction) {
  if (a.freq === 'dia') return `${a.weekdays?.length && a.weekdays.length < 7 ? a.weekdays.map((d) => WEEK[d].toLowerCase()).join(', ') : 'todo dia'}, ${h12(a.time)}`;
  if (a.freq === 'semana') return `${(a.weekdays?.length ? a.weekdays : [6]).map((d) => WEEK[d].toLowerCase()).join(', ')}, ${h12(a.time)}`;
  return `dia ${a.monthDay ?? 1}, ${h12(a.time)}`;
}

export function ObjetivosTab({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  void ui;
  const { items: sItems, meta: sMeta } = useStudy();
  const all = useLiveQuery(() => db.objectives.toArray(), [], []);
  const plans = useLiveQuery(() => db.plans.where('date').between(addDaysLocal(today, -40), addDaysLocal(today, 40), true, true).toArray(), [today], []);
  const [selId, setSelId] = usePersistent<string | null>('objSel', null);
  const [overview, setOverview] = useState(false);
  const [detail, setDetail] = useState(false);
  const [editing, setEditing] = useState<Partial<Objective> | null>(null);
  const [action, setAction] = useState<Partial<ObjectiveAction> | null>(null);
  const visible = all.filter((o) => o.state !== 'done');
  const studySel = !!selId?.startsWith('study:') && !!sMeta;
  const sel = studySel ? undefined : visible.find((o) => o.id === selId) ?? visible[0];
  useEffect(() => {
    const onSel = () => { try { setSelId(JSON.parse(localStorage.getItem('mv:objSel') ?? 'null')); } catch { /* */ } setTimeout(() => document.getElementById('obj-detail')?.scrollIntoView({ behavior: 'smooth' }), 80); };
    const onNew = () => setEditing({ horizon: '1m' });
    window.addEventListener('mv:obj-sel', onSel);
    window.addEventListener('mv:obj-new', onNew);
    return () => { window.removeEventListener('mv:obj-sel', onSel); window.removeEventListener('mv:obj-new', onNew); };
  });

  const [nG, setNG] = useState(0);
  useEffect(() => setMastheadSub('objetivos', nG === 0 ? 'o seu caminho' : `${nG} ${nG === 1 ? 'objetivo' : 'objetivos'} em ${['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(today.slice(5, 7)) - 1]}`), [nG, today]);
  if (overview) return <ObjetivosPage today={today} onBack={() => setOverview(false)} />;

  const actions = sel?.actions ?? [];
  const weekly = actions.filter((a) => a.freq !== 'mes').map((a) => actionProgress(a, plans as DayPlan[], today));
  const wExp = weekly.reduce((n, p) => n + p.expected, 0);
  const wDone = weekly.reduce((n, p) => n + p.done, 0);
  const sub = sel
    ? `${HORIZON_LABEL[sel.horizon]}${sel.deadline ? ` · faltam ${Math.max(0, daysBetween(today, sel.deadline))} dias` : ''}${wExp ? ` · ${wDone} de ${wExp} na semana` : ''}`
    : '';

  const studyGoals: (SceneGoal & { sub: string; pace?: string; deadline?: string })[] = [];
  if (sMeta && sItems.length) {
    const names = sMeta.goals.length ? sMeta.goals : [{ key: 'r1', name: 'Estudos' }, { key: 'projeto', name: 'Projeto' }];
    const st = sItems.filter(isStudy);
    const pj = sItems.filter((i) => i.kind === 'projeto');
    const ps = progressOf(st);
    const pp = progressOf(pj);
    for (const g of names) {
      if (g.key === 'projeto' && pj.some((i) => i.status !== 'feito')) studyGoals.push({ id: 'study:projeto', name: g.name, pct: pp.pct, path: 'road', color: '#D99A2B', sub: `${pp.done} de ${pp.total} tarefas`, pace: paceFinish(pj, today), deadline: sMeta.deadline });
      else if (g.key !== 'projeto' && st.length) studyGoals.push({ id: 'study:' + g.key, name: g.name, pct: ps.pct, path: 'road', color: '#B98A63', sub: `${ps.done} de ${ps.total} temas`, pace: paceFinish(st, today), deadline: sMeta.deadline });
    }
  }
  const objGoals: (SceneGoal & { sub: string; pace?: string; deadline?: string })[] = visible.map((o, i) => ({
    id: o.id,
    name: o.title,
    pct: objPct(o),
    path: ROAD_AREA.test(`${o.area ?? ''} ${o.title}`) ? 'road' : 'sand',
    color: FLAG_COLORS[i % FLAG_COLORS.length],
    sub: `${HORIZON_LABEL[o.horizon]}${o.deadline ? ` · até ${o.deadline.split('-').reverse().slice(0, 2).join('/')}` : ''}`,
  }));
  const allGoals = [...studyGoals, ...objGoals];
  const nGoals = allGoals.length;
  if (nGoals !== nG) queueMicrotask(() => setNG(nGoals));
  const pickGoal = (id: string) => {
    setSelId(id.startsWith('study:') ? 'study:mapa' : id);
    setTimeout(() => document.getElementById('obj-detail')?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  return (
    <div className="objetivos">
      <div className="scenewrap">
        <GoalScene goals={allGoals} hospital={settings.hospital} onPick={pickGoal} />
        <div className="figcap">O caminho</div>
      </div>
      {allGoals.length > 0 && (
        <div className="goallist">
          {allGoals.map((g) => (
            <button key={g.id} className={(studySel ? g.id.startsWith('study:') : sel?.id === g.id) ? 'on' : ''} onClick={() => pickGoal(g.id)}>
              <span className="gt"><i style={{ background: g.color }} />{g.name}</span>
              {g.pace ? <span className="gpace">Nesse ritmo, você chega em <b>{ddmm(g.pace)}</b></span> : <span className="gpace none">Ainda sem histórico para estimar a chegada</span>}
              <small>{g.sub}{g.deadline ? ` · prazo ${ddmm(g.deadline)}` : ''}</small>
            </button>
          ))}
        </div>
      )}
      {allGoals.length > 0 && <div className="linkrow" style={{ justifyContent: 'center', margin: '0 0 14px' }}><button className="link" onClick={() => setEditing({ horizon: '1m' })}>Criar outro objetivo</button></div>}
      <div id="obj-detail" />
      {studySel && <StudyPlanMap today={today} />}

      {studySel ? null : !sel ? (
        <div className="card" style={{ textAlign: 'center', padding: 24 }}>
          <div className="ttl" style={{ fontSize: 18 }}>Coloque um objetivo no centro</div>
          <p className="meta" style={{ margin: '8px 0 16px' }}>Por exemplo: “Me alimentar bem” em 1 mês. Depois diga o que fazer todo dia, toda semana e todo mês. Cada ação entra sozinha na sua agenda.</p>
          <button className="btn primary" onClick={() => setEditing({ horizon: '1m' })}>Criar meu primeiro objetivo</button>
        </div>
      ) : (
        <div className="cols">
          <div>
            <h2 className="objtitle">{sel.title}</h2>
            <div className="mmap" role="group" aria-label={`Mapa do objetivo ${sel.title}`}>
              <button className="mcenter" onClick={() => setDetail(true)}>
                <b>{sel.title}</b>
                <span>{sub}</span>
              </button>
              <div className="mtrunk" />
              <div className="mbranches">
                {FREQS.map((fq) => {
                  const list = actions.filter((a) => a.freq === fq);
                  return (
                    <div key={fq} className="mbranch" style={{ ['--bc' as string]: FREQ_STYLE[fq].dot }}>
                      <button className="mnode" style={{ background: FREQ_STYLE[fq].soft, color: FREQ_STYLE[fq].ink }} onClick={() => setAction({ freq: fq })}>{FREQ_LABEL[fq]}</button>
                      {list.map((a) => (
                        <button key={a.id} className="mleaf" onClick={() => setAction(a)}>{a.text}</button>
                      ))}
                      <button className="mleaf add" onClick={() => setAction({ freq: fq })}>+ ação</button>
                    </div>
                  );
                })}
              </div>
            </div>
            <Suggestions o={sel} today={today} />
            {sel.motivation && <p className="meta" style={{ fontStyle: 'italic', margin: '-4px 4px 12px' }}>“{sel.motivation}”</p>}
          </div>
          <div>
            {FREQS.map((fq) => {
              const list = actions.filter((a) => a.freq === fq);
              if (!list.length) return null;
              return (
                <div key={fq}>
                  <span className="grouplabel" style={{ color: FREQ_STYLE[fq].ink }}>{FREQ_LABEL[fq]}</span>
                  {list.map((a) => {
                    const p = actionProgress(a, plans as DayPlan[], today);
                    return (
                      <button key={a.id} className="act" onClick={() => setAction(a)}>
                        <i style={{ background: FREQ_STYLE[fq].dot }} />
                        <div>
                          <b>{a.text}</b>
                          <span>Na agenda · {whenText(a)}</span>
                        </div>
                        <span className="cnt">{p.done} de {p.expected}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
            {!actions.length && <p className="meta" style={{ margin: '4px 4px 12px' }}>O que você precisa fazer para isso acontecer? Toque em “Todo dia”, “Toda semana” ou “Todo mês”.</p>}
            <button className="dashed" style={{ marginTop: 8 }} onClick={() => setAction({ freq: 'dia' })}>+ O que mais preciso fazer?</button>
            <div className="linkrow" style={{ marginTop: 12 }}>
              <button className="link" onClick={() => setDetail(true)}>Detalhes e progresso</button>
              <button className="link" onClick={() => setOverview(true)}>Visão por prazo</button>
            </div>
          </div>
        </div>
      )}

      {sel && detail && !editing && (
        <ObjectiveSheet o={sel} all={all} today={today} onClose={() => setDetail(false)} onEdit={() => setEditing(sel)} onChild={() => setEditing({ parentId: sel.id, area: sel.area, horizon: nextHorizon(sel.horizon) })} />
      )}
      {editing && (
        <Sheet onClose={() => setEditing(null)} title={editing.id ? 'Editar objetivo' : 'Novo objetivo'}>
          <ObjectiveForm o={editing} all={all} onDone={(id) => { setEditing(null); setDetail(false); if (id) setSelId(id); }} />
        </Sheet>
      )}
      {sel && action && <ActionSheet o={sel} a={action} today={today} onClose={() => setAction(null)} />}
    </div>
  );
}

function addDaysLocal(date: string, n: number) {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Uma ação do objetivo: o que, com que frequência e quando. Salvar já coloca na agenda. */
function ActionSheet({ o, a, today, onClose }: { o: Objective; a: Partial<ObjectiveAction>; today: string; onClose: () => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<ObjectiveAction>>({ time: a.freq === 'mes' ? '20:00' : a.freq === 'semana' ? '10:00' : '12:00', duration: 15, monthDay: 1, ...a });
  const set = (patch: Partial<ObjectiveAction>) => setF({ ...f, ...patch });
  const days = f.weekdays ?? (f.freq === 'semana' ? [6] : []);
  const toggleDay = (d: number) => set({ weekdays: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort() });
  const save = (actions: ObjectiveAction[], msg: string) =>
    ui.run(async () => {
      const before = structuredClone(o);
      await A.saveObjective({ ...o, actions });
      await A.syncObjectiveBlocks(o.id, today);
      onClose();
      return async () => {
        await db.objectives.put(before);
        await A.syncObjectiveBlocks(o.id, today);
      };
    }, msg);
  const ok = !!f.text?.trim() && !!f.freq && !!f.time && (f.freq !== 'semana' || days.length > 0);
  return (
    <Sheet onClose={onClose} title={a.id ? 'Editar ação' : 'O que preciso fazer?'}>
      <div className="stack">
        <input type="text" placeholder="Ex.: Escolher bem meu prato no almoço" value={f.text ?? ''} autoFocus={!a.id} onChange={(e) => set({ text: e.target.value })} />
        <div className="seg">
          {FREQS.map((fq) => <button key={fq} className={f.freq === fq ? 'on' : ''} onClick={() => set({ freq: fq, weekdays: fq === 'semana' ? [6] : undefined })}>{FREQ_LABEL[fq]}</button>)}
        </div>
        {f.freq !== 'mes' ? (
          <>
            <span className="label">{f.freq === 'semana' ? 'Em que dia?' : 'Em quais dias? (nenhum marcado = todos)'}</span>
            <div className="chips">
              {WEEK.map((w, d) => <button key={d} className={`chip${days.includes(d) ? ' on' : ''}`} onClick={() => toggleDay(d)}>{w}</button>)}
            </div>
          </>
        ) : (
          <label className="field"><span>Dia do mês</span><NumInput min={1} max={28} value={f.monthDay ?? 1} onChange={(e) => set({ monthDay: Math.min(28, Math.max(1, Number(e.target.value) || 1)) })} /></label>
        )}
        <div className="grid2">
          <label className="field"><span>Horário</span><input type="time" value={f.time ?? ''} onChange={(e) => set({ time: e.target.value })} /></label>
          <label className="field"><span>Duração</span>
            <div className="stepper"><button aria-label="Menos 5 minutos" onClick={() => set({ duration: Math.max(5, (f.duration ?? 15) - 5) })}>−</button><span>{f.duration} min</span><button aria-label="Mais 5 minutos" onClick={() => set({ duration: (f.duration ?? 15) + 5 })}>+</button></div>
          </label>
        </div>
        <p className="meta">Entra sozinha na sua agenda nos dias certos{o.deadline ? `, até ${o.deadline.split('-').reverse().join('/')}` : ''}. Você pode arrastar no dia, se precisar.</p>
        <button className="btn primary big" disabled={!ok} onClick={() => {
          const item: ObjectiveAction = { id: f.id ?? newId(), text: f.text!.trim(), freq: f.freq!, time: f.time!, duration: f.duration ?? 15, weekdays: f.freq === 'mes' ? undefined : days.length ? days : undefined, monthDay: f.freq === 'mes' ? f.monthDay : undefined, category: f.category };
          const list = o.actions ?? [];
          save(a.id ? list.map((x) => (x.id === a.id ? item : x)) : [...list, item], a.id ? 'Ação atualizada na agenda' : 'Ação colocada na agenda');
        }}>Salvar e colocar na agenda</button>
        {a.id && <button className="btn danger" onClick={() => save((o.actions ?? []).filter((x) => x.id !== a.id), 'Ação tirada da agenda')}>Apagar esta ação</button>}
      </div>
    </Sheet>
  );
}

const FLAG_COLORS = ['#4E8F6D', '#3F7BA3', '#B9566F', '#8A7BB0', '#C9844A', '#6E9C9A'];
const ddmm = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
const ROAD_AREA = /estud|trabalh|carreir|resid|profiss|plant|hospital|prova|curso|projeto/i;

/** Quanto do objetivo já foi feito: pela quantidade, pelas etapas ou, sem nada disso, 0. */
function objPct(o: Objective): number {
  if (o.total) return Math.max(0, Math.min(100, Math.round(((o.done ?? 0) / o.total) * 100)));
  if (o.milestones?.length) return Math.round((o.milestones.filter((m) => m.done).length / o.milestones.length) * 100);
  return 0;
}

function Suggestions({ o, today }: { o: Objective; today: string }) {
  const ui = useUI();
  const list = suggestionsFor(o.title, o.area, (o.actions ?? []).map((a) => a.text)).slice(0, 6);
  if (!list.length) return null;
  const add = (sg: Sugg) =>
    ui.run(async () => {
      const before = structuredClone(o);
      const a: ObjectiveAction = { id: crypto.randomUUID(), text: sg.text, freq: sg.freq, time: sg.time, duration: sg.duration, category: sg.category, weekdays: sg.weekdays, monthDay: sg.monthDay };
      await A.saveObjective({ ...o, actions: [...(o.actions ?? []), a] });
      await A.syncObjectiveBlocks(o.id, today);
      return async () => { await db.objectives.put(before); await A.syncObjectiveBlocks(o.id, today); };
    }, `“${sg.text}” entrou no mapa`);
  return (
    <div className="card suggs">
      <div className="ttl" style={{ fontSize: 16 }}>Sugestões para este objetivo</div>
      <p className="meta" style={{ margin: '2px 0 10px' }}>Toque para pôr no mapa. Depois dá para mudar o horário.</p>
      <div className="chips">
        {list.map((sg) => (
          <button key={sg.text} className="chip" onClick={() => add(sg)}>+ {sg.text} <small>· {FREQ_LABEL[sg.freq].toLowerCase()}</small></button>
        ))}
      </div>
    </div>
  );
}
