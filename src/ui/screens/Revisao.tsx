import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { dayWord, formatMinutes, logicalDate, longDate, h12 } from '../../core/dates';
import { buildIcs } from '../../core/ics';
import type { DayPlan, Item, PlanBlock, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { exportAll, markBackupDone } from '../../db/backup';
import { db } from '../../db/db';
import { Sheet } from '../components/Sheet';
import { useUI } from '../ui';
import { openCalendarFile, shareFile } from '../share';

/**
 * Conferir o dia (normalmente amanhã, na revisão da noite). O dia já vem pronto:
 * um resumo, uma prioridade sugerida, uma pergunta e um botão. Editar é opcional e fica escondido.
 * Meta: menos de 1 minuto.
 */
export function Revisao({ date, settings }: { date: string; settings: Settings }) {
  const ui = useUI();
  const live = useLiveQuery(() => db.plans.get(date), [date]);
  const [plan, setPlan] = useState<DayPlan>();
  useEffect(() => {
    if (live) setPlan(live);
    else A.ensurePlan(date).then(setPlan);
  }, [live, date]);
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const objectives = useLiveQuery(() => db.objectives.where('state').equals('active').toArray(), [], []);
  const inbox = useLiveQuery(() => db.items.where('state').equals('inbox').count(), [], 0);
  const [sugg, setSugg] = useState<Item | undefined | null>(null);
  const [skipIds, setSkipIds] = useState<string[]>([]);
  const [diff, setDiff] = useState<'plantao' | 'nada' | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    A.suggestPendencia(skipIds).then((i) => setSugg(i));
  }, [skipIds]);
  if (!plan) return null;

  const today = logicalDate(Date.now(), settings.dayStartHour);
  const word = dayWord(date, today); // "amanhã", "hoje" ou "quinta, 24/12"
  const Word = word.charAt(0).toUpperCase() + word.slice(1);
  const open = plan.blocks.filter((b) => b.status === 'planned');
  const first = open.find((b) => b.category !== 'sono');
  const sleep = plan.blocks.find((b) => b.category === 'sono');
  const sum = (f: (b: PlanBlock) => boolean) => open.filter(f).reduce((s, b) => s + b.duration, 0);
  const study = sum((b) => b.category === 'estudo');
  const leisure = sum((b) => b.category === 'lazer');
  const train = sum((b) => b.category === 'treino');
  const work = open.filter((b) => b.category === 'trabalho' && b.kind === 'fixed');
  const fixed = open.filter((b) => b.kind === 'fixed' && b.category !== 'trabalho' && !b.title.startsWith('Arrumar-se'));
  const pend = open.filter((b) => b.category === 'pendencia');
  const hasScheduled = pend.some((b) => b.itemId);

  // prioridade sugerida: próxima ação de um objetivo ativo, senão a pendência sugerida
  const objSugg = objectives.find((o) => o.nextAction);
  const prioSugg = plan.priority
    ? undefined
    : objSugg
      ? { text: objSugg.nextAction!, objectiveId: objSugg.id, itemId: undefined, why: `próxima ação de “${objSugg.title}”` }
      : sugg
        ? { text: sugg.title, objectiveId: undefined, itemId: sugg.id, why: 'pendência mais antiga em aberto' }
        : undefined;

  const workTemplates = templates.filter((t) => /plant/i.test(t.name) && !/pós/i.test(t.name));
  const lowEnergy = templates.find((t) => t.name === 'Pouca energia');
  const backupOld = !settings.lastBackupAt || Date.now() - settings.lastBackupAt > 7 * 86400000;

  const confirm = () =>
    ui.run(async () => {
      if (prioSugg) await A.setPriority(date, { text: prioSugg.text, objectiveId: prioSugg.objectiveId, itemId: prioSugg.itemId });
      if (sugg && !hasScheduled && pend.length) await A.scheduleItem(sugg.id, date);
      await A.markReviewed(date);
      ui.close();
    }, word === 'amanhã' ? 'Amanhã está pronto. Boa noite.' : `${Word} está pronto.`);

  return (
    <Sheet full onClose={ui.close} title={`Conferir ${word}`}>
      <p className="sub" style={{ marginTop: 0 }}>{longDate(date)} · {plan.templateName}</p>

      <div className="card soft" style={{ marginTop: 10 }}>
        <div className="ttl" style={{ marginBottom: 8 }}>Seu dia já está organizado.</div>
        <ul className="summary">
          {first && <li><span>{h12(first.start)}</span>{first.title}</li>}
          {work.map((b) => <li key={b.id}><span>{h12(b.start)}</span>{b.title} ({formatMinutes(b.duration)})</li>)}
          {fixed.map((b) => <li key={b.id}><span>{h12(b.start)}</span>{b.title}</li>)}
          {study > 0 && <li><span>·</span>{formatMinutes(study)} de estudo</li>}
          {train > 0 && <li><span>·</span>Treino, {train} min</li>}
          {pend.length > 0 && <li><span>·</span>1 pendência</li>}
          {leisure > 0 && <li><span>·</span>{formatMinutes(leisure)} de lazer</li>}
          {sleep && <li><span>{h12(sleep.start)}</span>Dormir</li>}
        </ul>
      </div>

      <div className="section"><span className="label">Prioridade{prioSugg ? ' sugerida' : ''}</span><button className="link" onClick={() => ui.open({ type: 'priority', date })}>Trocar</button></div>
      <div className="card">
        {plan.priority ? <b>{plan.priority.text}</b> : prioSugg ? <><b>{prioSugg.text}</b><div className="sub">Por quê: {prioSugg.why}.</div></> : <span className="sub">Nenhuma. Toque em Trocar para escolher, se quiser.</span>}
      </div>

      {pend.length > 0 && !hasScheduled && sugg && (
        <>
          <div className="section"><span className="label">Pendência sugerida</span><button className="link" onClick={() => setSkipIds([...skipIds, sugg.id])}>Outra</button></div>
          <div className="card"><b>{sugg.title}</b>{sugg.durationMin ? <div className="sub">{sugg.durationMin} min</div> : null}</div>
        </>
      )}

      <div className="section"><span className="label">Alguma coisa diferente {word === 'amanhã' ? 'amanhã' : 'nesse dia'}?</span></div>
      <div className="chips">
        <button className={`chip${diff === 'plantao' ? ' on' : ''}`} onClick={() => setDiff(diff === 'plantao' ? null : 'plantao')}>Plantão</button>
        <button className="chip" onClick={() => { ui.close(); ui.openDay(date); }}>Compromisso</button>
        {lowEnergy && <button className={`chip${plan.templateId === lowEnergy.id ? ' on' : ''}`} onClick={() => ui.run(() => A.changeTemplate(date, lowEnergy.id), 'Dia de pouca energia')}>Pouca energia</button>}
        <button className={`chip${diff === 'nada' ? ' on' : ''}`} onClick={() => setDiff('nada')}>Nada</button>
      </div>
      {diff === 'plantao' && (
        <div className="chips" style={{ marginTop: 8 }}>
          {workTemplates.map((t) => (
            <button key={t.id} className={`chip${t.id === plan.templateId ? ' on' : ''}`} onClick={() => ui.run(() => A.changeTemplate(date, t.id), t.name)}>{t.name}</button>
          ))}
        </div>
      )}

      <button className="btn primary big" style={{ marginTop: 20 }} onClick={confirm}>Confirmar meu dia</button>

      <div className="linkrow" style={{ marginTop: 8 }}>
        <button className="link" onClick={() => { ui.close(); ui.openDay(date); }}>Ver e editar agenda completa</button>
        <button className="link" onClick={() => setMore(!more)}>{more ? 'Menos opções' : 'Mais opções'}</button>
      </div>

      {more && (
        <div className="stack" style={{ marginTop: 10 }}>
          <span className="label">Tipo de dia</span>
          <div className="chips">
            {templates.map((t) => (
              <button key={t.id} className={`chip${t.id === plan.templateId ? ' on' : ''}`} onClick={() => ui.run(() => A.changeTemplate(date, t.id), t.name)}>{t.name}</button>
            ))}
          </div>
          <button className="btn" onClick={() => openCalendarFile(buildIcs(plan, settings.wakeTime, settings.dayStartHour), `minha-vida-${date}.ics`)}>Alarmes de {word} no Calendário do iPhone</button>
          <p className="sub">Tocam mesmo sem internet. O iPhone pergunta se quer adicionar.</p>
          {backupOld && (
            <button className="btn" onClick={async () => {
              const f = await exportAll();
              const ok = await shareFile(new Blob([JSON.stringify(f)], { type: 'application/json' }), `minha-vida-backup-${today}.json`, 'Backup MINHA VIDA');
              if (ok) { await markBackupDone(); ui.toast('Backup feito'); }
            }}>Fazer backup (salvar no iCloud Drive)</button>
          )}
          {inbox > 0 && <button className="btn" onClick={() => { ui.close(); ui.goPage('inbox'); }}>{inbox} {inbox === 1 ? 'captura para organizar' : 'capturas para organizar'}</button>}
        </div>
      )}
    </Sheet>
  );
}
