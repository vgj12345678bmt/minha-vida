// Autocuidado (rotinas guiadas, cuidados periódicos, apoio ao Percebi) e Medicações + estoque.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, longDate } from '../../../core/dates';
import { newId } from '../../../core/ids';
import { pendingDoseSlots } from '../../../core/plan';
import type { CareCycle, CareRoutine, Medication, Product, Settings, StockLevel } from '../../../core/types';
import * as A from '../../../db/actions';
import { db } from '../../../db/db';
import * as M from '../../../db/modules';
import { PageHead } from '../../components/PageHead';
import { Sheet } from '../../components/Sheet';
import { useNow, usePersistent } from '../../hooks';
import { useUI } from '../../ui';

// ================= Autocuidado =================
export function AutocuidadoPage({ settings, today }: { settings: Settings; today: string }) {
  const [tab, setTab] = usePersistent<'rotinas' | 'periodicos' | 'percebi'>('careTab', 'rotinas');
  return (
    <div>
      <PageHead title="Autocuidado" sub="Rotinas com começo, meio e fim" />
      <div className="seg" style={{ marginBottom: 16 }}>
        <button className={tab === 'rotinas' ? 'on' : ''} onClick={() => setTab('rotinas')}>Rotinas</button>
        <button className={tab === 'periodicos' ? 'on' : ''} onClick={() => setTab('periodicos')}>Agendamentos</button>
        <button className={tab === 'percebi' ? 'on' : ''} onClick={() => setTab('percebi')}>Percebi</button>
      </div>
      {tab === 'rotinas' && <Routines today={today} />}
      {tab === 'periodicos' && <Cycles today={today} />}
      {tab === 'percebi' && <PercebiCare settings={settings} />}
    </div>
  );
}

function Routines({ today }: { today: string }) {
  const routines = useLiveQuery(() => db.routines.toArray(), [], []);
  const products = useLiveQuery(() => db.products.toArray(), [], []);
  const [edit, setEdit] = useState<Partial<CareRoutine> | null>(null);
  return (
    <div>
      <p className="meta" style={{ marginBottom: 12 }}>
        Cadastre os passos uma vez, seguindo as orientações do seu dermatologista. No Piloto, a rotina aparece passo a passo e termina com “Concluí e saí do espelho”.
      </p>
      <div className="stack">
        {routines.map((r) => (
          <button key={r.id} className="card tap" onClick={() => setEdit(r)}>
            <div className="ttl">{r.name}</div>
            <div className="meta">{r.steps.length ? r.steps.map((s) => s.text).join(' → ') : 'Sem passos ainda'}</div>
          </button>
        ))}
      </div>
      {!routines.length && (
        <div className="stack">
          <p className="meta">Sugestões para começar (você escreve os passos):</p>
          <div className="chips">
            {['Skincare da manhã', 'Skincare da noite', 'Cuidado com a pele do corpo', 'Curativos', 'Higiene bucal'].map((n) => (
              <button key={n} className="chip" onClick={() => setEdit({ name: n, steps: [] })}>{n}</button>
            ))}
          </div>
        </div>
      )}
      <button className="btn wide" style={{ marginTop: 12 }} onClick={() => setEdit({ name: '', steps: [] })}>+ Rotina guiada</button>
      {edit && <RoutineSheet r={edit} products={products} today={today} onClose={() => setEdit(null)} />}
    </div>
  );
}

