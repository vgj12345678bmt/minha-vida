// Estudos: organiza e apoia a execução (não recria conteúdo). Cursos, onde parei, horas reais × meta semanal.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays } from '../../../core/dates';
import { dayReport, mergeReports } from '../../../core/report';
import type { Course, Settings } from '../../../core/types';
import * as A from '../../../db/actions';
import { db } from '../../../db/db';
import * as M from '../../../db/modules';
import { PageHead } from '../../components/PageHead';
import { Sheet } from '../../components/Sheet';
import { useUI } from '../../ui';
import { EstudosPlano } from './EstudosPlano';
import { NumInput } from '../../components/NumInput';

export function EstudosPage({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const courses = useLiveQuery(() => db.courses.toArray(), [], []);
  const objectives = useLiveQuery(() => db.objectives.toArray(), [], []);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const plans = useLiveQuery(() => db.plans.where('date').anyOf(week).toArray(), [today], []);
  const events = useLiveQuery(() => db.events.where('date').anyOf(week).toArray(), [today], []);
  const doubts = useLiveQuery(() => db.items.filter((i) => i.kind === 'duvida' && i.state !== 'done').toArray(), [], []);
  const [edit, setEdit] = useState<Partial<Course> | null>(null);
  const [goal, setGoal] = useState(String(settings.studyWeeklyHours ?? 10));
  const r = mergeReports(plans.map((p) => dayReport(p, events, Date.now(), settings.dayStartHour)));
  const est = r?.byCategory.find((c) => c.category === 'estudo');
  const plan = r?.byCategory.find((c) => c.category === 'planejamento');
  const goalH = settings.studyWeeklyHours ?? 10;
  const realH = (est?.realMin ?? 0) / 60;
  return (
    <div>
      <PageHead title="Estudos" sub="Executar, pausar e retomar. O conteúdo fica nos seus cursos." />
      <EstudosPlano today={today} />
      <div className="section"><span className="label">Tempo de estudo e cursos avulsos</span></div>
      <div className="cols">
        <div>
          <div className="card soft">
            <span className="label">Últimos 7 dias</span>
            <div className="money" style={{ fontSize: 28, marginTop: 4 }}>{realH.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h de estudo efetivo</div>
            <div className="progress"><div style={{ width: `${Math.min(100, (realH / goalH) * 100)}%` }} /></div>
            <div className="meta">Meta: {goalH} h por semana · planejado: {((est?.plannedMin ?? 0) / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h{plan?.realMin ? ` · planejamento (à parte): ${Math.round(plan.realMin)} min` : ''}</div>
            <div className="row" style={{ marginTop: 10 }}>
              <NumInput value={goal} onChange={(e) => setGoal(e.target.value)} className="inline-num" />
              <span className="meta grow">horas por semana</span>
              <button className="btn small" onClick={() => ui.run(() => A.saveSettings({ studyWeeklyHours: Number(goal) || 10 }), 'Meta salva')}>Salvar</button>
            </div>
          </div>
          <div className="section"><span className="label">Cursos</span><button className="link" onClick={() => setEdit({ unit: 'aulas', done: 0 })}>+ Curso</button></div>
          <div className="stack">
            {courses.filter((c) => !c.archived).map((c) => (
              <div key={c.id} className="card">
                <button className="tap" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', width: '100%' }} onClick={() => setEdit(c)}>
                  <div className="ttl">{c.name}</div>
                  <div className="meta">{c.done}{c.total ? ` de ${c.total}` : ''} {c.unit}{c.where ? ` · parei em: ${c.where}` : ''}</div>
                  {c.total ? <div className="progress"><div style={{ width: `${Math.min(100, (c.done / c.total) * 100)}%` }} /></div> : null}
                </button>
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn small" onClick={() => ui.run(() => M.courseProgress(c.id, 1), `+1 ${c.unit}`)}>+1 {c.unit.replace(/s$/, '')}</button>
                  <WhereButton c={c} />
                  {c.link && <a className="btn small" href={c.link} target="_blank" rel="noreferrer">Abrir</a>}
                </div>
              </div>
            ))}
            {!courses.length && <div className="empty">Cadastre seus cursos com o link. O app guarda onde você parou.</div>}
          </div>
        </div>
        <div>
          <div className="section"><span className="label">Dúvidas guardadas</span></div>
          <div className="list">
            {doubts.map((d) => (
              <div key={d.id} className="li">
                <div className="grow"><div className="ttl">{d.title}</div>{d.context && <div className="meta">{d.context}</div>}</div>
                <button className="link" onClick={() => ui.run(() => A.updateItem(d.id, { state: 'done' }), 'Resolvida')}>Resolvi</button>
              </div>
            ))}
            {!doubts.length && <div className="empty">Durante o estudo, use “Guardar dúvida” no Piloto. Elas aparecem aqui para revisar depois.</div>}
          </div>
          <div className="soft" style={{ marginTop: 14 }}>Planejar estudos e pesquisar métodos contam como “Planejamento”, separados do estudo efetivo.</div>
        </div>
      </div>
      {edit && <CourseSheet c={edit} objectives={objectives} onClose={() => setEdit(null)} />}
    </div>
  );
}

function WhereButton({ c }: { c: Course }) {
  const ui = useUI();
  const [open, setOpen] = useState(false);
  const [w, setW] = useState(c.where ?? '');
  if (!open) return <button className="btn small" onClick={() => setOpen(true)}>Onde parei</button>;
  return (
    <div className="row grow">
      <input type="text" value={w} placeholder="Ex.: aula 12, minuto 30" onChange={(e) => setW(e.target.value)} autoFocus />
      <button className="btn small primary" onClick={() => ui.run(async () => { const u = await M.courseProgress(c.id, 0, w); setOpen(false); return u; }, 'Guardado')}>Ok</button>
    </div>
  );
}

function CourseSheet({ c, objectives, onClose }: { c: Partial<Course>; objectives: { id: string; title: string }[]; onClose: () => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<Course>>(c);
  return (
    <Sheet onClose={onClose} title={c.id ? c.name ?? 'Curso' : 'Novo curso'}>
      <div className="stack">
        <input type="text" placeholder="Nome do curso" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input type="url" placeholder="Link do material (opcional)" value={f.link ?? ''} onChange={(e) => setF({ ...f, link: e.target.value })} />
        <div className="grid2">
          <label className="field"><span>Total (opcional)</span><NumInput value={f.total ?? ''} onChange={(e) => setF({ ...f, total: e.target.value ? Number(e.target.value) : undefined })} /></label>
          <label className="field"><span>Unidade</span><input type="text" value={f.unit ?? ''} onChange={(e) => setF({ ...f, unit: e.target.value })} /></label>
          <label className="field"><span>Já feito</span><NumInput value={f.done ?? 0} onChange={(e) => setF({ ...f, done: Number(e.target.value) })} /></label>
        </div>
        <select value={f.objectiveId ?? ''} onChange={(e) => setF({ ...f, objectiveId: e.target.value || undefined })}>
          <option value="">Sem objetivo vinculado</option>
          {objectives.map((o) => <option key={o.id} value={o.id}>Avança o objetivo: {o.title}</option>)}
        </select>
        <p className="meta">Com um objetivo vinculado, cada +1 no curso avança o objetivo também (um registro só).</p>
        <button className="btn primary" disabled={!f.name?.trim()} onClick={() => ui.run(async () => { const r = await M.put('courses', { done: 0, unit: 'aulas', ...f, name: f.name!.trim() } as Course); onClose(); return r.undo; }, 'Curso salvo')}>Salvar</button>
        {c.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const r = await M.put('courses', { ...(c as Course), archived: true }); onClose(); return r.undo; }, 'Curso arquivado')}>Arquivar</button>}
      </div>
    </Sheet>
  );
}
