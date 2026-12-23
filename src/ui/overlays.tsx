import { Stairs } from './components/Book';
import { lowerFirst } from '../core/text';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { dayMin, formatMinutes, fromMin, nowDayMin, h12, t12 } from '../core/dates';
import { currentFocus, waterToday } from '../core/plan';
import { computeTimer } from '../core/timer';
import { ITEM_KIND_LABEL, type ItemKind, type PlanBlock, type Settings } from '../core/types';
import * as A from '../db/actions';
import { db } from '../db/db';
import { Sheet } from './components/Sheet';
import { usePersistent } from './hooks';
import { useUI } from './ui';
import { NumInput } from './components/NumInput';

export function CaptureSheet({ kind, context, dump }: { kind?: ItemKind; context?: string; dump?: boolean }) {
  const ui = useUI();
  const [text, setText] = usePersistent<string>('draft:capture', '');
  const title = kind === 'duvida' ? 'Guardar dúvida' : kind === 'impulso' ? 'Guardar impulso' : dump ? 'Esvaziar a cabeça' : 'Tirar da cabeça';
  const save = async () => {
    const lines = dump ? text.split('\n').map((l) => l.trim()).filter(Boolean) : [text.trim()].filter(Boolean);
    if (!lines.length) return ui.close();
    for (const l of lines) await A.capture(l, kind, context);
    setText('');
    ui.close();
    ui.toast(lines.length > 1 ? `${lines.length} itens guardados na caixa de entrada` : kind === 'impulso' ? 'Impulso guardado. De volta ao foco.' : 'Guardado na caixa de entrada');
  };
  return (
    <Sheet onClose={ui.close} title={title}>
      <textarea
        autoFocus
        value={text}
        placeholder={dump ? 'Uma coisa por linha. Sem organizar agora.' : kind === 'duvida' ? 'Qual é a dúvida?' : kind === 'impulso' ? 'O que deu vontade de fazer?' : 'Escreva ou toque no microfone do teclado para falar'}
        onChange={(e) => setText(e.target.value)}
      />
      <p className="sub" style={{ margin: '8px 0 12px' }}>
        {context ? `Fica ligado a: ${context}. ` : ''}Não precisa escolher categoria. Você organiza depois, se quiser.
      </p>
      <button className="btn primary big" onClick={save}>Guardar</button>
    </Sheet>
  );
}