function RoutineSheet({ r, products, today, onClose }: { r: Partial<CareRoutine>; products: Product[]; today: string; onClose: () => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<CareRoutine>>(r);
  const [step, setStep] = useState('');
  const [prod, setProd] = useState('');
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const plan = useLiveQuery(() => db.plans.get(today), [today]);
  const careBlocks = plan?.blocks.filter((b) => b.category === 'autocuidado' && b.status === 'planned') ?? [];
  const steps = f.steps ?? [];
  const move = (i: number, d: number) => {
    const s = [...steps];
    const [x] = s.splice(i, 1);
    s.splice(Math.max(0, Math.min(s.length, i + d)), 0, x);
    setF({ ...f, steps: s });
  };
  return (
    <Sheet onClose={onClose} title={r.id ? 'Rotina guiada' : 'Nova rotina guiada'}>
      <div className="stack">
        <input type="text" placeholder="Nome (ex.: Skincare da noite)" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <span className="label">Passos, na ordem</span>
        <div className="list">
          {steps.map((s, i) => (
            <div key={s.id} className="li">
              <span className="time">{i + 1}.</span>
              <div className="grow"><div className="ttl">{s.text}</div>{s.productId && <div className="meta">{products.find((p) => p.id === s.productId)?.name}</div>}</div>
              <button className="link" aria-label="Subir" onClick={() => move(i, -1)}>↑</button>
              <button className="link" aria-label="Tirar passo" onClick={() => setF({ ...f, steps: steps.filter((x) => x.id !== s.id) })}>✕</button>
            </div>
          ))}
          {!steps.length && <div className="empty">Ex.: Lavar o rosto · Aplicar o produto indicado · Protetor solar</div>}
        </div>
        <input type="text" placeholder="Novo passo" value={step} onChange={(e) => setStep(e.target.value)} />
        {products.length > 0 && (
          <select value={prod} onChange={(e) => setProd(e.target.value)}>
            <option value="">Sem produto vinculado</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <button className="btn" disabled={!step.trim()} onClick={() => { setF({ ...f, steps: [...steps, { id: newId(), text: step.trim(), productId: prod || undefined }] }); setStep(''); setProd(''); }}>+ Adicionar passo</button>
        <button className="btn primary" disabled={!f.name?.trim()} onClick={() => ui.run(async () => { const res = await M.put('routines', { ...f, name: f.name!.trim(), steps } as CareRoutine); onClose(); return res.undo; }, 'Rotina salva')}>Salvar</button>
        {r.id && careBlocks.length > 0 && (
          <>
            <span className="label">Usar hoje em</span>
            <div className="chips">
              {careBlocks.map((b) => <button key={b.id} className="chip" onClick={() => ui.run(() => A.updateBlock(today, b.id, { routineId: r.id }), `Ligada a ${b.title}`)}>{b.start} · {b.title}</button>)}
            </div>
          </>
        )}
        {r.id && templates.length > 0 && (
          <button className="btn" onClick={() => ui.run(async () => {
            // liga a rotina a todos os blocos de autocuidado com nome parecido nos modelos
            const key = (f.name ?? '').toLowerCase().split(' ').filter((w) => w.length > 4);
            let n = 0;
            for (const t of templates) {
              let changed = false;
              for (const b of t.blocks) if (b.category === 'autocuidado' && key.some((k) => b.title.toLowerCase().includes(k))) { b.routineId = r.id; changed = true; n++; }
              if (changed) await db.templates.put({ ...t, updatedAt: Date.now() });
            }
            if (!n) throw new Error('Nenhum bloco com nome parecido nos modelos. Use “Usar hoje em”.');
          }, 'Ligada aos modelos de dia')}>Ligar aos modelos de dia</button>
        )}
        {r.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const u = await M.remove('routines', r.id!); onClose(); return u; }, 'Rotina apagada')}>Apagar rotina</button>}
      </div>
    </Sheet>
  );
}

const STAGES: { k: CareCycle['stage']; label: string }[] = [
  { k: 'marcar', label: 'Preciso marcar' },
  { k: 'pedido', label: 'Pedi, aguardando resposta' },
  { k: 'confirmado', label: 'Horário confirmado' },
];

