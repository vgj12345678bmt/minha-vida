import { allPhrases, MOMENT_LABEL, MOMENTS, phraseText, type Moment } from '../../../core/phrases';
import { addMyPhrase, removeMyPhrase, togglePhrase } from '../../../db/phrases';
// Revisões e ajustes: tempo real (previsto × realizado), revisão semanal, rotinas (modelos), dados e preferências.
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, formatMinutes } from '../../../core/dates';
import { alignment, ALIGNMENT_LABEL } from '../../../core/objectives';
import { dayReport, mergeReports, observations } from '../../../core/report';
import type { Settings } from '../../../core/types';
import * as A from '../../../db/actions';
import { db } from '../../../db/db';
import { PageHead } from '../../components/PageHead';
import { usePersistent } from '../../hooks';
import { useUI } from '../../ui';
import { Ajustes, Dados, Rotinas } from '../MinhaVida';
import { SyncPage } from '../../components/SyncPage';

export function AjustesPage({ settings, today }: { settings: Settings; today: string }) {
  const [tab, setTab] = usePersistent<'tempo' | 'semana' | 'rotinas' | 'dados' | 'prefs' | 'frases' | 'sync'>('adjTab', 'tempo');
  useEffect(() => {
    const f = () => { try { setTab(JSON.parse(localStorage.getItem('mv:adjTab') ?? '"tempo"')); } catch { /* */ } };
    window.addEventListener('mv:adj-tab', f);
    return () => window.removeEventListener('mv:adj-tab', f);
  });
  return (
    <div>
      <PageHead title="Ajustes" />
      <div className="chips scroll" style={{ marginBottom: 16 }}>
        {([['sync', 'iPhone, Mac e avisos'], ['tempo', 'Tempo real'], ['semana', 'Revisão semanal'], ['rotinas', 'Modelos de dia'], ['frases', 'Minhas frases'], ['dados', 'Cópia de segurança'], ['prefs', 'Preferências']] as const).map(([k, l]) => (
          <button key={k} className={`chip${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'tempo' && <TempoReal settings={settings} today={today} />}
      {tab === 'semana' && <RevisaoSemanal settings={settings} today={today} />}
      {tab === 'rotinas' && <Rotinas settings={settings} />}
      {tab === 'sync' && <SyncPage />}
      {tab === 'dados' && <Dados settings={settings} today={today} />}
      {tab === 'prefs' && <Prefs settings={settings} />}
      {tab === 'frases' && <Frases settings={settings} />}
    </div>
  );
}

function TempoReal({ settings, today }: { settings: Settings; today: string }) {
  const [range, setRange] = usePersistent<1 | 7 | 30>('reportRange', 7);
  const days = Array.from({ length: range }, (_, i) => addDays(today, -i));
  const plans = useLiveQuery(() => db.plans.where('date').anyOf(days).toArray(), [today, range], []);
  const events = useLiveQuery(() => db.events.where('date').anyOf(days).toArray(), [today, range], []);
  const r = mergeReports(plans.map((p) => dayReport(p, events, Date.now(), settings.dayStartHour)));
  const max = Math.max(1, ...(r?.byCategory.map((c) => Math.max(c.plannedMin, c.realMin)) ?? [1]));
  return (
    <div className="cols">
      <div>
        <div className="seg" style={{ marginBottom: 14 }}>
          {([1, 7, 30] as const).map((n) => <button key={n} className={range === n ? 'on' : ''} onClick={() => setRange(n)}>{n === 1 ? 'Hoje' : `${n} dias`}</button>)}
        </div>
        <div className="card">
          <span className="label">Previsto × realizado</span>
          <div className="row meta" style={{ marginTop: 8, gap: 14 }}>
            <span className="row" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--line)', display: 'inline-block' }} />previsto</span>
            <span className="row" style={{ gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--accent)', display: 'inline-block' }} />realizado (cronômetro)</span>
          </div>
          <div className="stack" style={{ marginTop: 12 }}>
            {r?.byCategory.map((c) => (
              <div key={c.category}>
                <div className="row"><span className="grow">{c.label}</span><span className="meta num">{formatMinutes(c.realMin)} / {formatMinutes(c.plannedMin)}</span></div>
                <div style={{ position: 'relative', height: 8, marginTop: 4 }}>
                  <div style={{ position: 'absolute', inset: 0, width: `${(c.plannedMin / max) * 100}%`, background: 'var(--line)', borderRadius: 4 }} />
                  <div style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${(c.realMin / max) * 100}%`, background: 'var(--accent)', borderRadius: 4 }} />
                </div>
              </div>
            ))}
            {!r?.byCategory.length && <div className="empty">Sem dados neste período.</div>}
          </div>
          {r && r.pauseMin > 0 && <p className="meta" style={{ marginTop: 10 }}>Pausas: {formatMinutes(r.pauseMin)} (não contam como atividade).</p>}
        </div>
      </div>
      <div>
        <div className="section"><span className="label">O que os dados mostram</span></div>
        <div className="stack">
          {observations(r, range).map((o, i) => <div key={i} className="soft">{o}</div>)}
        </div>
        <p className="meta" style={{ marginTop: 10 }}>Sem nota do dia e sem julgamento. Só o que foi registrado com Comecei/Concluí.</p>
      </div>
    </div>
  );
}

