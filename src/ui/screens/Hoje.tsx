import { lowerFirst } from '../../core/text';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, dayMin, formatDuration, longDate, nowDayMin } from '../../core/dates';
import { currentFocus, dueDose, visibleBlocks, waterToday } from '../../core/plan';
import { computeTimer } from '../../core/timer';
import type { PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import * as M from '../../db/modules';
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

  if (!plan) return <div className="empty">Carregando…</div>;

  const f = currentFocus(plan, now, settings.dayStartHour);
  const dose = dueDose(meds, events, date, now, settings.dayStartHour);
  const water = waterToday(events, date);
  const defaultWater = settings.waterContainers.find((c) => c.id === settings.defaultWaterId) ?? settings.waterContainers[0];
  const nm = nowDayMin(now, date, settings.dayStartHour);
  const reviewDue = nm >= dayMin(settings.reviewTime, settings.dayStartHour) && !tomorrowPlan?.reviewed;

  const start = (b: PlanBlock) =>
    ui.run(async () => {
      if (b.kind === 'anchor' && b.category === 'autocuidado') await A.logWake();
      const u = await A.startBlock(date, b.id);
      ui.setTab('piloto');
      return u;
    }, `Começou: ${b.title}`);

  const hour = new Date(now).getHours();
  const greet = hour < 12 && hour >= 4 ? 'Bom dia' : hour < 18 && hour >= 12 ? 'Boa tarde' : 'Boa noite';
  const allBlocks = visibleBlocks(plan);
  const essentialAll = allBlocks.filter((b) => b.essential && b.category !== 'sono' && b.status !== 'skipped');

  const main = (
    <>
      <button className={`priority${plan.priority ? '' : ' empty-p'}`} onClick={() => ui.open({ type: 'priority', date })}>
        <span className="label">Prioridade do dia</span>
        <div className="ttl">{plan.priority?.text ?? 'Escolher uma prioridade'}</div>
      </button>

      <FocusCard date={date} settings={settings} focus={f} now={now} events={events} onStart={start} />

      {f.next && f.kind !== 'upcoming' && (
        <div style={{ margin: '2px 4px 18px' }}>
          <span className="label">A seguir · {f.next.start}</span>
          <div className="ttl" style={{ marginTop: 3 }}>{f.next.title}</div>
        </div>
      )}

      {reviewDue && (
        <button className="card tap" style={{ marginBottom: 14 }} onClick={() => ui.open({ type: 'revisao', date: tomorrow })}>
          <span className="label">Planejar amanhã</span>
          <div className="ttl" style={{ marginTop: 4 }}>Seu amanhã já está montado. Revise em poucos minutos.</div>
          <div className="meta" style={{ marginTop: 2 }}>Se não revisar, ele segue o modelo padrão.</div>
        </button>
      )}

      <span className="label" style={{ margin: '0 2px 8px' }}>Registro rápido</span>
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
            <span>Dose das {dose.time}</span>
          </button>
        ) : (
          <button className="quick done" onClick={() => ui.goPage('saude-meds')}>
            <b>{meds.length ? 'Em dia' : 'Remédios'}</b>
            <span>{meds.length ? 'Medicações' : 'Cadastrar'}</span>
          </button>
        )}
        <button className="quick" onClick={() => ui.open({ type: 'percebi' })}>
          <b>Percebi</b>
          <span>Cuidado da pele</span>
        </button>
      </div>
      {water > 0 && (
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
          <button className="link" onClick={() => ui.open({ type: 'water' })}>Água: outra quantidade ou corrigir</button>
        </div>
      )}
    </>
  );

  const side = (
    <>
      <div className="section">
        <span className="label">Essencial de hoje</span>
        <button className="link" onClick={() => ui.setTab('agenda')}>Ver dia ›</button>
      </div>
      <div className="list">
        {essentialAll.map((b) => {
          const done = b.status === 'done' || b.status === 'partial';
          return (
            <div className={`li${done ? ' done' : ''}`} key={b.id}>
              <button
                className={`check${done ? ' on' : ''}`}
                aria-label={done ? `Desmarcar ${b.title}` : `Concluir ${b.title}`}
                onClick={() => (done ? ui.run(() => A.reopenBlock(date, b.id), 'Desmarcado') : ui.run(() => A.finishBlock(date, b.id), `Feito: ${b.title}`))}
              >
                {done && <IconCheck />}
              </button>
              <button className="grow" style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }} onClick={() => ui.open({ type: 'block', date, blockId: b.id })}>
                <div className="ttl">{b.title}</div>
                <div className="meta">{b.start} · {b.duration} min</div>
              </button>
            </div>
          );
        })}
        {!essentialAll.length && <div className="empty">Nada marcado como essencial hoje.</div>}
      </div>

      <Challenges date={date} />

      <div className="btnrow two" style={{ marginTop: 18 }}>
        <button className="btn" onClick={() => ui.open({ type: 'ajuda' })}>Preciso de ajuda</button>
        <button className="btn" onClick={() => ui.open({ type: 'capture' })}>Guardar pensamento</button>
      </div>

      {!isStandalone() && (
        <p className="meta" style={{ marginTop: 18, textAlign: 'center' }}>
          Dica: no Safari, toque em Compartilhar → “Adicionar à Tela de Início” para usar como app.
        </p>
      )}
    </>
  );

  return (
    <div>
      <div className="top">
        <div>
          <h1>{greet}{settings.name ? `, ${settings.name}` : ''}</h1>
          <div className="sub">{longDate(date)}</div>
        </div>
        <button className="iconbtn" aria-label="Capturar por voz ou texto" onClick={() => ui.open({ type: 'capture' })}>
          <IconMic />
        </button>
      </div>
      <div className="cols">
        <div>{main}</div>
        <div>{side}</div>
      </div>
    </div>
  );
}