function Cycles({ today }: { today: string }) {
  const cycles = useLiveQuery(() => db.cycles.toArray(), [], []);
  const appts = useLiveQuery(() => db.appts.toArray(), [], []);
  const [edit, setEdit] = useState<Partial<CareCycle> | null>(null);
  const [open, setOpen] = useState<CareCycle | null>(null);
  const sorted = [...cycles].sort((a, b) => (M.cycleDue(b, today).due ? 1 : 0) - (M.cycleDue(a, today).due ? 1 : 0));
  return (
    <div>
      <p className="meta" style={{ marginBottom: 12 }}>Sobrancelha, unhas, dermatologista, laser… O ciclo completo: marcar → aguardar → confirmar → agenda → feito → próxima.</p>
      <div className="list">
        {sorted.map((c) => {
          const d = M.cycleDue(c, today);
          const appt = appts.find((a) => a.id === c.apptId);
          return (
            <button key={c.id} className="li" onClick={() => setOpen(c)}>
              <div className="grow">
                <div className="ttl">{c.name}</div>
                <div className="meta">
                  {c.stage === 'confirmado' && appt ? `Marcado: ${longDate(appt.date)} às ${appt.start}` : c.stage === 'pedido' ? 'Aguardando resposta' : c.stage === 'marcar' ? 'Precisa marcar' : d.dueDate ? `Próxima: ${new Date(d.dueDate + 'T12:00').toLocaleDateString('pt-BR')}` : 'Sem registro ainda'}
                </div>
              </div>
              {(d.due && c.stage === 'ok') && <span className="badge warn">Hora de marcar</span>}
            </button>
          );
        })}
        {!cycles.length && <div className="empty">Nenhum cuidado periódico cadastrado.</div>}
      </div>
      <div className="chips" style={{ marginTop: 12 }}>
        {[['Sobrancelha', 30], ['Unhas', 7], ['Dermatologista', 180]].filter(([n]) => !cycles.some((c) => c.name === n)).map(([n, d]) => (
          <button key={n} className="chip" onClick={() => setEdit({ name: n as string, everyDays: d as number })}>+ {n}</button>
        ))}
        <button className="chip" onClick={() => setEdit({ name: '', everyDays: 30 })}>+ Outro</button>
      </div>
      {edit && <CycleEdit c={edit} onClose={() => setEdit(null)} />}
      {open && <CycleSheet c={cycles.find((x) => x.id === open.id) ?? open} today={today} onClose={() => setOpen(null)} onEdit={() => { setEdit(open); setOpen(null); }} />}
    </div>
  );
}

function CycleEdit({ c, onClose }: { c: Partial<CareCycle>; onClose: () => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<CareCycle>>(c);
  return (
    <Sheet onClose={onClose} title={c.id ? 'Editar cuidado' : 'Novo cuidado periódico'}>
      <div className="stack">
        <input type="text" placeholder="Nome (ex.: Sobrancelha)" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <div className="grid2">
          <label className="field"><span>A cada quantos dias</span><input type="number" value={f.everyDays ?? ''} onChange={(e) => setF({ ...f, everyDays: Number(e.target.value) })} /></label>
          <label className="field"><span>Última vez (opcional)</span><input type="date" value={f.lastDone ?? ''} onChange={(e) => setF({ ...f, lastDone: e.target.value || undefined })} /></label>
          <label className="field"><span>Duração (min)</span><input type="number" value={f.durationMin ?? ''} onChange={(e) => setF({ ...f, durationMin: e.target.value ? Number(e.target.value) : undefined })} /></label>
          <label className="field"><span>Tempo para se arrumar e ir (min)</span><input type="number" value={f.prepMin ?? ''} onChange={(e) => setF({ ...f, prepMin: e.target.value ? Number(e.target.value) : undefined })} /></label>
        </div>
        <input type="text" placeholder="Contato (WhatsApp, telefone, Instagram)" value={f.contact ?? ''} onChange={(e) => setF({ ...f, contact: e.target.value })} />
        <textarea placeholder="Mensagem pronta para pedir horário" value={f.message ?? ''} onChange={(e) => setF({ ...f, message: e.target.value })} />
        <button className="btn primary" disabled={!f.name?.trim() || !f.everyDays} onClick={() => ui.run(async () => { const r = await M.put('cycles', { stage: 'ok', history: [], ...f, name: f.name!.trim() } as CareCycle); onClose(); return r.undo; }, 'Salvo')}>Salvar</button>
        {c.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const u = await M.remove('cycles', c.id!); onClose(); return u; }, 'Apagado')}>Apagar</button>}
      </div>
    </Sheet>
  );
}