/** Revisão semanal unificada: objetivos, pendências, estoque, agendamentos e dinheiro numa tela só. */
function RevisaoSemanal({ settings, today }: { settings: Settings; today: string }) {
  const ui = useUI();
  const objectives = useLiveQuery(() => db.objectives.where('state').equals('active').toArray(), [], []);
  const waiting = useLiveQuery(() => db.items.where('state').equals('waiting').toArray(), [], []);
  const open = useLiveQuery(() => db.items.where('state').equals('open').count(), [], 0);
  const inbox = useLiveQuery(() => db.items.where('state').equals('inbox').count(), [], 0);
  const products = useLiveQuery(() => db.products.filter((p) => p.restock !== 'ok').toArray(), [], []);
  const cycles = useLiveQuery(() => db.cycles.toArray(), [], []);
  const fm = useLiveQuery(() => db.finMonths.toArray(), [], []);
  const lastFin = Math.max(0, ...fm.map((m) => m.lastReview ?? 0));
  const dueCycles = cycles.filter((c) => c.stage !== 'ok' || !c.lastDone || addDays(c.lastDone, c.everyDays) <= addDays(today, 7));
  return (
    <div className="stack">
      <p className="meta">Uns 10 minutos, uma vez por semana. Cada item leva direto para onde resolver.</p>
      <div className="card">
        <span className="label">Objetivos</span>
        {objectives.map((o) => {
          const a = alignment(o, today);
          return (
            <button key={o.id} className="li" style={{ padding: '10px 0' }} onClick={() => ui.goPage('objetivos')}>
              <div className="grow"><div className="ttl">{o.title}</div><div className="meta">{a.message}</div></div>
              <span className={`badge${a.status === 'risco' || a.status === 'abaixo' ? ' warn' : ''}`}>{ALIGNMENT_LABEL[a.status]}</span>
            </button>
          );
        })}
        {!objectives.length && <p className="meta" style={{ marginTop: 6 }}>Nenhum objetivo ativo.</p>}
      </div>
      <button className="card tap" onClick={() => ui.goPage('inbox')}>
        <span className="label">Caixa de entrada e pendências</span>
        <div className="ttl" style={{ marginTop: 4 }}>{inbox} para organizar · {open} pendências · {waiting.length} aguardando resposta</div>
        {waiting.length > 0 && <div className="meta">Aguardando: {waiting.map((w) => w.title).join(', ')}</div>}
      </button>
      <button className="card tap" onClick={() => ui.goPage('saude-meds')}>
        <span className="label">Estoque e reposição</span>
        <div className="ttl" style={{ marginTop: 4 }}>{products.length ? products.map((p) => p.name).join(', ') : 'Nada acabando'}</div>
      </button>
      <button className="card tap" onClick={() => ui.goPage('autocuidado')}>
        <span className="label">Cuidados periódicos</span>
        <div className="ttl" style={{ marginTop: 4 }}>{dueCycles.length ? dueCycles.map((c) => c.name).join(', ') : 'Tudo em dia'}</div>
      </button>
      <button className="card tap" onClick={() => ui.goPage('financas')}>
        <span className="label">Financeiro</span>
        <div className="ttl" style={{ marginTop: 4 }}>{lastFin ? `Última revisão em ${new Date(lastFin).toLocaleDateString('pt-BR')}` : 'Ainda não revisado'}</div>
      </button>
      <p className="meta">Backup: {settings.lastBackupAt ? `último em ${new Date(settings.lastBackupAt).toLocaleDateString('pt-BR')}` : 'nunca feito'}. Faça em Dados e backup.</p>
    </div>
  );
}

