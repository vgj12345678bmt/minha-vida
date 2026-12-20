// Mapa de objetivos: um mapa mental em anéis.
// Centro = Minha vida. Anéis = horizontes (1 ano mais perto do centro, 1 semana na borda).
// Linhas ligam cada objetivo ao objetivo maior do qual faz parte.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { alignment, ALIGNMENT_LABEL, ALIGNMENT_OPTIONS } from '../../core/objectives';
import { newId } from '../../core/ids';
import { HORIZON_LABEL, type Horizon, type Objective } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { PageHead } from '../components/PageHead';
import { Sheet } from '../components/Sheet';
import { usePersistent } from '../hooks';
import { useUI } from '../ui';

export const AREAS = ['Saúde', 'Autocuidado', 'Estudos', 'Carreira', 'Finanças', 'Desenvolvimento pessoal', 'Lazer', 'Experiências'];
const AREA_COLOR: Record<string, string> = {
  Saúde: '#5b8f6f', Autocuidado: '#2f5d47', Estudos: '#47658a', Carreira: '#8a5a8f', Finanças: '#a7692a',
  'Desenvolvimento pessoal': '#6d7f3a', Lazer: '#4f8a8b', Experiências: '#b0606b',
};
const colorOf = (area?: string) => (area && AREA_COLOR[area]) || '#7d8b84';
const HORIZONS: Horizon[] = ['1a', '6m', '3m', '1m', '1s'];
const RING: Record<Horizon, number> = { '1a': 62, '6m': 98, '3m': 132, '1m': 164, '1s': 194 };

export function ObjetivosPage({ today }: { today: string }) {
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
      <PageHead title="Mapa de objetivos" sub="De 1 ano até esta semana" right={<button className="btn primary small" onClick={() => setEditing({ horizon: '1m' })}>+ Novo</button>} />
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

export function ObjectiveForm({ o, all, onDone }: { o: Partial<Objective>; all: Objective[]; onDone: (id?: string) => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<Objective>>(o);
  const [more, setMore] = useState(!!o.id);
  const [ms, setMs] = useState('');
  const set = (k: keyof Objective, v: unknown) => setF({ ...f, [k]: v === '' ? undefined : v });
  const num = (v: string) => (v === '' ? undefined : Number(v.replace(',', '.')));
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
            <label className="field"><span>Quantidade total</span><input type="number" inputMode="decimal" value={f.total ?? ''} onChange={(e) => set('total', num(e.target.value))} /></label>
            <label className="field"><span>Unidade</span><input type="text" placeholder="aulas" value={f.unit ?? ''} onChange={(e) => set('unit', e.target.value)} /></label>
            <label className="field"><span>Já feito</span><input type="number" inputMode="decimal" value={f.done ?? ''} onChange={(e) => set('done', num(e.target.value))} /></label>
            <label className="field"><span>Prazo</span><input type="date" value={f.deadline ?? ''} onChange={(e) => set('deadline', e.target.value)} /></label>
            <label className="field"><span>Minutos por unidade</span><input type="number" inputMode="decimal" value={f.minPerUnit ?? ''} onChange={(e) => set('minPerUnit', num(e.target.value))} /></label>
            <label className="field"><span>Horas por semana reservadas</span><input type="number" inputMode="decimal" value={f.hoursPerWeek ?? ''} onChange={(e) => set('hoursPerWeek', num(e.target.value))} /></label>
            <label className="field"><span>Dias disponíveis por semana</span><input type="number" min={1} max={7} value={f.daysPerWeek ?? ''} onChange={(e) => set('daysPerWeek', num(e.target.value))} /></label>
            <label className="field"><span>Prioridade</span>
              <select value={f.priority ?? ''} onChange={(e) => set('priority', e.target.value ? (Number(e.target.value) as 1 | 2 | 3) : undefined)}>
                <option value="">—</option><option value="1">Alta</option><option value="2">Média</option><option value="3">Baixa</option>
              </select>
            </label>
          </div>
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
        <button className="btn primary" disabled={!f.title?.trim() || !f.horizon} onClick={() => ui.run(async () => { const saved = await A.saveObjective({ ...f, title: f.title!.trim(), horizon: f.horizon! }); onDone(saved.id); }, 'Objetivo salvo')}>Salvar</button>
        <button className="btn ghost" onClick={() => onDone()}>Cancelar</button>
      </div>
    </div>
  );
}