function CycleSheet({ c, today, onClose, onEdit }: { c: CareCycle; today: string; onClose: () => void; onEdit: () => void }) {
  const ui = useUI();
  const [date, setDate] = useState(addDays(today, 3));
  const [time, setTime] = useState('10:00');
  const copy = async () => {
    if (!c.message) return;
    try {
      await navigator.clipboard.writeText(c.message);
      ui.toast('Mensagem copiada. Cole no app de mensagens.');
    } catch {
      ui.toast('Não consegui copiar. Selecione o texto abaixo.');
    }
  };
  const idx = STAGES.findIndex((s) => s.k === c.stage);
  return (
    <Sheet onClose={onClose} title={c.name}>
      <div className="stack">
        <div className="chips">
          {STAGES.map((s, i) => <span key={s.k} className={`badge${i <= idx ? '' : ' grey'}`}>{i + 1}. {s.label}</span>)}
        </div>
        {(c.contact || c.message) && (
          <div className="card">
            {c.contact && <div className="ttl">Contato: {c.contact}</div>}
            {c.message && <p className="meta" style={{ marginTop: 6, userSelect: 'text' }}>{c.message}</p>}
            {c.message && <button className="btn small" style={{ marginTop: 8 }} onClick={copy}>Copiar mensagem</button>}
            <p className="meta" style={{ marginTop: 6 }}>O app nunca envia mensagens nem marca nada sozinho.</p>
          </div>
        )}
        {c.stage === 'ok' && <button className="btn primary" onClick={() => ui.run(() => M.cycleStage(c.id, 'marcar'), 'Entrou nas pendências de marcar')}>Preciso marcar</button>}
        {(c.stage === 'ok' || c.stage === 'marcar') && <button className="btn" onClick={() => ui.run(() => M.cycleStage(c.id, 'pedido'), 'Aguardando resposta')}>Já pedi horário, estou aguardando</button>}
        {c.stage !== 'confirmado' && (
          <div className="card stack">
            <span className="label">Horário confirmado</span>
            <div className="grid2">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <button className="btn primary" onClick={() => ui.run(async () => { const u = await M.cycleStage(c.id, 'confirmado', { date, start: time }); onClose(); return u; }, 'Na agenda, com tempo para se arrumar')}>Colocar na agenda</button>
          </div>
        )}
        {c.stage === 'confirmado' && <button className="btn primary" onClick={() => ui.run(async () => { const u = await M.cycleDone(c.id, today); onClose(); return u; }, `Feito. Próxima em ${c.everyDays} dias`)}>Fiz hoje</button>}
        <button className="btn" onClick={() => ui.run(async () => { const u = await M.cycleDone(c.id, today); onClose(); return u; }, 'Registrado')}>Registrar que já fiz</button>
        {c.history.length > 0 && <p className="meta">Histórico: {c.history.slice(-5).map((d) => new Date(d + 'T12:00').toLocaleDateString('pt-BR')).join(', ')}</p>}
        <button className="btn ghost" onClick={onEdit}>Editar</button>
      </div>
    </Sheet>
  );
}