function Prefs({ settings }: { settings: Settings }) {
  const ui = useUI();
  const [name, setName] = useState(settings.name ?? '');
  const [n, setN] = useState(settings.challengesPerDay ?? 3);
  const [mine, setMine] = useState((settings.challengeAreas ?? []).join('\n'));
  return (
    <div className="cols">
      <div className="stack">
        <div className="card stack">
          <span className="label">Tela Hoje</span>
          <div className="row" role="group" aria-label="Como ver o dia">
            {([['arvore', 'Laranjeira'], ['pote', 'Pote']] as const).map(([k, l]) => (
              <button key={k} className={`chip${(settings.hojeView ?? 'arvore') === k ? ' on' : ''}`} aria-pressed={(settings.hojeView ?? 'arvore') === k}
                onClick={() => ui.run(() => A.saveSettings({ hojeView: k }), `Hoje como ${l.toLowerCase()}`)}>{l}</button>
            ))}
          </div>
        </div>
        <label className="field"><span>Como o app te chama (opcional)</span><input type="text" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="card stack">
          <span className="label">Desafios do dia</span>
          <div className="row"><span className="grow">Quantos por dia</span><div className="stepper"><button onClick={() => setN(Math.max(0, n - 1))}>−</button><span>{n}</span><button onClick={() => setN(Math.min(3, n + 1))}>+</button></div></div>
          <label className="field"><span>Meus desafios (um por linha)</span><textarea value={mine} onChange={(e) => setMine(e.target.value)} placeholder={'Ex.: Ler 10 páginas de um livro\nLigar para minha mãe'} /></label>
        </div>
        <button className="btn primary" onClick={() => ui.run(() => A.saveSettings({ name: name.trim() || undefined, challengesPerDay: n, challengeAreas: mine.split('\n').map((x) => x.trim()).filter(Boolean) }), 'Preferências salvas')}>Salvar</button>
      </div>
      <div><Ajustes settings={settings} /></div>
    </div>
  );
}

/** Minhas frases: tirar, devolver e acrescentar. Elas aparecem só em "Fazendo agora", uma por vez. */
function Frases({ settings }: { settings: Settings }) {
  const ui = useUI();
  const [m, setM] = usePersistent<Moment>('frases:m', 'começar');
  const [txt, setTxt] = useState('');
  const [cred, setCred] = useState('');
  const st = settings.phrases;
  const off = new Set(st?.off ?? []);
  const list = allPhrases(st).filter((p) => p.momento === m);
  return (
    <div className="cols">
      <div>
        <p className="sub" style={{ marginBottom: 12 }}>Aparece uma, pequena, quando você começa uma atividade. Não repete até passar por todas do momento.</p>
        <div className="chips scroll" style={{ marginBottom: 12 }}>
          {MOMENTS.map((k) => <button key={k} className={`chip${m === k ? ' on' : ''}`} onClick={() => setM(k)}>{MOMENT_LABEL[k]}</button>)}
        </div>
        <div className="list">
          {list.map((p) => (
            <div key={p.id} className="li" style={{ alignItems: 'flex-start', opacity: off.has(p.id) ? 0.5 : 1 }}>
              <div className="grow">
                <div style={{ fontStyle: 'italic', lineHeight: 1.35 }}>{phraseText(p)}</div>
                {p.credito && <div className="meta">{p.credito}</div>}
              </div>
              {p.mine ? (
                <button className="btn ghost small" onClick={() => ui.run(() => removeMyPhrase(p.id), 'Frase apagada')}>Apagar</button>
              ) : (
                <button className="btn ghost small" onClick={() => ui.run(() => togglePhrase(p.id), off.has(p.id) ? 'Frase de volta' : 'Frase tirada')}>{off.has(p.id) ? 'Devolver' : 'Tirar'}</button>
              )}
            </div>
          ))}
          {!list.length && <p className="empty">Nenhuma frase neste momento ainda.</p>}
        </div>
      </div>
      <div>
        <div className="card" style={{ marginTop: 14 }}>
          <span className="label">Acrescentar uma frase</span>
          <textarea style={{ marginTop: 8, minHeight: 80 }} placeholder="Escreva a frase" value={txt} onChange={(e) => setTxt(e.target.value)} />
          <input type="text" style={{ marginTop: 8 }} placeholder="De quem é (opcional)" value={cred} onChange={(e) => setCred(e.target.value)} />
          <p className="meta" style={{ marginTop: 8 }}>Entra em “{MOMENT_LABEL[m]}”.</p>
          <button className="btn primary wide" style={{ marginTop: 10 }} disabled={!txt.trim()} onClick={() => ui.run(async () => { const u = await addMyPhrase({ momento: m, texto: txt.trim(), credito: cred.trim() || undefined }); setTxt(''); setCred(''); return u; }, 'Frase guardada')}>Guardar frase</button>
        </div>
      </div>
    </div>
  );
}
