import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, fromMin, longDate } from '../../core/dates';
import { alignment, ALIGNMENT_LABEL } from '../../core/objectives';
import { pendingDoseSlots, waterToday } from '../../core/plan';
import { HORIZON_LABEL, ITEM_KIND_LABEL, type Horizon, type Item, type ItemKind, type Objective, type Settings, type TemplateBlock, CATEGORY_LABEL, type Category, type BlockKind } from '../../core/types';
import { newId } from '../../core/ids';
import * as A from '../../db/actions';
import { exportAll, importAll, markBackupDone, validateBackup, type BackupFile } from '../../db/backup';
import { db } from '../../db/db';
import { IconBack } from '../icons';
import { useNow, usePersistent } from '../hooks';
import { shareFile } from '../share';
import { useUI } from '../ui';

type Area = 'objetivos' | 'pendencias' | 'inbox' | 'meds' | 'agua' | 'rotinas' | 'dados' | 'ajustes';

export function MinhaVida({ settings, today }: { settings: Settings; today: string }) {
  const [area, setArea] = usePersistent<Area | null>('vidaArea', null);
  useEffect(() => {
    const req = sessionStorage.getItem('mv:vidaOpen');
    if (req) {
      sessionStorage.removeItem('mv:vidaOpen');
      setArea(req as Area);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const inbox = useLiveQuery(() => db.items.where('state').equals('inbox').count(), [], 0);
  const openCount = useLiveQuery(() => db.items.where('state').anyOf('open', 'waiting', 'scheduled').count(), [], 0);
  const objectives = useLiveQuery(() => db.objectives.where('state').equals('active').toArray(), [], []);

  if (area) {
    const back = () => setArea(null);
    const titles: Record<Area, string> = { objetivos: 'Objetivos', pendencias: 'Um dia eu faço', inbox: 'Caixa de entrada', meds: 'Medicações', agua: 'Água', rotinas: 'Rotinas', dados: 'Dados e backup', ajustes: 'Ajustes' };
    return (
      <div>
        <div className="top">
          <button className="iconbtn" aria-label="Voltar" onClick={back}><IconBack /></button>
          <h1 className="grow" style={{ fontSize: 22 }}>{titles[area]}</h1>
        </div>
        {area === 'objetivos' && <Objetivos today={today} />}
        {area === 'pendencias' && <Pendencias today={today} />}
        {area === 'inbox' && <Inbox />}
        {area === 'meds' && <Meds settings={settings} today={today} />}
        {area === 'agua' && <Agua settings={settings} today={today} />}
        {area === 'rotinas' && <Rotinas settings={settings} />}
        {area === 'dados' && <Dados settings={settings} today={today} />}
        {area === 'ajustes' && <Ajustes settings={settings} />}
      </div>
    );
  }

  const top = objectives[0];
  const al = top ? alignment(top, today) : undefined;
  const cards: [Area, string, string][] = [
    ['inbox', 'Caixa de entrada', inbox ? `${inbox} para organizar` : 'Ideias, notas, dúvidas'],
    ['pendencias', 'Um dia eu faço', openCount ? `${openCount} pendências` : 'Pendências futuras'],
    ['meds', 'Medicações', 'Horários e tomadas'],
    ['agua', 'Água', 'Recipientes e histórico'],
    ['rotinas', 'Rotinas', 'Modelos de dia'],
    ['dados', 'Dados e backup', 'Exportar e restaurar'],
  ];
  return (
    <div>
      <div className="top">
        <div><h1>Minha Vida</h1><div className="sub">O que importa para mim</div></div>
      </div>
      <button className="focus" style={{ width: '100%', textAlign: 'left', color: 'inherit' }} onClick={() => setArea('objetivos')}>
        <div className="row" style={{ justifyContent: 'space-between' }}><b style={{ fontSize: 18 }}>Objetivos</b><span className="sub">Abrir ›</span></div>
        {top ? (
          <>
            <div style={{ marginTop: 8, fontWeight: 600 }}>{top.title}</div>
            {al && <div className="sub" style={{ marginTop: 4 }}>{al.message}</div>}
            {al && (al.status === 'abaixo' || al.status === 'risco') && <span className="badge warn" style={{ display: 'inline-block', marginTop: 8 }}>Reavaliar planejamento</span>}
          </>
        ) : (
          <div className="sub" style={{ marginTop: 6 }}>Seus objetivos de 1 semana a 1 ano, ligados à prioridade do dia.</div>
        )}
      </button>
      <div className="grid2">
        {cards.map(([a, t, s]) => (
          <button key={a} className="card" style={{ textAlign: 'left', minHeight: 84 }} onClick={() => setArea(a)}>
            <b>{t}</b>
            <div className="sub" style={{ marginTop: 4 }}>{s}</div>
          </button>
        ))}
      </div>
      <button className="btn ghost" style={{ width: '100%', marginTop: 10 }} onClick={() => setArea('ajustes')}>Ajustes</button>
      <p className="sub" style={{ marginTop: 10 }}>Autocuidado completo, estoque, treino, estudos e finanças chegam nas próximas versões.</p>
    </div>
  );
}

// ---------- Objetivos ----------
function Objetivos({ today }: { today: string }) {
  const ui = useUI();
  const [h, setH] = usePersistent<Horizon | 'todos'>('objH', 'todos');
  const all = useLiveQuery(() => db.objectives.toArray(), [], []);
  const [editing, setEditing] = useState<Partial<Objective> | null>(null);
  const list = all.filter((o) => o.state !== 'done' && (h === 'todos' || o.horizon === h));
  return (
    <div>
      <div className="chips" style={{ marginBottom: 12 }}>
        {(['todos', '1s', '1m', '3m', '6m', '1a'] as const).map((x) => (
          <button key={x} className={`chip${h === x ? ' on' : ''}`} onClick={() => setH(x)}>{x === 'todos' ? 'Todos' : HORIZON_LABEL[x]}</button>
        ))}
      </div>
      {editing ? (
        <ObjectiveForm o={editing} all={all} onDone={() => setEditing(null)} />
      ) : (
        <button className="btn primary" style={{ width: '100%', marginBottom: 12 }} onClick={() => setEditing({ horizon: h === 'todos' ? '1m' : h })}>+ Novo objetivo</button>
      )}
      <div className="stack">
        {list.map((o) => {
          const a = alignment(o, today);
          const parent = all.find((p) => p.id === o.parentId);
          return (
            <div className="card" key={o.id}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <b>{o.title}</b>
                  <div className="sub">{HORIZON_LABEL[o.horizon]}{parent ? ` · parte de: ${parent.title}` : ''}{o.state === 'future' ? ' · futuro' : ''}</div>
                </div>
                <span className={`badge${a.status === 'abaixo' || a.status === 'risco' ? ' warn' : ''}`}>{ALIGNMENT_LABEL[a.status]}</span>
              </div>
              {o.motivation && <div style={{ marginTop: 8, fontStyle: 'italic' }}>“{o.motivation}”</div>}
              {o.total !== undefined && (
                <>
                  <div className="progress"><div style={{ width: `${Math.min(100, ((o.done ?? 0) / o.total) * 100)}%` }} /></div>
                  <div className="sub">{o.done ?? 0} de {o.total} {o.unit ?? ''}</div>
                </>
              )}
              <div className="sub" style={{ marginTop: 6 }}>{a.message}</div>
              {(a.status === 'abaixo' || a.status === 'risco') && (
                <div className="note" style={{ marginTop: 8 }}>
                  O planejamento atual não alcança o prazo. Opções: aumentar o tempo disponível, mudar o ritmo, estender o prazo, reduzir ou dividir o objetivo, ou rever prioridades. Nada é alterado sozinho.
                </div>
              )}
              {o.nextAction && <div style={{ marginTop: 8 }}>Próxima ação: <b>{o.nextAction}</b></div>}
              <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>
                {o.total !== undefined && <button className="btn small" onClick={() => ui.run(() => A.addProgress(o.id, 1), `+1 ${o.unit ?? ''}`)}>+1</button>}
                {o.nextAction && <button className="btn small" onClick={() => ui.run(() => A.setPriority(today, { text: o.nextAction!, objectiveId: o.id }), 'Virou a prioridade de hoje')}>Prioridade de hoje</button>}
                <button className="btn small" onClick={() => setEditing(o)}>Editar</button>
                <button className="btn small" onClick={() => ui.run(async () => { const before = { ...o }; await A.saveObjective({ ...o, state: 'done' }); return async () => { await db.objectives.put(before); }; }, 'Objetivo concluído')}>Concluir</button>
              </div>
            </div>
          );
        })}
        {!list.length && !editing && <div className="empty">Nenhum objetivo aqui ainda.</div>}
      </div>
    </div>
  );
}

function ObjectiveForm({ o, all, onDone }: { o: Partial<Objective>; all: Objective[]; onDone: () => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<Objective>>(o);
  const [more, setMore] = useState(!!o.id);
  const set = (k: keyof Objective, v: unknown) => setF({ ...f, [k]: v === '' ? undefined : v });
  return (
    <div className="card stack" style={{ marginBottom: 12 }}>
      <input type="text" placeholder="Objetivo. Ex.: Concluir curso de ATB" value={f.title ?? ''} autoFocus onChange={(e) => set('title', e.target.value)} />
      <div className="chips">
        {(['1s', '1m', '3m', '6m', '1a'] as const).map((x) => (
          <button key={x} className={`chip${f.horizon === x ? ' on' : ''}`} onClick={() => set('horizon', x)}>{HORIZON_LABEL[x]}</button>
        ))}
      </div>
      <input type="text" placeholder="Próxima ação (opcional)" value={f.nextAction ?? ''} onChange={(e) => set('nextAction', e.target.value)} />
      {!more ? (
        <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setMore(true)}>Mais detalhes (opcional)</button>
      ) : (
        <>
          <input type="text" placeholder="Por que isso importa para mim?" value={f.motivation ?? ''} onChange={(e) => set('motivation', e.target.value)} />
          <div className="row">
            <input type="number" placeholder="Quantidade total" value={f.total ?? ''} onChange={(e) => set('total', e.target.value ? Number(e.target.value) : undefined)} />
            <input type="text" placeholder="unidade (aulas)" value={f.unit ?? ''} onChange={(e) => set('unit', e.target.value)} />
          </div>
          <div className="row">
            <input type="number" placeholder="Já feito" value={f.done ?? ''} onChange={(e) => set('done', e.target.value ? Number(e.target.value) : undefined)} />
            <input type="date" value={f.deadline ?? ''} onChange={(e) => set('deadline', e.target.value)} />
          </div>
          <input type="text" placeholder="Critério de conclusão (para metas sem número)" value={f.criterion ?? ''} onChange={(e) => set('criterion', e.target.value)} />
          <select value={f.parentId ?? ''} onChange={(e) => set('parentId', e.target.value)}>
            <option value="">Não faz parte de outro objetivo</option>
            {all.filter((x) => x.id !== f.id && x.state !== 'done').map((x) => <option key={x.id} value={x.id}>Parte de: {x.title}</option>)}
          </select>
          <label className="row sub"><input type="checkbox" checked={f.state === 'future'} onChange={(e) => set('state', e.target.checked ? 'future' : 'active')} /> Objetivo futuro (ainda não ativo)</label>
        </>
      )}
      <div className="row">
        <button className="btn ghost" onClick={onDone}>Cancelar</button>
        <button className="btn primary grow" disabled={!f.title?.trim() || !f.horizon} onClick={() => ui.run(async () => { await A.saveObjective({ ...f, title: f.title!.trim(), horizon: f.horizon! }); onDone(); }, 'Objetivo salvo')}>Salvar</button>
      </div>
    </div>
  );
}

// ---------- Pendências ----------
const ACTION_KINDS: ItemKind[] = ['pendencia', 'tarefa', 'compra'];

function Pendencias({ today }: { today: string }) {
  const ui = useUI();
  const items = useLiveQuery(() => db.items.where('state').anyOf('open', 'waiting', 'scheduled').toArray(), [], []);
  const [title, setTitle] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = items.filter((i) => !i.kind || ACTION_KINDS.includes(i.kind)).sort((a, b) => a.createdAt - b.createdAt);
  const add = async () => {
    if (!title.trim()) return;
    await A.capture(title.trim(), 'pendencia', undefined, 'open');
    setTitle('');
  };
  return (
    <div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input type="text" className="grow" placeholder="Ex.: Marcar sobrancelha" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn primary" onClick={add}>Adicionar</button>
      </div>
      <p className="sub" style={{ marginBottom: 10 }}>A revisão noturna sugere uma por dia. Elas não aparecem todas na tela Hoje.</p>
      <div className="list">
        {list.map((i) => (
          <div key={i.id}>
            <button className="li" onClick={() => setOpen(open === i.id ? null : i.id)}>
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{i.title}</div>
                <div className="meta">
                  {i.state === 'waiting' ? 'Aguardando resposta' : i.state === 'scheduled' ? `Programada: ${i.scheduledDate ? longDate(i.scheduledDate) : ''}` : 'Em aberto'}
                  {i.durationMin ? ` · ${i.durationMin} min` : ''}
                  {i.due ? ` · prazo ${i.due.split('-').reverse().join('/')}` : ''}
                </div>
              </div>
            </button>
            {open === i.id && <ItemEditor item={i} today={today} onClose={() => setOpen(null)} />}
          </div>
        ))}
        {!list.length && <div className="empty">Nada pendente. Quando lembrar de algo, use o botão de captura.</div>}
      </div>
      <button className="btn ghost" style={{ width: '100%', marginTop: 10 }} onClick={() => ui.open({ type: 'capture', kind: 'pendencia' })}>Capturar por voz</button>
    </div>
  );
}

function ItemEditor({ item, today, onClose }: { item: Item; today: string; onClose: () => void }) {
  const ui = useUI();
  const [next, setNext] = useState(item.nextStep ?? '');
  const [dur, setDur] = useState(item.durationMin ?? '');
  const [due, setDue] = useState(item.due ?? '');
  const saveDetails = () => A.updateItem(item.id, { nextStep: next || undefined, durationMin: dur === '' ? undefined : Number(dur), due: due || undefined });
  return (
    <div style={{ padding: '0 14px 14px', borderBottom: '1px solid var(--line)' }} className="stack">
      <input type="text" placeholder="Próximo passo (ex.: mandar mensagem para o salão)" value={next} onChange={(e) => setNext(e.target.value)} onBlur={saveDetails} />
      <div className="row">
        <input type="number" placeholder="Duração (min)" value={dur} onChange={(e) => setDur(e.target.value)} onBlur={saveDetails} />
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} onBlur={saveDetails} />
      </div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn small" onClick={() => ui.run(async () => { await saveDetails(); await A.scheduleItem(item.id, today); onClose(); }, 'Programada para hoje')}>Hoje</button>
        <button className="btn small" onClick={() => ui.run(async () => { await saveDetails(); await A.scheduleItem(item.id, addDays(today, 1)); onClose(); }, 'Programada para amanhã')}>Amanhã</button>
        <button className="btn small" onClick={() => ui.run(() => A.updateItem(item.id, { state: item.state === 'waiting' ? 'open' : 'waiting' }), item.state === 'waiting' ? 'De volta para em aberto' : 'Aguardando resposta')}>{item.state === 'waiting' ? 'Não estou mais aguardando' : 'Aguardando resposta'}</button>
        <button className="btn small" onClick={() => ui.run(() => A.updateItem(item.id, { state: 'done' }), 'Concluída')}>Concluída</button>
        <button className="btn small ghost" onClick={() => ui.run(() => A.deleteItem(item.id), 'Excluída')}>Excluir</button>
      </div>
    </div>
  );
}

// ---------- Caixa de entrada ----------
function Inbox() {
  const ui = useUI();
  const [tab, setTab] = usePersistent<'novas' | 'notas' | 'duvidas'>('inboxTab', 'novas');
  const items = useLiveQuery(() => db.items.toArray(), [], []);
  const list =
    tab === 'novas'
      ? items.filter((i) => i.state === 'inbox')
      : tab === 'duvidas'
        ? items.filter((i) => i.kind === 'duvida' && i.state !== 'done' && i.state !== 'inbox')
        : items.filter((i) => (i.kind === 'ideia' || i.kind === 'nota' || i.kind === 'impulso') && i.state !== 'done' && i.state !== 'inbox');
  return (
    <div>
      <div className="seg" style={{ marginBottom: 12 }}>
        <button className={tab === 'novas' ? 'on' : ''} onClick={() => setTab('novas')}>Novas</button>
        <button className={tab === 'notas' ? 'on' : ''} onClick={() => setTab('notas')}>Ideias e notas</button>
        <button className={tab === 'duvidas' ? 'on' : ''} onClick={() => setTab('duvidas')}>Dúvidas</button>
      </div>
      <div className="stack">
        {list.sort((a, b) => b.createdAt - a.createdAt).map((i) => (
          <div className="card" key={i.id}>
            <div style={{ fontWeight: 600 }}>{i.title}</div>
            <div className="sub">{i.kind ? ITEM_KIND_LABEL[i.kind] : 'Sem categoria'}{i.context ? ` · ${i.context}` : ''} · {new Date(i.createdAt).toLocaleDateString('pt-BR')}</div>
            <div className="chips" style={{ marginTop: 10 }}>
              {tab === 'novas' ? (
                <>
                  {(['pendencia', 'compra', 'ideia', 'nota', 'duvida'] as ItemKind[]).map((k) => (
                    <button key={k} className={`chip${i.kind === k ? ' on' : ''}`} onClick={() => ui.run(() => A.updateItem(i.id, { kind: k, state: 'open' }), `Virou ${ITEM_KIND_LABEL[k].toLowerCase()}`)}>{ITEM_KIND_LABEL[k]}</button>
                  ))}
                  <button className="chip" onClick={() => ui.run(() => A.deleteItem(i.id), 'Excluída')}>Excluir</button>
                </>
              ) : (
                <>
                  {i.kind !== 'pendencia' && <button className="chip" onClick={() => ui.run(() => A.updateItem(i.id, { kind: 'pendencia' }), 'Virou pendência')}>Virar pendência</button>}
                  <button className="chip" onClick={() => ui.run(() => A.updateItem(i.id, { state: 'done' }), tab === 'duvidas' ? 'Dúvida resolvida' : 'Arquivada')}>{tab === 'duvidas' ? 'Resolvida' : 'Arquivar'}</button>
                </>
              )}
            </div>
          </div>
        ))}
        {!list.length && <div className="empty">{tab === 'novas' ? 'Caixa vazia.' : 'Nada aqui.'}</div>}
      </div>
    </div>
  );
}

// ---------- Medicações ----------
function Meds({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const now = useNow(30000);
  const meds = useLiveQuery(() => db.meds.toArray(), [], []);
  const events = useLiveQuery(() => db.events.where('type').equals('med').toArray(), [], []);
  const [form, setForm] = useState<{ id?: string; name: string; times: string } | null>(null);
  const slots = pendingDoseSlots(meds, events, today, now, settings.dayStartHour);
  const takenToday = events.filter((e) => e.date === today && !e.undone);
  return (
    <div>
      {slots.length > 0 && (
        <div className="stack" style={{ marginBottom: 14 }}>
          {slots.map((s) => (
            <button key={s.time} className="card row" style={{ textAlign: 'left' }} onClick={() => ui.run(() => A.logDose(s), `Registrado: ${s.meds.map((m) => m.name).join(', ')}`)}>
              <div className="grow"><b>Tomei · {s.time}</b><div className="sub">{s.meds.map((m) => m.name).join(', ')}</div></div>
            </button>
          ))}
        </div>
      )}
      {takenToday.length > 0 && <p className="sub">Hoje: {takenToday.map((e) => `${e.data?.name} (${e.data?.time}, registrado às ${new Date(e.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`).join('; ')}</p>}
      <div className="list" style={{ marginTop: 10 }}>
        {meds.map((m) => (
          <button key={m.id} className="li" onClick={() => setForm({ id: m.id, name: m.name, times: m.times.join(', ') })}>
            <div className="grow"><b>{m.name}</b><div className="meta">{m.times.join(' · ')}{m.active ? '' : ' · pausada'}</div></div>
          </button>
        ))}
        {!meds.length && <div className="empty">Nenhuma medicação cadastrada.</div>}
      </div>
      {form ? (
        <div className="card stack" style={{ marginTop: 12 }}>
          <input type="text" placeholder="Nome" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input type="text" placeholder="Horários prescritos: 08:00, 20:00" value={form.times} onChange={(e) => setForm({ ...form, times: e.target.value })} />
          <p className="sub">Use exatamente os horários prescritos. O app não altera doses nem sugere compensar doses esquecidas.</p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn ghost" onClick={() => setForm(null)}>Cancelar</button>
            {form.id && (
              <button className="btn" onClick={() => ui.run(async () => { const m = meds.find((x) => x.id === form.id)!; await A.saveMed({ ...m, active: !m.active }); setForm(null); }, 'Atualizado')}>
                {meds.find((x) => x.id === form.id)?.active ? 'Pausar' : 'Reativar'}
              </button>
            )}
            <button className="btn primary grow" disabled={!form.name.trim()} onClick={() => ui.run(async () => {
              const times = form.times.split(/[,\s]+/).filter((t) => /^\d{1,2}:\d{2}$/.test(t)).map((t) => t.padStart(5, '0'));
              if (!times.length) throw new Error('Informe ao menos um horário no formato 08:00.');
              const prev = form.id ? meds.find((x) => x.id === form.id) : undefined;
              await A.saveMed({ ...(prev ?? {}), id: form.id, name: form.name.trim(), times });
              setForm(null);
            }, 'Medicação salva')}>Salvar</button>
          </div>
        </div>
      ) : (
        <button className="btn" style={{ width: '100%', marginTop: 12 }} onClick={() => setForm({ name: '', times: '' })}>+ Medicação</button>
      )}
      <p className="sub" style={{ marginTop: 12 }}>Estoque, receitas e reposição chegam na próxima etapa.</p>
    </div>
  );
}

// ---------- Água ----------
function Agua({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const events = useLiveQuery(() => db.events.where('type').equals('water').toArray(), [], []);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const [goal, setGoal] = useState(settings.waterGoalMl ? String(settings.waterGoalMl) : '');
  return (
    <div>
      <div className="list">
        {settings.waterContainers.map((c) => (
          <div key={c.id} className="li">
            <div className="grow"><b>{c.name}</b><div className="meta">{c.ml} ml{settings.defaultWaterId === c.id ? ' · botão principal' : ''}</div></div>
            {settings.defaultWaterId !== c.id && <button className="btn small" onClick={() => db.settings.put({ ...settings, defaultWaterId: c.id })}>Usar no botão</button>}
            <button className="btn small ghost" onClick={() => db.settings.put({ ...settings, waterContainers: settings.waterContainers.filter((x) => x.id !== c.id), defaultWaterId: settings.defaultWaterId === c.id ? undefined : settings.defaultWaterId })}>Remover</button>
          </div>
        ))}
        {!settings.waterContainers.length && <div className="empty">Toque no botão de água na tela Hoje para cadastrar seu recipiente.</div>}
      </div>
      <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => ui.open({ type: 'water' })}>+ Recipiente ou registro avulso</button>
      <label className="field" style={{ marginTop: 16 }}>
        Meta diária (opcional, escolhida por você ou por um profissional)
        <div className="row">
          <input type="number" placeholder="ml" value={goal} onChange={(e) => setGoal(e.target.value)} />
          <button className="btn" onClick={() => db.settings.put({ ...settings, waterGoalMl: goal ? Number(goal) : undefined }).then(() => ui.toast('Meta salva'))}>Salvar</button>
        </div>
      </label>
      <div className="section"><span className="label">Últimos 7 dias</span></div>
      <div className="list">
        {days.map((d) => {
          const ml = waterToday(events, d);
          return (
            <div key={d} className="li"><div className="grow">{longDate(d)}</div><b>{(ml / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} L</b>{settings.waterGoalMl ? <span className="meta">/ {(settings.waterGoalMl / 1000).toLocaleString('pt-BR')} L</span> : null}</div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Rotinas (modelos) ----------
const WEEK = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function Rotinas({ settings }: { settings: Settings }) {
  const ui = useUI();
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const [edit, setEdit] = useState<string | null>(null);
  const t = templates.find((x) => x.id === edit);
  if (t) return <TemplateEditor key={t.id} templateId={t.id} settings={settings} onBack={() => setEdit(null)} />;
  return (
    <div>
      <div className="list">
        {templates.map((x) => (
          <button key={x.id} className="li" onClick={() => setEdit(x.id)}>
            <div className="grow"><b>{x.name}</b><div className="meta">{x.blocks.length} atividades</div></div>
            <span className="meta">Editar ›</span>
          </button>
        ))}
      </div>
      <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => ui.run(async () => {
        const base = templates[0];
        const copy = { ...structuredClone(base), id: newId(), name: 'Rotina personalizada', updatedAt: Date.now(), blocks: base.blocks.map((b) => ({ ...b, id: newId() })) };
        await db.templates.put(copy);
        setEdit(copy.id);
      }, 'Nova rotina criada a partir de uma cópia')}>+ Nova rotina (cópia)</button>
      <div className="section"><span className="label">Rotina de cada dia da semana</span></div>
      <div className="list">
        {WEEK.map((w, i) => (
          <div key={w} className="li">
            <div className="grow">{w}</div>
            <select style={{ width: 190 }} value={settings.weekdayTemplate[i] ?? settings.defaultTemplateId} onChange={(e) => db.settings.put({ ...settings, weekdayTemplate: { ...settings.weekdayTemplate, [i]: e.target.value } })}>
              {templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
        ))}
      </div>
      <p className="sub" style={{ marginTop: 10 }}>Mudanças nos modelos valem para os dias que ainda não foram montados. Dias já montados mudam pela Agenda.</p>
    </div>
  );
}

const KINDS: [BlockKind, string][] = [['anchor', 'Âncora'], ['fixed', 'Fixo'], ['flexible', 'Flexível'], ['protected', 'Protegido']];

function TemplateEditor({ templateId, settings, onBack }: { templateId: string; settings: Settings; onBack: () => void }) {
  const ui = useUI();
  const t = useLiveQuery(() => db.templates.get(templateId), [templateId]);
  const [open, setOpen] = useState<string | null>(null);
  if (!t) return null;
  const save = (blocks: TemplateBlock[], name = t.name) => db.templates.put({ ...t, name, blocks: [...blocks].sort((a, b) => dayMin(a.start, settings.dayStartHour) - dayMin(b.start, settings.dayStartHour)), updatedAt: Date.now() });
  const patch = (id: string, p: Partial<TemplateBlock>) => save(t.blocks.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const used = Object.values(settings.weekdayTemplate).includes(t.id) || settings.defaultTemplateId === t.id;
  return (
    <div>
      <button className="link" onClick={onBack}>‹ Rotinas</button>
      <input type="text" value={t.name} onChange={(e) => save(t.blocks, e.target.value)} style={{ fontWeight: 700, margin: '8px 0 12px' }} />
      <div className="list">
        {t.blocks.map((b) => (
          <div key={b.id}>
            <button className="li" onClick={() => setOpen(open === b.id ? null : b.id)}>
              <span className="time">{b.start}</span>
              <div className="grow"><b>{b.title}</b><div className="meta">{KINDS.find((k) => k[0] === b.kind)?.[1]} · {CATEGORY_LABEL[b.category]} · {b.duration} min{b.essential ? ' · essencial' : ''}</div></div>
            </button>
            {open === b.id && (
              <div className="stack" style={{ padding: '0 14px 14px', borderBottom: '1px solid var(--line)' }}>
                <input type="text" value={b.title} onChange={(e) => patch(b.id, { title: e.target.value })} />
                <div className="row">
                  <input type="time" value={b.start} onChange={(e) => patch(b.id, { start: e.target.value })} />
                  <input type="number" step={5} min={0} value={b.duration} onChange={(e) => patch(b.id, { duration: Number(e.target.value) })} />
                  <span className="sub">min</span>
                </div>
                <input type="text" placeholder="Primeiro passo concreto" value={b.firstStep ?? ''} onChange={(e) => patch(b.id, { firstStep: e.target.value || undefined })} />
                <div className="row">
                  <select value={b.category} onChange={(e) => patch(b.id, { category: e.target.value as Category })}>
                    {Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <select value={b.kind} onChange={(e) => patch(b.id, { kind: e.target.value as BlockKind })}>
                    {KINDS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
                <label className="row sub"><input type="checkbox" checked={!!b.essential} onChange={(e) => patch(b.id, { essential: e.target.checked })} /> Essencial (fica no Modo essencial)</label>
                <label className="row sub"><input type="checkbox" checked={!!b.timed} onChange={(e) => patch(b.id, { timed: e.target.checked })} /> Medir tempo pelo Piloto</label>
                <button className="btn small ghost" style={{ alignSelf: 'flex-start' }} onClick={() => ui.run(async () => { const before = t.blocks; await save(t.blocks.filter((x) => x.id !== b.id)); return async () => { await save(before); }; }, 'Removido do modelo')}>Remover do modelo</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => { const nb: TemplateBlock = { id: newId(), title: 'Nova atividade', start: fromMin(dayMin(settings.wakeTime, settings.dayStartHour) + 180), duration: 30, category: 'outro', kind: 'flexible', timed: true }; save([...t.blocks, nb]); setOpen(nb.id); }}>+ Atividade</button>
      {!used && (
        <button className="btn ghost" style={{ width: '100%', marginTop: 10 }} onClick={() => ui.run(async () => { const before = t; await db.templates.delete(t.id); onBack(); return async () => { await db.templates.put(before); }; }, 'Rotina excluída')}>Excluir esta rotina</button>
      )}
    </div>
  );
}

// ---------- Dados e backup ----------
function Dados({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);
  return (
    <div className="stack">
      <div className="soft">
        Seus dados ficam guardados neste aparelho, funcionam sem internet e não são enviados a nenhum servidor. O backup é um arquivo que você salva no iCloud Drive ou em Arquivos.
      </div>
      <div className="card">
        <b>Último backup</b>
        <div className="sub">{settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString('pt-BR') : 'Nenhum ainda'}</div>
        <button className="btn primary" style={{ width: '100%', marginTop: 10 }} onClick={async () => {
          const f = await exportAll();
          const ok = await shareFile(new Blob([JSON.stringify(f)], { type: 'application/json' }), `minha-vida-backup-${today}.json`, 'Backup MINHA VIDA');
          if (ok) { await markBackupDone(); ui.toast('Backup feito'); }
        }}>Fazer backup agora</button>
      </div>
      <div className="card">
        <b>Restaurar um backup</b>
        <div className="sub">Use ao trocar de iPhone ou se precisar recuperar dados.</div>
        <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try { setPending(validateBackup(JSON.parse(await file.text()))); } catch (err) { ui.toast(err instanceof Error ? err.message : 'Arquivo inválido'); }
        }} />
        <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => fileRef.current?.click()}>Escolher arquivo de backup</button>
        {pending && (
          <div className="note" style={{ marginTop: 10 }}>
            Backup de {new Date(pending.exportedAt).toLocaleString('pt-BR')}: {pending.counts.plans} dias, {pending.counts.events} registros, {pending.counts.items} itens, {pending.counts.objectives} objetivos.
            <br />Restaurar substitui os dados atuais deste aparelho.
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn small" onClick={() => setPending(null)}>Cancelar</button>
              <button className="btn small primary" onClick={() => ui.run(async () => { await importAll(pending); setPending(null); }, 'Backup restaurado')}>Restaurar</button>
            </div>
          </div>
        )}
      </div>
      <div className="sub">
        Proteção contra limpeza automática do iPhone: {persisted === true ? 'ativa.' : persisted === false ? 'não concedida ainda (fica mais provável com o app na Tela de Início). Faça backups semanais.' : 'indisponível neste navegador.'}
      </div>
    </div>
  );
}

// ---------- Ajustes ----------
function Ajustes({ settings }: { settings: Settings }) {
  const ui = useUI();
  const [s, setS] = useState(settings);
  const [alts, setAlts] = useState(settings.percebiAlternatives.join('\n'));
  const save = () => ui.run(async () => { await db.settings.put({ ...s, percebiAlternatives: alts.split('\n').map((x) => x.trim()).filter(Boolean) }); }, 'Ajustes salvos');
  return (
    <div className="stack">
      <label className="field">Acordar (usado no alarme do Calendário)<input type="time" value={s.wakeTime} onChange={(e) => setS({ ...s, wakeTime: e.target.value })} /></label>
      <label className="field">Dormir<input type="time" value={s.sleepTime} onChange={(e) => setS({ ...s, sleepTime: e.target.value })} /></label>
      <label className="field">Horário em que a tela Hoje oferece a revisão de amanhã<input type="time" value={s.reviewTime} onChange={(e) => setS({ ...s, reviewTime: e.target.value })} /></label>
      <label className="field">O dia do app vira às
        <select value={s.dayStartHour} onChange={(e) => setS({ ...s, dayStartHour: Number(e.target.value) })}>
          {[0, 2, 3, 4, 5, 6].map((h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
        </select>
      </label>
      <label className="field">Alternativas do Percebi (uma por linha)<textarea value={alts} onChange={(e) => setAlts(e.target.value)} /></label>
      <button className="btn primary big" onClick={save}>Salvar ajustes</button>
      <p className="sub">Mudar os horários de acordar e dormir não reescreve os modelos já criados; ajuste-os em Rotinas.</p>
    </div>
  );
}