function PercebiCare({ settings }: { settings: Settings }) {
  const ui = useUI();
  const [alt, setAlt] = useState('');
  const [showLog, setShowLog] = useState(false);
  const events = useLiveQuery(() => db.events.where('type').equals('percebi').toArray(), [], []);
  const withContext = events.filter((e) => !e.undone && e.data?.context);
  const counts = withContext.reduce<Record<string, number>>((m, e) => ({ ...m, [String(e.data!.context)]: (m[String(e.data!.context)] ?? 0) + 1 }), {});
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return (
    <div className="stack">
      <div className="soft">O botão Percebi fica na tela Hoje. Ele interrompe o automático, oferece uma alternativa e devolve você à atividade. Sem contadores, sem fotos, sem metas.</div>
      <span className="label">Minhas respostas alternativas</span>
      <div className="list">
        {settings.percebiAlternatives.map((a) => (
          <div key={a} className="li"><div className="grow">{a}</div><button className="link" onClick={() => ui.run(() => A.saveSettings({ percebiAlternatives: settings.percebiAlternatives.filter((x) => x !== a) }), 'Removida')}>Tirar</button></div>
        ))}
      </div>
      <div className="row">
        <input type="text" placeholder="Nova alternativa (ex.: apertar a bolinha)" value={alt} onChange={(e) => setAlt(e.target.value)} />
        <button className="btn" disabled={!alt.trim()} onClick={() => ui.run(async () => { await A.saveSettings({ percebiAlternatives: [...settings.percebiAlternatives, alt.trim()] }); setAlt(''); }, 'Adicionada')}>+</button>
      </div>
      <span className="label" style={{ marginTop: 8 }}>Prevenção na rotina</span>
      <p className="meta">Ideias que você pode colocar nos modelos de dia: deixar um objeto para as mãos na mesa antes de estudar; rotina de espelho com tempo marcado e fim claro; luz mais suave no banheiro à noite.</p>
      <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setShowLog(!showLog)}>{showLog ? 'Esconder contextos' : 'Ver contextos que registrei (opcional)'}</button>
      {showLog && (
        <div className="card">
          {top ? <p>O contexto mais registrado até agora foi <b>{top[0].toLowerCase()}</b>. Isso pode ajudar a preparar uma alternativa para esse momento.</p> : <p className="meta">Nenhum contexto registrado. Registrar é sempre opcional.</p>}
        </div>
      )}
    </div>
  );
}

// ================= Medicações e estoque =================
export function MedsEstoquePage({ settings, today }: { settings: Settings; today: string }) {
  const [tab, setTab] = usePersistent<'meds' | 'estoque'>('medTab', 'meds');
  return (
    <div>
      <PageHead title="Medicações e estoque" sub="Tomei em um toque, reposição antes de acabar" />
      <div className="seg" style={{ marginBottom: 16 }}>
        <button className={tab === 'meds' ? 'on' : ''} onClick={() => setTab('meds')}>Medicações</button>
        <button className={tab === 'estoque' ? 'on' : ''} onClick={() => setTab('estoque')}>Produtos</button>
      </div>
      {tab === 'meds' ? <MedsList settings={settings} today={today} /> : <Stock />}
    </div>
  );
}