function Challenges({ date }: { date: string }) {
  const ui = useUI();
  const list = useLiveQuery(() => db.challenges.where('date').equals(date).toArray(), [date]);
  useEffect(() => {
    if (list && !list.length) M.ensureChallenges(date);
  }, [list, date]);
  if (!list?.length) return null;
  return (
    <>
      <div className="section">
        <span className="label">Desafios do dia</span>
        <span className="meta">opcionais</span>
      </div>
      <div className="list">
        {list.map((c) => {
          const done = c.state === 'done';
          if (c.state === 'skip') return null;
          return (
            <div className={`li${done ? ' done' : ''}`} key={c.id}>
              <button className={`check${done ? ' on' : ''}`} aria-label={done ? 'Desmarcar desafio' : 'Concluir desafio'} onClick={() => ui.run(() => M.setChallengeState(c.id, done ? 'open' : 'done'), done ? 'Desmarcado' : 'Boa!')}>
                {done && <IconCheck />}
              </button>
              <div className="grow">
                <div className="ttl">{c.text}</div>
                {c.area && <div className="meta">{c.area}</div>}
              </div>
              {!done && (
                <button className="link" onClick={() => ui.run(() => M.swapOne(c.id), 'Desafio trocado')}>Trocar</button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function FocusCard({ date, settings, focus: f, now, events, onStart }: { date: string; settings: Settings; focus: ReturnType<typeof currentFocus>; now: number; events: Parameters<typeof computeTimer>[0]; onStart: (b: PlanBlock) => void }) {
  const ui = useUI();
  const [replan, setReplan] = useState(false);
  const b = f.block;

  if (f.kind === 'ended' || !b) {
    return (
      <div className="focus">
        <span className="pill">Agora</span>
        <h2>Seu dia planejado terminou.</h2>
        <p>Dormir às {settings.sleepTime}. Descanso também é parte do plano.</p>
      </div>
    );
  }

  if (f.kind === 'active' || f.kind === 'paused') {
    const t = computeTimer(events, b.id, now);
    return (
      <div className="focus on">
        <span className={`pill${f.kind === 'paused' ? ' warn' : ''}`}>{f.kind === 'active' ? 'Em andamento' : 'Pausado'}</span>
        <h2>{b.title}</h2>
        <p className="num">{formatDuration(t.activeMs)} de {b.duration} min</p>
        <div className="btnrow">
          {f.kind === 'paused' ? (
            <button className="btn primary big" onClick={() => ui.run(() => A.resumeBlock(date, b.id), 'Voltou')}>Voltei</button>
          ) : (
            <button className="btn primary big" onClick={() => ui.setTab('piloto')}>Abrir o Piloto</button>
          )}
          <button className="btn ghost" onClick={() => ui.run(() => A.finishBlock(date, b.id), `Feito: ${b.title}`)}>Concluí</button>
        </div>
        <button className="link" style={{ marginTop: 8 }} onClick={() => ui.run(() => A.cancelStart(date, b.id), 'Início apagado. Nada foi contado.')}>
          Apertei sem querer
        </button>
      </div>
    );
  }

  const late = f.kind === 'late';
  const short = late && b.duration >= 10;
  return (
    <div className="focus on">
      <span className={`pill${late ? ' warn' : ''}`}>{f.kind === 'upcoming' ? `A seguir · ${b.start}` : late ? `Era às ${b.start}` : 'Agora'}</span>
      <h2>{b.title}</h2>
      {b.firstStep && <p>Primeiro passo: {lowerFirst(b.firstStep)}</p>}
      {f.kind === 'upcoming' && f.minutesUntil !== undefined && <p className="meta" style={{ marginTop: 4 }}>Em {f.minutesUntil} min. Pode começar antes, se quiser.</p>}
      {late && <p className="meta" style={{ marginTop: 4 }}>Ainda cabe. {short ? 'Que tal a versão curta?' : ''}</p>}
      {!replan ? (
        <div className="btnrow">
          {b.timed || late ? (
            <button className="btn primary big" onClick={() => (short ? ui.run(async () => { const u = await A.startShort(date, b.id); ui.setTab('piloto'); return u; }, 'Versão curta: metade do tempo') : onStart(b))}>
              {short ? 'Começar versão curta' : 'Comecei'}
            </button>
          ) : (
            <button className="btn primary big" onClick={() => ui.run(() => A.finishBlock(date, b.id), `Feito: ${b.title}`)}>Feito</button>
          )}
          <button className="btn ghost" onClick={() => setReplan(true)}>Replanejar</button>
        </div>
      ) : (
        <div className="grid2" style={{ marginTop: 14 }}>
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
          <button className="btn" onClick={() => { setReplan(false); ui.run(() => A.skipBlock(date, b.id), 'Fica para outro dia'); }}>Outro dia</button>
          {short && <button className="btn" style={{ gridColumn: 'span 2' }} onClick={() => { setReplan(false); onStart(b); }}>Comecei (tempo completo)</button>}
          <button className="btn" style={{ gridColumn: 'span 2' }} onClick={() => { setReplan(false); ui.open({ type: 'ajuda' }); }}>Recomeçar meu dia ou outras opções</button>
          <button className="btn ghost" style={{ gridColumn: 'span 2' }} onClick={() => setReplan(false)}>Voltar</button>
        </div>
      )}
    </div>
  );
}
