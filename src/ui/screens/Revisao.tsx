import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { dayMin, fromMin, longDate } from '../../core/dates';
import { buildIcs } from '../../core/ics';
import type { DayPlan, Item, Settings } from '../../core/types';
import * as A from '../../db/actions';
import { exportAll, markBackupDone } from '../../db/backup';
import { db } from '../../db/db';
import { Sheet } from '../components/Sheet';
import { useUI } from '../ui';
import { openCalendarFile, shareFile } from '../share';

// Revisão noturna: o dia já vem montado; aqui só se revisa e ajusta.
export function Revisao({ date, settings }: { date: string; settings: Settings }) {
  const ui = useUI();
  const live = useLiveQuery(() => db.plans.get(date), [date]);
  const [plan, setPlan] = useState<DayPlan>();
  useEffect(() => {
    if (live) setPlan(live);
    else A.ensurePlan(date).then(setPlan);
  }, [live, date]);
  const templates = useLiveQuery(() => db.templates.toArray(), [], []);
  const inbox = useLiveQuery(() => db.items.where('state').equals('inbox').count(), [], 0);
  const [sugg, setSugg] = useState<Item | undefined | null>(null);
  const [skipIds, setSkipIds] = useState<string[]>([]);
  useEffect(() => {
    A.suggestPendencia(skipIds).then((i) => setSugg(i));
  }, [skipIds]);
  if (!plan) return null;
  const hasScheduled = plan.blocks.some((b) => b.itemId && b.status === 'planned');
  const backupOld = !settings.lastBackupAt || Date.now() - settings.lastBackupAt > 7 * 86400000;
  const shown = plan.blocks.filter((b) => b.status === 'planned');

  return (
    <Sheet full onClose={ui.close} title="Revisar amanhã">
      <p className="sub" style={{ marginTop: 0 }}>{longDate(date)} · já está montado. Ajuste só o que precisar.</p>

      <div className="label" style={{ margin: '14px 0 8px' }}>Tipo de dia</div>
      <div className="chips">
        {templates.map((t) => (
          <button key={t.id} className={`chip${t.id === plan.templateId ? ' on' : ''}`} onClick={() => ui.run(() => A.changeTemplate(date, t.id))}>{t.name}</button>
        ))}
      </div>

      <div className="section"><span className="label">Prioridade</span><button className="link" onClick={() => ui.open({ type: 'priority', date })}>{plan.priority ? 'Trocar' : 'Escolher'}</button></div>
      <div className="card">{plan.priority?.text ?? <span className="sub">Nenhuma ainda. Uma ação concreta e alcançável.</span>}</div>

      {!hasScheduled && sugg !== null && (
        <>
          <div className="section"><span className="label">Pendência sugerida</span></div>
          {sugg ? (
            <div className="card">
              <b>{sugg.title}</b>
              {sugg.durationMin && <div className="sub">{sugg.durationMin} min</div>}
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn primary small" onClick={() => ui.run(() => A.scheduleItem(sugg.id, date), 'Programada para amanhã')}>Programar</button>
                <button className="btn small" onClick={() => setSkipIds([...skipIds, sugg.id])}>Outra</button>
              </div>
            </div>
          ) : (
            <div className="sub">Banco de pendências vazio. Você pode adicionar em Minha Vida › Pendências.</div>
          )}
        </>
      )}

      <div className="section"><span className="label">Agenda de amanhã</span></div>
      <div className="list">
        {shown.map((b) => (
          <div className="li" key={b.id}>
            <span className="time">{b.start}</span>
            <div className="grow">
              <div style={{ fontWeight: 600 }}>{b.title}</div>
              {b.kind !== 'fixed' && b.category !== 'sono' && (
                <div className="row" style={{ marginTop: 6, gap: 6 }}>
                  <button className="btn small" onClick={() => ui.run(() => A.updateBlock(date, b.id, { start: fromMin(dayMin(b.start, settings.dayStartHour) - 15) }))}>−15</button>
                  <button className="btn small" onClick={() => ui.run(() => A.updateBlock(date, b.id, { start: fromMin(dayMin(b.start, settings.dayStartHour) + 15) }))}>+15</button>
                  <button className="btn small" onClick={() => ui.run(() => A.skipBlock(date, b.id, 'revisão'), 'Tirado de amanhã', )}>Tirar</button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {inbox > 0 && (
        <button className="card" style={{ width: '100%', textAlign: 'left', marginTop: 14 }} onClick={() => { ui.close(); ui.setTab('vida'); sessionStorage.setItem('mv:vidaOpen', 'inbox'); }}>
          <b>{inbox} {inbox === 1 ? 'captura nova' : 'capturas novas'}</b>
          <div className="sub">Organizar leva segundos. Pode ficar para depois.</div>
        </button>
      )}

      <div className="section"><span className="label">Alarmes que tocam sem internet</span></div>
      <button className="btn" style={{ width: '100%' }} onClick={async () => {
        openCalendarFile(buildIcs(plan, settings.wakeTime, settings.dayStartHour), `minha-vida-${date}.ics`);
      }}>Adicionar alarmes de amanhã ao Calendário</button>
      <p className="sub">O iPhone abre o arquivo e pergunta se quer adicionar ao Calendário. Os avisos usam textos discretos.</p>

      {backupOld && (
        <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={async () => {
          const f = await exportAll();
          const ok = await shareFile(new Blob([JSON.stringify(f)], { type: 'application/json' }), `minha-vida-backup-${date}.json`, 'Backup MINHA VIDA');
          if (ok) { await markBackupDone(); ui.toast('Backup feito'); }
        }}>Fazer backup semanal (salvar no iCloud Drive)</button>
      )}

      <button className="btn primary big" style={{ marginTop: 20 }} onClick={() => ui.run(async () => { await A.markReviewed(date); ui.close(); }, 'Amanhã está pronto. Boa noite.')}>Está bom</button>
    </Sheet>
  );
}