function MedsList({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const now = useNow(30000);
  const meds = useLiveQuery(() => db.meds.toArray(), [], []);
  const events = useLiveQuery(() => db.events.where('type').equals('med').toArray(), [], []);
  const [edit, setEdit] = useState<Partial<Medication> | null>(null);
  const slots = pendingDoseSlots(meds, events, today, now, settings.dayStartHour);
  const taken = events.filter((e) => e.date === today && !e.undone).sort((a, b) => a.ts - b.ts);
  return (
    <div className="cols">
      <div>
        {slots.map((s) => (
          <button key={s.time} className="card tap" style={{ marginBottom: 10 }} onClick={() => ui.run(() => A.logDose(s), `Registrado: ${s.meds.map((m) => m.name).join(', ')}`)}>
            <span className="label">Dose das {s.time}</span>
            <div className="row" style={{ marginTop: 4 }}><div className="grow ttl">{s.meds.map((m) => m.name).join(', ')}</div><span className="btn small primary">Tomei</span></div>
          </button>
        ))}
        {taken.length > 0 && (
          <>
            <div className="section"><span className="label">Registradas hoje</span></div>
            <div className="list">
              {taken.map((e) => (
                <div key={e.id} className="li">
                  <div className="grow"><div className="ttl">{String(e.data?.name)}</div><div className="meta">dose das {String(e.data?.time)} · registrada às {new Date(e.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div></div>
                  <button className="link" onClick={() => ui.run(() => A.undoEvent(e.id), 'Registro desfeito')}>Desfazer</button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <div>
        <div className="section" style={{ marginTop: 0 }}><span className="label">Minhas medicações</span><button className="link" onClick={() => setEdit({ name: '', times: [] })}>+ Medicação</button></div>
        <div className="list">
          {meds.map((m) => {
            const perDay = m.times.length * (m.perDose ?? 1);
            const days = typeof m.stock === 'number' && perDay ? Math.floor(m.stock / perDay) : undefined;
            const low = days !== undefined && days <= (m.leadDays ?? 7);
            const rxSoon = m.rxValidUntil && m.rxValidUntil <= addDays(today, 15);
            return (
              <button key={m.id} className="li" onClick={() => setEdit(m)}>
                <div className="grow">
                  <div className="ttl">{m.name}{m.presentation ? ` · ${m.presentation}` : ''}</div>
                  <div className="meta">{m.times.join(' · ')}{m.active ? '' : ' · pausada'}{days !== undefined ? ` · dura ~${days} dias` : ''}</div>
                </div>
                {low && <span className="badge warn">Repor</span>}
                {rxSoon && <span className="badge warn">Receita</span>}
              </button>
            );
          })}
          {!meds.length && <div className="empty">Nenhuma medicação cadastrada.</div>}
        </div>
        <p className="meta" style={{ marginTop: 10 }}>O app usa só os horários prescritos que você cadastrou. Ele não altera doses nem sugere compensar doses esquecidas.</p>
      </div>
      {edit && <MedSheet m={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function MedSheet({ m, onClose }: { m: Partial<Medication>; onClose: () => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<Medication>>(m);
  const [times, setTimes] = useState((m.times ?? []).join(', '));
  const num = (v: string) => (v === '' ? undefined : Number(v));
  return (
    <Sheet onClose={onClose} title={m.id ? m.name ?? 'Medicação' : 'Nova medicação'}>
      <div className="stack">
        <input type="text" placeholder="Nome" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input type="text" placeholder="Apresentação (ex.: 20 mg, comprimido)" value={f.presentation ?? ''} onChange={(e) => setF({ ...f, presentation: e.target.value })} />
        <label className="field"><span>Horários prescritos</span><input type="text" placeholder="08:00, 20:00" value={times} onChange={(e) => setTimes(e.target.value)} /></label>
        <div className="grid2">
          <label className="field"><span>Unidades em casa</span><input type="number" value={f.stock ?? ''} onChange={(e) => setF({ ...f, stock: num(e.target.value) })} /></label>
          <label className="field"><span>Unidades por tomada</span><input type="number" value={f.perDose ?? ''} placeholder="1" onChange={(e) => setF({ ...f, perDose: num(e.target.value) })} /></label>
          <label className="field"><span>Avisar com quantos dias</span><input type="number" value={f.leadDays ?? ''} placeholder="7" onChange={(e) => setF({ ...f, leadDays: num(e.target.value) })} /></label>
          <label className="field"><span>Receita válida até</span><input type="date" value={f.rxValidUntil ?? ''} onChange={(e) => setF({ ...f, rxValidUntil: e.target.value || undefined })} /></label>
        </div>
        <label className="row meta"><input type="checkbox" checked={!!f.rxRequired} onChange={(e) => setF({ ...f, rxRequired: e.target.checked })} /> Precisa de receita</label>
        <button className="btn primary" disabled={!f.name?.trim()} onClick={() => ui.run(async () => {
          const ts = times.split(/[,\s]+/).filter((t) => /^\d{1,2}:\d{2}$/.test(t)).map((t) => t.padStart(5, '0'));
          if (!ts.length) throw new Error('Informe ao menos um horário no formato 08:00.');
          await A.saveMed({ ...f, name: f.name!.trim(), times: ts });
          onClose();
        }, 'Medicação salva')}>Salvar</button>
        {m.id && (
          <div className="grid2">
            <button className="btn" onClick={() => ui.run(async () => { await A.saveMed({ ...(m as Medication), active: !m.active }); onClose(); }, m.active ? 'Pausada' : 'Reativada')}>{m.active ? 'Pausar' : 'Reativar'}</button>
            <button className="btn" onClick={() => ui.run(async () => { await A.capture(`Comprar ${m.name}`, 'compra', 'Reposição de medicação', 'open'); onClose(); }, 'Adicionado à lista de compras')}>Pôr na lista de compras</button>
            {m.rxRequired && <button className="btn" style={{ gridColumn: 'span 2' }} onClick={() => ui.run(async () => { await A.capture(`Renovar receita: ${m.name}`, 'pendencia', 'Receita', 'open'); onClose(); }, 'Pendência criada')}>Criar pendência: renovar receita</button>}
            <button className="btn ghost danger" style={{ gridColumn: 'span 2' }} onClick={() => ui.run(async () => { const u = await A.deleteMed(m.id!); onClose(); return u; }, 'Medicação apagada')}>Apagar</button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

const LEVELS: { k: StockLevel; label: string }[] = [
  { k: 'cheio', label: 'Cheio' }, { k: 'metade', label: 'Metade' }, { k: 'acabando', label: 'Acabando' }, { k: 'acabou', label: 'Acabou' },
];
const RESTOCK_LABEL: Record<Product['restock'], string> = { ok: '', precisa: 'Precisa comprar', comprado: 'Comprado', aguardando: 'Aguardando entrega' };

function Stock() {
  const ui = useUI();
  const products = useLiveQuery(() => db.products.toArray(), [], []);
  const [edit, setEdit] = useState<Partial<Product> | null>(null);
  const needs = products.filter((p) => p.restock !== 'ok');
  return (
    <div className="cols">
      <div>
        {needs.length > 0 && (
          <>
            <span className="label" style={{ marginBottom: 8 }}>Reposição</span>
            <div className="list" style={{ marginBottom: 16 }}>
              {needs.map((p) => (
                <div key={p.id} className="li">
                  <div className="grow"><div className="ttl">{p.name}</div><div className="meta">{RESTOCK_LABEL[p.restock]}</div></div>
                  {p.restock === 'precisa' && <button className="btn small" onClick={() => ui.run(() => M.advanceRestock(p.id, 'comprado'), 'Comprado')}>Comprei</button>}
                  {p.restock === 'comprado' && <button className="btn small" onClick={() => ui.run(() => M.advanceRestock(p.id, 'aguardando'), 'Aguardando entrega')}>Vai chegar</button>}
                  {(p.restock === 'comprado' || p.restock === 'aguardando') && <button className="btn small primary" onClick={() => ui.run(() => M.advanceRestock(p.id, 'ok', p.mode === 'count' ? 1 : undefined), 'Recebido, estoque atualizado')}>Recebi</button>}
                </div>
              ))}
            </div>
          </>
        )}
        <div className="section" style={{ marginTop: 0 }}><span className="label">Meus produtos</span><button className="link" onClick={() => setEdit({ mode: 'level', restock: 'ok', level: 'cheio' })}>+ Produto</button></div>
        <div className="stack">
          {products.map((p) => (
            <div key={p.id} className="card">
              <div className="row">
                <button className="grow" style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }} onClick={() => setEdit(p)}>
                  <div className="ttl">{p.name}</div>
                  <div className="meta">{p.mode === 'count' ? `${p.qty ?? 0} ${p.unit ?? 'un.'}${M.daysLeft(p) !== undefined ? ` · ~${M.daysLeft(p)} dias` : ''}` : LEVELS.find((l) => l.k === p.level)?.label}</div>
                </button>
                {p.mode === 'count' && (
                  <div className="stepper">
                    <button onClick={() => ui.run(() => M.setQty(p.id, Math.max(0, (p.qty ?? 0) - 1)))}>−</button>
                    <button onClick={() => ui.run(() => M.setQty(p.id, (p.qty ?? 0) + 1))}>+</button>
                  </div>
                )}
              </div>
              {p.mode === 'level' && (
                <div className="seg" style={{ marginTop: 10 }}>
                  {LEVELS.map((l) => <button key={l.k} className={p.level === l.k ? 'on' : ''} onClick={() => ui.run(() => M.setLevel(p.id, l.k), l.k === 'acabando' || l.k === 'acabou' ? 'Entrou na lista de compras' : 'Atualizado')}>{l.label}</button>)}
                </div>
              )}
            </div>
          ))}
          {!products.length && <div className="empty">Lentes, solução, cremes, protetor, curativos, shampoo… Cremes usam Cheio/Metade/Acabando, sem registrar cada uso.</div>}
        </div>
      </div>
      <div>
        <div className="soft" style={{ marginTop: 12 }}>Ao marcar “Acabando”, o app cria a compra uma única vez. Comprado não é estoque: só conta quando você toca em “Recebi”.</div>
      </div>
      {edit && <ProductSheet p={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ProductSheet({ p, onClose }: { p: Partial<Product>; onClose: () => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<Product>>(p);
  const num = (v: string) => (v === '' ? undefined : Number(v.replace(',', '.')));
  return (
    <Sheet onClose={onClose} title={p.id ? p.name ?? 'Produto' : 'Novo produto'}>
      <div className="stack">
        <input type="text" placeholder="Nome (ex.: Protetor solar)" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <div className="seg">
          <button className={f.mode === 'level' ? 'on' : ''} onClick={() => setF({ ...f, mode: 'level', level: f.level ?? 'cheio' })}>Cheio/Metade/Acabando</button>
          <button className={f.mode === 'count' ? 'on' : ''} onClick={() => setF({ ...f, mode: 'count' })}>Contar unidades</button>
        </div>
        {f.mode === 'count' && (
          <div className="grid2">
            <label className="field"><span>Quantidade</span><input type="number" value={f.qty ?? ''} onChange={(e) => setF({ ...f, qty: num(e.target.value) })} /></label>
            <label className="field"><span>Unidade</span><input type="text" placeholder="pares, caixas" value={f.unit ?? ''} onChange={(e) => setF({ ...f, unit: e.target.value })} /></label>
            <label className="field"><span>Uso por dia (opcional)</span><input type="text" inputMode="decimal" placeholder="ex.: 0,07 (1 a cada 15 dias)" value={f.perDay ?? ''} onChange={(e) => setF({ ...f, perDay: num(e.target.value) })} /></label>
            <label className="field"><span>Avisar com quantos dias</span><input type="number" value={f.leadDays ?? ''} placeholder="7" onChange={(e) => setF({ ...f, leadDays: num(e.target.value) })} /></label>
          </div>
        )}
        <label className="row meta"><input type="checkbox" checked={!!f.essential} onChange={(e) => setF({ ...f, essential: e.target.checked })} /> Reposição essencial</label>
        <button className="btn primary" disabled={!f.name?.trim()} onClick={() => ui.run(async () => { const r = await M.put('products', { restock: 'ok', ...f, name: f.name!.trim(), updatedAt: Date.now() } as Product); onClose(); return r.undo; }, 'Produto salvo')}>Salvar</button>
        {p.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const u = await M.remove('products', p.id!); onClose(); return u; }, 'Apagado')}>Apagar</button>}
      </div>
    </Sheet>
  );
}
