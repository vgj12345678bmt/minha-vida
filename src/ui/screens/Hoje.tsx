import { lowerFirst } from '../../core/text';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, formatDuration, longDate, nowDayMin } from '../../core/dates';
import { currentFocus, dueDose, visibleBlocks, waterToday } from '../../core/plan';
import { computeTimer } from '../../core/timer';
import type { PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { db } from '../../db/db';
import { IconCheck, IconMic } from '../icons';
import { useDayEvents, useNow } from '../hooks';
import { useUI } from '../ui';

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

export function Hoje({ settings, date }: { settings: Settings; date: string }) {
  const ui = useUI();
  const now = useNow(1000);
  const [plan, setPlan] = useState<Awaited<ReturnType<typeof A.ensurePlan>>>();
  const live = useLiveQuery(() => db.plans.get(date), [date]);
  useEffect(() => {
    if (live) setPlan(live);
    else A.ensurePlan(date).then(setPlan);
  }, [live, date]);
  const events = useDayEvents(date);
  const meds = useLiveQuery(() => db.meds.toArray(), [], []);
  const tomorrow = addDays(date, 1);
  const tomorrowPlan = useLiveQuery(() => db.plans.get(tomorrow), [tomorrow]);
  const [showEssential, setShowEssential] = useState(false);

  if (!plan) return <div className="empty">Carregando…</div>;

  const f = currentFocus(plan, now, settings.dayStartHour);
  const dose = dueDose(meds, events, date, now, settings.dayStartHour);
  const water = waterToday(events, date);
  const defaultWater = settings.waterContainers.find((c) => c.id === settings.defaultWaterId) ?? settings.waterContainers[0];
  const nm = nowDayMin(now, date, settings.dayStartHour);
  const reviewDue = nm >= dayMin(settings.reviewTime, settings.dayStartHour) && !tomorrowPlan?.reviewed;
  const essentials = visibleBlocks(plan).filter((b) => b.essential && b.category !== 'sono' && b.status === 'planned' && b.id !== f.block?.id);

  const start = (b: PlanBlock) =>
    ui.run(async () => {
      if (b.kind === 'anchor' && b.category === 'autocuidado') await A.logWake();
      const u = await A.startBlock(date, b.id);
      ui.setTab('piloto');
      return u;
    }, `Começou: ${b.title}`);

  return (
    <div>
      <div className="top">
        <div className="sub">{longDate(date)}</div>
        <button className="iconbtn" aria-label="Capturar por voz ou texto" onClick={() => ui.open({ type: 'capture' })}>
          <IconMic />
        </button>
      </div>

      {!isStandalone() && (
        <div className="note" style={{ marginBottom: 12 }}>
          Para usar como app no iPhone: toque em Compartilhar e depois em “Adicionar à Tela de Início”.
        </div>
      )}

      <button className="li" style={{ padding: '4px 0', border: 0 }} onClick={() => ui.open({ type: 'priority', date })}>
        <div className="grow">
          <div className="label">Prioridade do dia</div>
          <div style={{ fontWeight: 700, fontSize: 16, marginTop: 2 }}>{plan.priority?.text ?? <span className="sub">Escolher uma prioridade</span>}</div>
        </div>
      </button>

      <FocusCard date={date} settings={settings} focus={f} now={now} events={events} onStart={start} />

      {f.next && f.kind !== 'upcoming' && (
        <div style={{ margin: '4px 2px 16px' }}>
          <div className="label">A seguir · {f.next.start}</div>
          <div style={{ fontWeight: 600, marginTop: 2 }}>{f.next.title}</div>
        </div>
      )}

      {reviewDue && (
        <button className="card" style={{ width: '100%', textAlign: 'left', marginBottom: 14 }} onClick={() => ui.open({ type: 'revisao', date: tomorrow })}>
          <b>Seu amanhã está pronto para revisar</b>
          <div className="sub">Leva poucos minutos. Se não revisar, ele segue o modelo padrão.</div>
        </button>
      )}

      <div className="grid3">
        <button
          className="quick"
          onClick={() => (defaultWater ? ui.run(() => A.logWater(defaultWater.ml, defaultWater.id), `+${defaultWater.ml} ml de água`) : ui.open({ type: 'water' }))}
          onContextMenu={(e) => {
            e.preventDefault();
            ui.open({ type: 'water' });
          }}
        >
          <b>{defaultWater ? `+${defaultWater.ml} ml` : 'Água'}</b>
          <span>{water ? `${(water / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} L hoje` : 'Água'}</span>
        </button>
        {dose ? (
          <button className="quick" onClick={() => ui.run(() => A.logDose(dose), `Registrado: ${dose.meds.map((m) => m.name).join(', ')} (${dose.time})`)}>
            <b>Tomei</b>
            <span>Dose das {dose.time.replace(':00', 'h')}</span>
          </button>
        ) : (
          <button className="quick" onClick={() => ui.open({ type: 'water' })}>
            <b>Outra</b>
            <span>quantidade</span>
          </button>
        )}
        <button className="quick" onClick={() => ui.open({ type: 'percebi' })}>
          <b>Percebi</b>
        </button>
      </div>

      <div className="list" style={{ marginTop: 16 }}>
        <button className="li" onClick={() => setShowEssential(!showEssential)}>
          <div className="grow">Essencial de hoje ({essentials.length})</div>
          <span className="meta">{showEssential ? 'Fechar' : 'Ver ›'}</span>
        </button>
        {showEssential &&
          essentials.map((b) => (
            <div className="li" key={b.id}>
              <span className="time">{b.start}</span>
              <div className="grow">{b.title}</div>
              {b.timed ? (
                <button className="btn small" onClick={() => start(b)}>Começar</button>
              ) : (
                <button className="check" aria-label={`Concluir ${b.title}`} onClick={() => ui.run(() => A.finishBlock(date, b.id), `Feito: ${b.title}`)} />
              )}
            </div>
          ))}
        {showEssential && !essentials.length && <div className="empty">Nada essencial pendente.</div>}
      </div>

      <button className="btn" style={{ width: '100%', marginTop: 14 }} onClick={() => ui.open({ type: 'ajuda' })}>
        Preciso de ajuda
      </button>
    </div>
  );
}

function FocusCard({ date, settings, focus: f, now, events, onStart }: { date: string; settings: Settings; focus: ReturnType<typeof currentFocus>; now: number; events: Parameters<typeof computeTimer>[0]; onStart: (b: PlanBlock) => void }) {
  const ui = useUI();
  const [replan, setReplan] = useState(false);
  const b = f.block;

  if (f.kind === 'ended' || !b) {
    return (
      <div className="focus">
        <div className="label">Agora</div>
        <h2>Seu dia planejado terminou.</h2>
        <div className="sub">Dormir às {settings.sleepTime}. Se quiser, escolha algo leve ou descanse.</div>
      </div>
    );
  }

  if (f.kind === 'active' || f.kind === 'paused') {
    const t = computeTimer(events, b.id, now);
    return (
      <div className="focus">
        <div className="label">{f.kind === 'active' ? 'Em andamento' : 'Pausado'}</div>
        <h2>{b.title}</h2>
        <div className="sub">{formatDuration(t.activeMs)} de {b.duration} min</div>
        <div className="row" style={{ marginTop: 14 }}>
          {f.kind === 'paused' ? (
            <button className="btn primary big" onClick={() => ui.run(() => A.resumeBlock(date, b.id), 'Voltou')}>Voltei</button>
          ) : (
            <button className="btn primary big" onClick={() => ui.setTab('piloto')}>Abrir o Piloto</button>
          )}
        </div>
      </div>
    );
  }

  const late = f.kind === 'late';
  return (
    <div className="focus">
      <div className="label">{f.kind === 'upcoming' ? `A seguir · ${b.start}` : late ? 'Ainda dá tempo?' : `Agora · ${b.start}`}</div>
      <h2>{b.title}</h2>
      {b.firstStep && <div>Primeiro passo: {lowerFirst(b.firstStep)}</div>}
      {f.kind === 'upcoming' && f.minutesUntil !== undefined && <div className="sub" style={{ marginTop: 4 }}>Em {f.minutesUntil} min. Pode começar antes, se quiser.</div>}
      <div className="stack" style={{ marginTop: 14 }}>
        {b.timed || late ? (
          <button className="btn primary big" onClick={() => (late && b.duration >= 10 ? ui.run(async () => { const u = await A.startShort(date, b.id); ui.setTab('piloto'); return u; }, 'Versão curta: metade do tempo') : onStart(b))}>
            {late && b.duration >= 10 ? 'Começar agora, versão curta' : 'Comecei'}
          </button>
        ) : (
          <button className="btn primary big" onClick={() => ui.run(() => A.finishBlock(date, b.id), `Feito: ${b.title}`)}>
            <span className="row" style={{ justifyContent: 'center' }}><IconCheck /> Feito</span>
          </button>
        )}
        {late && b.duration >= 10 && <button className="btn" onClick={() => onStart(b)}>Comecei (tempo completo)</button>}
        {!replan ? (
          <button className="btn ghost" onClick={() => setReplan(true)}>Replanejar</button>
        ) : (
          <div className="grid2">
            <button
              className="btn"
              onClick={() =>
                ui.run(async () => {
                  const r = await A.moveLater(date, b.id);
                  setReplan(false);
                  if (!r.newStart) throw new Error('Não há vaga hoje antes de dormir. Que tal deixar para outro dia?');
                  ui.toast(`Encaixado às ${r.newStart}`, r.undo);
                })
              }
            >
              Mais tarde
            </button>
            <button className="btn" onClick={() => { setReplan(false); ui.run(() => A.skipBlock(date, b.id), 'Fica para outro dia'); }}>
              Outro dia
            </button>
            <button className="btn" style={{ gridColumn: 'span 2' }} onClick={() => { setReplan(false); ui.open({ type: 'ajuda' }); }}>
              Recomeçar meu dia ou outras opções
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