export function WaterSheet({ settings }: { settings: Settings }) {
  const ui = useUI();
  const [name, setName] = useState('Minha garrafa');
  const [ml, setMl] = useState(500);
  const today = useLiveQuery(async () => { const d = await A.today(); return waterToday(await db.events.where('date').equals(d).toArray(), d); }, [], 0);
  const has = settings.waterContainers.length > 0;
  return (
    <Sheet onClose={ui.close} title="Água">
      {today > 0 && <p className="sub">{(today / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} L hoje.</p>}
      {has && (
        <div className="grid2" style={{ marginBottom: 16 }}>
          {settings.waterContainers.map((c) => (
            <button key={c.id} className="quick" onClick={() => { ui.close(); ui.run(() => A.logWater(c.ml, c.id), `+${c.ml} ml de água`); }}>
              <b>+{c.ml} ml</b>
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="label" style={{ marginBottom: 8 }}>{has ? 'Cadastrar outro recipiente' : 'Quanto cabe no copo ou garrafa que você usa?'}</div>
      <div className="chips" style={{ marginBottom: 10 }}>
        {[200, 250, 300, 500, 750, 1000].map((v) => (
          <button key={v} className={`chip${ml === v ? ' on' : ''}`} onClick={() => setMl(v)}>{v} ml</button>
        ))}
      </div>
      <div className="row">
        <input type="text" className="grow" value={name} onChange={(e) => setName(e.target.value)} />
        <button
          className="btn primary"
          onClick={async () => {
            const c = await A.addWaterContainer(name.trim() || 'Recipiente', ml, !has);
            ui.close();
            ui.run(() => A.logWater(c.ml, c.id), `Cadastrado e registrado: +${c.ml} ml`);
          }}
        >
          Salvar e registrar
        </button>
      </div>
      <p className="sub" style={{ marginTop: 10 }}>Depois, um toque no botão de água registra este volume.</p>
    </Sheet>
  );
}

export function PrioritySheet({ date }: { date: string }) {
  const ui = useUI();
  const [text, setText] = useState('');
  const objectives = useLiveQuery(() => db.objectives.where('state').equals('active').toArray(), [], []);
  const [sugg, setSugg] = useState<{ id: string; title: string }>();
  useEffect(() => {
    A.suggestPendencia().then((i) => i && setSugg({ id: i.id, title: i.title }));
  }, []);
  const pick = (p: Parameters<typeof A.setPriority>[1]) => {
    ui.close();
    ui.run(() => A.setPriority(date, p), p ? `Prioridade: ${p.text}` : 'Prioridade removida');
  };
  return (
    <Sheet onClose={ui.close} title="Prioridade do dia">
      <p className="sub">Uma ação concreta e alcançável. Ela não substitui suas âncoras nem os cuidados básicos.</p>
      <div className="stack" style={{ margin: '12px 0' }}>
        {objectives.filter((o) => o.nextAction).map((o) => (
          <button key={o.id} className="card" style={{ textAlign: 'left' }} onClick={() => pick({ text: o.nextAction!, objectiveId: o.id })}>
            <b>{o.nextAction}</b>
            <div className="sub">Próxima ação de: {o.title}</div>
          </button>
        ))}
        {sugg && (
          <button className="card" style={{ textAlign: 'left' }} onClick={() => pick({ text: sugg.title, itemId: sugg.id })}>
            <b>{sugg.title}</b>
            <div className="sub">Pendência mais antiga em aberto</div>
          </button>
        )}
      </div>
      <div className="row">
        <input type="text" className="grow" placeholder="Ou escreva a sua" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn primary" disabled={!text.trim()} onClick={() => pick({ text: text.trim() })}>Definir</button>
      </div>
      <button className="btn ghost" style={{ marginTop: 10 }} onClick={() => pick(undefined)}>Sem prioridade hoje</button>
    </Sheet>
  );
}

export function BlockSheet({ date, blockId, settings }: { date: string; blockId: string; settings: Settings }) {
  const ui = useUI();
  const plan = useLiveQuery(() => db.plans.get(date), [date]);
  const events = useLiveQuery(() => db.events.where('blockId').equals(blockId).toArray(), [blockId], []);
  const b = plan?.blocks.find((x) => x.id === blockId);
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    if (b) {
      setTitle(b.title);
      setStart(b.start);
      setDuration(b.duration);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b?.id]);
  if (!b) return null;
  const t = computeTimer(events, b.id, Date.now());
  const changed = title !== b.title || start !== b.start || duration !== b.duration;
  const save = () => ui.run(async () => { const u = await A.updateBlock(date, b.id, { title, start, duration }); ui.close(); return u; }, 'Alterado só neste dia');
  return (
    <Sheet onClose={ui.close} title="Atividade">
      <div className="stack">
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="grid2">
          <label className="field"><span>Início</span><input type="time" value={start} disabled={b.kind === 'fixed' && b.status !== 'planned'} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field"><span>Duração (min)</span><NumInput min={0} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></label>
        </div>
        <div className="chips">
          {[-15, 15, 30, 60].map((d) => (
            <button key={d} className="btn small" onClick={() => setStart(fromMin(dayMin(start, settings.dayStartHour) + d))}>{d > 0 ? `+${d}` : d} min</button>
          ))}
        </div>
        {t.startedAt && (
          <div className="soft">Tempo efetivo registrado: {formatMinutes(t.activeMs / 60000)}{t.pauseMs ? ` · pausas: ${formatMinutes(t.pauseMs / 60000)}` : ''}</div>
        )}
        {b.firstStep && <div className="sub">Primeiro passo: {lowerFirst(b.firstStep)}</div>}
        {changed && <button className="btn primary" onClick={save}>Salvar só neste dia</button>}
        {b.status === 'planned' && (
          <div className="grid2">
            <button className="btn primary" onClick={() => ui.run(async () => { const u = await A.startBlock(date, b.id); ui.close(); ui.setTab('hoje'); return u; }, `Começou: ${b.title}`)}>Comecei</button>
            <button className="btn" onClick={() => ui.run(async () => { const u = await A.finishBlock(date, b.id); ui.close(); return u; }, 'Marcado como feito (sem medir tempo)')}>Já fiz</button>
            <button className="btn" style={{ gridColumn: 'span 2' }} onClick={() => ui.run(async () => { const u = await A.skipBlock(date, b.id); ui.close(); return u; }, 'Fica para outro dia')}>Deixar para outro dia</button>
          </div>
        )}
        {(b.status === 'active' || b.status === 'paused') && (
          <button className="btn" onClick={() => ui.run(async () => { const u = await A.cancelStart(date, b.id); ui.close(); return u; }, 'Início apagado. Nada foi contado.')}>Apertei Comecei sem querer</button>
        )}
        {(b.status === 'done' || b.status === 'partial' || b.status === 'skipped') && (
          <button className="btn" onClick={() => ui.run(async () => { const u = await A.reopenBlock(date, b.id); ui.close(); return u; }, 'Desmarcado')}>Desmarcar (foi engano)</button>
        )}
        <CorrectTimes date={date} blockId={b.id} startedAt={t.startedAt} endedAt={t.endedAt} />
        <button className="btn ghost danger" onClick={() => ui.run(async () => { const u = await A.removeBlock(date, b.id); ui.close(); return u; }, 'Tirado só deste dia')}>Tirar só deste dia</button>
      </div>
    </Sheet>
  );
}

const hhmm = (ts?: number) => (ts ? new Date(ts).toTimeString().slice(0, 5) : '');

/** Corrigir o horário real: para quando esqueci de apertar, ou apertei na hora errada. */
function CorrectTimes({ date, blockId, startedAt, endedAt }: { date: string; blockId: string; startedAt?: number; endedAt?: number }) {
  const ui = useUI();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(hhmm(startedAt));
  const [end, setEnd] = useState(hhmm(endedAt));
  if (!open) return <button className="btn" onClick={() => setOpen(true)}>Corrigir horário real</button>;
  return (
    <div className="card stack">
      <span className="label">Horário real</span>
      <div className="grid2">
        <label className="field"><span>Comecei às</span><input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="field"><span>Terminei às</span><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      </div>
      <p className="meta">Deixe “Terminei” vazio se ainda está fazendo.</p>
      <button className="btn primary" disabled={!start} onClick={() => ui.run(async () => { const u = await A.correctTimes(date, blockId, start, end || undefined); setOpen(false); ui.close(); return u; }, 'Horário corrigido')}>Salvar correção</button>
    </div>
  );
}

// ---------- Preciso de ajuda: os sete modos ----------

type Mode = null | 'travada' | 'entediada' | 'retomar' | 'arrumar' | 'recomecar';

export function AjudaSheet({ settings, date, initial }: { settings: Settings; date: string; initial?: Mode }) {
  const ui = useUI();
  const [mode, setMode] = useState<Mode>(initial ?? null);
  const plan = useLiveQuery(() => db.plans.get(date), [date]);
  const events = useLiveQuery(() => db.events.where('date').equals(date).toArray(), [date], []);
  const now = Date.now();
  const f = plan ? currentFocus(plan, now, settings.dayStartHour) : undefined;
  const target = f?.block;

  if (!plan) return null;

  if (mode === 'travada') {
    return (
      <Sheet onClose={ui.close} title="Estou travada">
        <p className="sub" style={{ fontSize: 17.5, color: 'var(--ink-2)' }}>Não precisa fazer tudo.<br />Só este degrau baixinho:</p>
        <Stairs next="2 minutos" />
        <div className="nowcard" style={{ marginTop: -40 }}>
          <div className="nowin">
            {target ? (
              <>
                <h2>{target.firstStep ?? target.title}</h2>
                <div className="nowsub"><span>Só começar. Depois de 2 minutos, você decide se continua.</span></div>
                <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => ui.run(async () => { const u = await A.startBlock(date, target.id); ui.close(); ui.setTab('hoje'); return u; }, 'Só 2 minutos. Depois você decide.')}>Começar só 2 minutos</button>
              </>
            ) : (
              <>
                <h2>Escolha uma coisa pequena</h2>
                <div className="nowsub"><span>Não há nada planejado agora. Uma pendência curta já conta.</span></div>
                <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => setMode('entediada')}>Ver uma pendência curta</button>
              </>
            )}
          </div>
        </div>
        <div className="label" style={{ margin: '20px 0 10px' }}>Ou é outra coisa?</div>
        <div className="chips">
          <button className="chip" onClick={() => ui.open({ type: 'capture', dump: true })}>Cabeça cheia</button>
          <button className="chip" onClick={() => ui.open({ type: 'late', date })}>Estou atrasada</button>
          <button className="chip" onClick={() => setMode('entediada')}>Estou entediada</button>
          <button className="chip" onClick={() => setMode('recomecar')}>Recomeçar o dia</button>
        </div>
      </Sheet>
    );
  }

  if (mode === 'entediada') {
    return (
      <Sheet onClose={ui.close} title="Estou entediada">
        <div className="stack">
          {target && (target.status === 'active') && (
            <button className="btn" onClick={() => ui.run(async () => { const u = await A.pauseBlock(date, target.id, { reason: 'Tédio', estMin: 10 }); ui.close(); return u; }, 'Pausa de 10 min. O ponto ficou guardado.')}>Fazer uma pausa curta de 10 min</button>
          )}
          <button className="btn" onClick={async () => {
            const it = await A.suggestPendencia();
            ui.close();
            if (!it) return ui.toast('Nenhuma pendência em aberto no banco.');
            await A.addBlock(date, { title: it.title, start: fromMin(Math.ceil(nowDayMin(Date.now(), date, settings.dayStartHour) / 5) * 5), duration: it.durationMin ?? 15, category: 'pendencia', kind: 'flexible', timed: true, itemId: it.id, firstStep: it.nextStep });
            ui.toast(`Adicionado agora: ${it.title}`);
          }}>Trocar por uma pendência curta</button>
          <button className="btn" onClick={() => ui.open({ type: 'capture', kind: 'impulso' })}>Guardar o impulso e continuar</button>
        </div>
      </Sheet>
    );
  }

  if (mode === 'retomar') {
    const paused = plan.blocks.filter((b) => b.status === 'paused');
    const partial = plan.blocks.filter((b) => b.status === 'partial');
    return (
      <Sheet onClose={ui.close} title="Quero retomar">
        <div className="stack">
          {[...paused, ...partial].map((b) => (
            <RetomarCard key={b.id} b={b} date={date} events={events} />
          ))}
          {!paused.length && !partial.length && target && (
            <div className="card">
              <b>{target.title}</b>
              <div className="sub">{target.firstStep}</div>
              <button className="btn primary" style={{ marginTop: 10 }} onClick={() => ui.run(async () => { const u = await A.startBlock(date, target.id); ui.close(); ui.setTab('hoje'); return u; }, 'Retomando')}>Comecei</button>
            </div>
          )}
          {!paused.length && !partial.length && !target && <p className="sub">Nada pausado. Você está em dia com o que estava fazendo.</p>}
        </div>
      </Sheet>
    );
  }

  if (mode === 'arrumar') return <ArrumarSheet settings={settings} date={date} />;
  if (mode === 'recomecar') return <RecomecarSheet date={date} />;

  const essential = plan.essentialMode;
  return (
    <Sheet onClose={ui.close} title="Preciso de ajuda">
      <div className="stack">
        <button className="btn" onClick={() => setMode('travada')}>Estou travada</button>
        <button className="btn" onClick={() => setMode('entediada')}>Estou entediada</button>
        <button className="btn" onClick={() => ui.open({ type: 'capture', dump: true })}>Minha cabeça está cheia</button>
        <button className="btn" onClick={() => setMode('retomar')}>Quero retomar</button>
        <button className="btn" onClick={() => setMode('arrumar')}>Preciso me arrumar</button>
        <button className="btn" onClick={() => { ui.close(); ui.run(() => A.setEssentialMode(date, !essential), essential ? 'Dia completo de volta' : 'Modo essencial: só cuidados e compromissos'); }}>
          {essential ? 'Sair do modo essencial' : 'Modo essencial'}
        </button>
        <button className="btn" onClick={() => setMode('recomecar')}>Recomeçar meu dia</button>
      </div>
    </Sheet>
  );
}

function RetomarCard({ b, date, events }: { b: PlanBlock; date: string; events: Parameters<typeof computeTimer>[0] }) {
  const ui = useUI();
  const lastPause = events.filter((e) => e.blockId === b.id && e.type === 'pause' && !e.undone).sort((x, y) => y.ts - x.ts)[0];
  const where = lastPause?.data?.where as string | undefined;
  return (
    <div className="card">
      <b>{b.title}</b>
      <div className="sub">{b.status === 'partial' ? 'Ficou uma parte por fazer.' : `Tempo já feito: ${formatMinutes(computeTimer(events, b.id, Date.now()).activeMs / 60000)}`}</div>
      {where && <div style={{ marginTop: 6 }}>Onde parou: <b>{where}</b></div>}
      {b.status === 'paused' && <button className="btn primary" style={{ marginTop: 10 }} onClick={() => ui.run(async () => { const u = await A.resumeBlock(date, b.id); ui.close(); ui.setTab('hoje'); return u; }, 'Voltou')}>Voltei</button>}
    </div>
  );
}

function ArrumarSheet({ settings, date }: { settings: Settings; date: string }) {
  const ui = useUI();
  const plan = useLiveQuery(() => db.plans.get(date), [date]);
  const events = useLiveQuery(() => db.events.where('type').equals('finish').toArray(), [], []);
  const nm = nowDayMin(Date.now(), date, settings.dayStartHour);
  const nextFixed = plan?.blocks.find((b) => b.kind === 'fixed' && b.status === 'planned' && dayMin(b.start, settings.dayStartHour) > nm);
  // estimativa aprendida: média do tempo real dos blocos "Me arrumar" já concluídos
  const [learned, setLearned] = useState<number>();
  useEffect(() => {
    (async () => {
      const plans = await db.plans.toArray();
      const ids = plans.flatMap((p) => p.blocks.filter((b) => /arrumar/i.test(b.title) && b.status === 'done').map((b) => b.id));
      if (ids.length < 2) return;
      const evs = await db.events.where('blockId').anyOf(ids).toArray();
      const mins = ids.map((id) => computeTimer(evs, id, Date.now()).activeMs / 60000).filter((m) => m > 0);
      if (mins.length >= 2) setLearned(Math.round(mins.reduce((s, m) => s + m, 0) / mins.length));
    })();
  }, [events.length]);
  const prep = learned ?? 30;
  return (
    <Sheet onClose={ui.close} title="Preciso me arrumar">
      {nextFixed ? (
        <p>Próximo compromisso: <b>{nextFixed.title}</b> às {h12(nextFixed.start)}. Para chegar com calma, comece a se arrumar até {t12(dayMin(nextFixed.start, settings.dayStartHour) - prep - 15)}.</p>
      ) : (
        <p className="sub">Nenhum compromisso fixo hoje. Mesmo assim, você pode cronometrar o tempo de se arrumar.</p>
      )}
      <p className="sub">{learned ? `Pelos seus registros, você leva cerca de ${learned} min para se arrumar.` : 'Depois de algumas vezes, o app aprende quanto tempo você realmente leva.'}</p>
      <button className="btn primary big" onClick={() => ui.run(async () => {
        await A.addBlock(date, { title: 'Me arrumar', start: fromMin(Math.ceil(nm / 5) * 5), duration: prep, category: 'autocuidado', kind: 'flexible', timed: true, firstStep: 'Escolher a roupa.' });
        const p = await db.plans.get(date);
        const b = p!.blocks.filter((x) => x.title === 'Me arrumar' && x.status === 'planned').pop()!;
        const u = await A.startBlock(date, b.id);
        ui.close();
        ui.setTab('hoje');
        return u;
      }, 'Cronometrando: Me arrumar')}>Começar a me arrumar agora</button>
    </Sheet>
  );
}

function RecomecarSheet({ date }: { date: string }) {
  const ui = useUI();
  const [proposal, setProposal] = useState<Awaited<ReturnType<typeof A.getRestartProposal>>>();
  useEffect(() => {
    A.getRestartProposal(date).then(setProposal);
  }, [date]);
  const planned = useMemo(() => proposal?.blocks.filter((b) => b.status === 'planned') ?? [], [proposal]);
  return (
    <Sheet onClose={ui.close} title="Recomeçar meu dia">
      <p>O dia não está perdido. Esta é uma versão a partir de agora, mantendo compromissos fixos, cuidados e o horário de dormir:</p>
      {proposal && (
        <>
          <div className="list" style={{ margin: '12px 0' }}>
            {planned.map((b) => (
              <div key={b.id} className="li">
                <span className="time">{h12(b.start)}</span>
                <div className="grow">{b.title}</div>
              </div>
            ))}
          </div>
          {proposal.removed.length > 0 && (
            <p className="sub">Ficam para outro dia, sem problema: {proposal.removed.map((b) => b.title).join(', ')}.</p>
          )}
          <button className="btn primary big" onClick={() => ui.run(async () => { const u = await A.applyRestart(date, proposal); ui.close(); ui.setTab('hoje'); return u; }, 'Dia reorganizado')}>Usar esta versão</button>
        </>
      )}
    </Sheet>
  );
}

export const KIND_OPTIONS: ItemKind[] = ['pendencia', 'tarefa', 'compra', 'ideia', 'nota', 'duvida'];
export { ITEM_KIND_LABEL };

/** Estou atrasada: empurra o resto do dia de uma vez, sem mexer em compromissos. */
export function LateSheet({ date }: { date: string }) {
  const ui = useUI();
  const go = (min: number) =>
    ui.run(async () => {
      const r = await A.runLate(date, min);
      ui.close();
      ui.toast(r.dropped ? `Dia empurrado ${min} min. ${r.dropped} ${r.dropped === 1 ? 'atividade ficou' : 'atividades ficaram'} para outro dia.` : `Dia empurrado ${min} min.`, r.undo);
    });
  return (
    <Sheet onClose={ui.close} title="Estou atrasada">
      <p className="sub" style={{ marginBottom: 12 }}>Quanto? O resto do dia anda junto. Compromissos com cadeado e o sono ficam onde estão.</p>
      <div className="grid2">
        {[15, 30, 60, 120].map((m) => (
          <button key={m} className="btn" onClick={() => go(m)}>{m < 60 ? `${m} min` : `${m / 60} h`}</button>
        ))}
      </div>
      <button className="btn ghost" style={{ width: '100%', marginTop: 12 }} onClick={() => ui.open({ type: 'ajuda', mode: 'recomecar' })}>Prefiro recomeçar o dia do zero</button>
    </Sheet>
  );
}

/** Mudar horário de UMA atividade: atalhos de um toque, com prévia do que ela vai encontrar no novo horário. */
export function MoveSheet({ date, blockId, settings }: { date: string; blockId: string; settings: Settings }) {
  const ui = useUI();
  const plan = useLiveQuery(() => db.plans.get(date), [date]);
  const [custom, setCustom] = useState('');
  const [pick, setPick] = useState<number>();
  const b = plan?.blocks.find((x) => x.id === blockId);
  if (!plan || !b) return null;
  const nm = nowDayMin(Date.now(), date, settings.dayStartHour);
  const round5 = (m: number) => Math.ceil(m / 5) * 5;
  const options: [string, number][] = [
    ['Agora', round5(nm)],
    ['+15 min', round5(nm + 15)],
    ['+30 min', round5(nm + 30)],
    ['+1 h', round5(nm + 60)],
  ];
  const target = pick ?? (custom ? dayMin(custom, settings.dayStartHour) : undefined);
  const hits = target === undefined ? [] : plan.blocks.filter((x) => x.id !== b.id && x.status === 'planned' && x.category !== 'sono' && dayMin(x.start, settings.dayStartHour) < target + b.duration && dayMin(x.start, settings.dayStartHour) + x.duration > target);
  const sleep = plan.blocks.find((x) => x.category === 'sono');
  const pastSleep = target !== undefined && sleep && target + b.duration > dayMin(sleep.start, settings.dayStartHour);
  const apply = () => target !== undefined && ui.run(async () => { const u = await A.moveBlockTo(date, b.id, fromMin(target)); ui.close(); return u; }, `${b.title}: ${t12(target)}`);
  return (
    <Sheet onClose={ui.close} title="Quando você quer fazer isso?">
      <p className="sub" style={{ marginBottom: 12 }}>{b.title} · {b.duration} min · estava às {h12(b.start)}</p>
      <div className="grid2">
        {options.map(([l, m]) => (
          <button key={l} className={`btn${pick === m && !custom ? ' on' : ''}`} onClick={() => { setCustom(''); setPick(m); }}>{l}<span className="meta" style={{ marginLeft: 6 }}>{t12(m)}</span></button>
        ))}
      </div>
      <label className="field" style={{ marginTop: 12 }}>Escolher horário
        <input type="time" value={custom} onChange={(e) => { setPick(undefined); setCustom(e.target.value); }} />
      </label>
      {target !== undefined && (
        <div className="soft" style={{ marginTop: 12 }}>
          {hits.length ? <>Vai coincidir com: <b>{hits.map((h) => `${h.title} (${h12(h.start)})`).join(', ')}</b>. Se quiser, use “Reorganizar o restante”.</> : <>Às {t12(target)} o horário está livre.</>}
          {pastSleep && <> Passa do horário de dormir ({sleep!.start}).</>}
        </div>
      )}
      <button className="btn primary big" style={{ marginTop: 14 }} disabled={target === undefined} onClick={apply}>Mudar para {target !== undefined ? t12(target) : '…'}</button>
      <div className="linkrow" style={{ marginTop: 6 }}>
        <button className="link" onClick={() => ui.open({ type: 'late', date })}>Reorganizar o restante</button>
        <button className="link" onClick={() => ui.run(async () => { const u = await A.skipBlock(date, b.id); ui.close(); return u; }, 'Fica para outro dia')}>Tirar de hoje</button>
      </div>
    </Sheet>
  );
}
