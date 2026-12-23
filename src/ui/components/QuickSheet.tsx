// Botão +: registrar rápido. Abre no alto da tela (o teclado não cobre) com "Tirar da cabeça"
// e atalhos para água, refeição, treino, remédio, ideia, pendência e quem está me devendo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { dueDose } from '../../core/plan';
import { h12, logicalDate } from '../../core/dates';
import type { ItemKind, Settings } from '../../core/types';
import * as A from '../../db/actions';
import * as M from '../../db/modules';
import { addDebt } from '../../db/debts';
import { addExpense } from '../../db/expenses';
import { db } from '../../db/db';
import { useDayEvents, usePersistent } from '../hooks';
import { useUI } from '../ui';
import { NumInput } from './NumInput';

const MEALS = ['Café da manhã', 'Almoço', 'Lanche', 'Jantar'];
type Mode = null | 'meal' | 'debt' | 'money';

type SpeechCtor = new () => { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };

export function QuickSheet({ settings, kind: kind0, context, money }: { settings: Settings; kind?: ItemKind; context?: string; money?: boolean }) {
  const ui = useUI();
  const today = logicalDate(Date.now(), settings.dayStartHour);
  const [text, setText] = usePersistent<string>('draft:capture', '');
  const [kind, setKind] = useState<ItemKind | undefined>(kind0);
  const [mode, setMode] = useState<Mode>(money ? 'money' : null);
  const [listening, setListening] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const meds = useLiveQuery(() => db.meds.toArray(), [], []);
  const events = useDayEvents(today);
  const dose = dueDose(meds, events, today, Date.now(), settings.dayStartHour);
  const cups = events.filter((e) => e.type === 'water' && !e.undone).length;
  const cont = settings.waterContainers.find((c) => c.id === settings.defaultWaterId) ?? settings.waterContainers[0];

  const save = async () => {
    const t = text.trim();
    if (!t) return;
    const state = kind === 'pendencia' ? 'open' : 'inbox';
    await A.capture(t, kind, context, state);
    setText('');
    ui.close();
    ui.toast(kind === 'pendencia' ? 'Guardado em Pendências' : kind === 'ideia' ? 'Ideia guardada' : kind === 'duvida' ? 'Dúvida guardada' : 'Guardado em Ideias');
  };

  const listen = () => {
    const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
    const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!C) {
      ta.current?.focus();
      ui.toast('Toque no microfone do teclado para falar.');
      return;
    }
    const r = new C();
    r.lang = 'pt-BR';
    r.interimResults = false;
    r.onresult = (e) => { const cur = ta.current?.value ?? ''; setText(`${cur ? cur + ' ' : ''}${e.results[0][0].transcript}`); };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); ta.current?.focus(); };
    setListening(true);
    r.start();
  };

  const label = kind === 'pendencia' ? 'Pendência' : kind === 'ideia' ? 'Ideia' : kind === 'duvida' ? 'Dúvida' : null;

  return (
    <div className="sheet-bg top" onClick={ui.close}>
      <div className="sheet topsheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Registrar">
        <div className="sheet-head">
          <h3>{mode === 'meal' ? 'Refeição' : mode === 'debt' || mode === 'money' ? 'Dinheiro' : 'Registrar'}</h3>
          <button className="btn ghost small" onClick={mode ? () => setMode(null) : ui.close}>{mode ? 'Voltar' : 'Fechar'}</button>
        </div>

        {mode === 'meal' && <MealQuick today={today} onDone={ui.close} />}
        {(mode === 'debt' || mode === 'money') && <MoneyQuick today={today} onDone={ui.close} start={mode === 'debt' ? 'receber' : 'gastei'} />}

        {!mode && (
          <>
            {label && <p className="sub" style={{ marginBottom: 6 }}>Guardar como: <b>{label}</b> <button className="link" onClick={() => setKind(undefined)}>tirar</button></p>}
            <textarea ref={ta} className="quicktext" value={text} placeholder="Tirar da cabeça…" aria-label="Tirar da cabeça" onChange={(e) => setText(e.target.value)} />
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn" onClick={listen} aria-label="Falar em vez de escrever">{listening ? 'Ouvindo…' : 'Falar'}</button>
              <button className="btn primary grow" disabled={!text.trim()} onClick={save}>Guardar</button>
            </div>
            {context && <p className="meta" style={{ marginTop: 6 }}>Fica ligado a: {context}</p>}

            <div className="label" style={{ margin: '20px 0 10px' }}>Registrar rápido</div>
            <div className="watercard qwater">
              <span className="cups" aria-hidden="true">{Array.from({ length: Math.min(cups, 12) }).map((_, k) => <i key={k} />)}{!cups && <i className="empty" />}</span>
              <span className="grow"><b>Água</b><small>{cups} {cups === 1 ? 'copo' : 'copos'} hoje</small></span>
              <button className="link" onClick={() => (cont ? ui.run(async () => { const u = await A.logWater(cont.ml, cont.id); ui.close(); return u; }, `+1 ${cont.name.toLowerCase()} de água`) : ui.open({ type: 'water' }))}>+1 {cont ? cont.name.toLowerCase() : 'copo'}</button>
            </div>
            <div className="quickgrid">

              <button onClick={() => setMode('meal')}><Ico d="M5 11h14a7 7 0 01-14 0zM12 4v4M8 5v3M16 5v3" c="#D9926E" /><span>Refeição</span></button>
              <button onClick={() => (dose ? ui.run(async () => { const u = await A.logDose(dose); ui.close(); return u; }, `Tomei: ${dose.meds.map((m) => m.name).join(', ')} (${h12(dose.time)})`) : (ui.close(), ui.setTab('mais'), ui.goPage('saude-meds')))}>
                <Ico d="M8 4h8v4H8zM7 8h10v12H7z" c="#B98A63" /><span>{dose ? `Tomei (${h12(dose.time)})` : 'Remédio'}</span>
              </button>
              <button onClick={() => { ui.close(); ui.setTab('mais'); ui.goPage('saude'); }}><Ico d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10" c="#4C7C5F" /><span>Treino</span></button>
              <button className={kind === 'ideia' ? 'on' : ''} onClick={() => { setKind('ideia'); ta.current?.focus(); }}><Ico d="M9 18h6M10 21h4M12 3a6 6 0 00-3 11v2h6v-2a6 6 0 00-3-11z" c="#D8A747" /><span>Ideia</span></button>
              <button className={kind === 'pendencia' ? 'on' : ''} onClick={() => { setKind('pendencia'); ta.current?.focus(); }}><Ico d="M5 6h14M5 12h14M5 18h9" c="#8A7BB0" /><span>Pendência</span></button>
              <button onClick={() => setMode('money')}><Ico d="M12 4v16M8 8h6a3 3 0 010 6H9a3 3 0 000 6h7" c="#C9844A" /><span>Dinheiro</span></button>
              <button onClick={() => { ui.close(); ui.open({ type: 'ajuda' }); }}><Ico d="M12 21a9 9 0 110-18 9 9 0 010 18zM12 8v5M12 16v.5" c="#B9566F" /><span>Preciso de ajuda</span></button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Ico({ d, c }: { d: string; c: string }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
}

/** Refeição em dois toques: escolhe a refeição e marca o que mais costuma comer. */
function MealQuick({ today, onDone }: { today: string; onDone: () => void }) {
  const ui = useUI();
  const hour = new Date().getHours();
  const [meal, setMeal] = useState(hour < 10 ? MEALS[0] : hour < 15 ? MEALS[1] : hour < 18 ? MEALS[2] : MEALS[3]);
  const past = useLiveQuery(() => db.meals.toArray(), [], []);
  const favs = useLiveQuery(() => db.mealFavs.toArray(), [], []);
  const [sel, setSel] = useState<string[]>([]);
  const [other, setOther] = useState('');
  useEffect(() => setSel([]), [meal]);
  const options = useMemo(() => {
    const count = new Map<string, number>();
    for (const m of past.filter((x) => x.meal === meal)) {
      for (const part of String(m.text).split(/,\s*/)) {
        const k = part.trim();
        if (k) count.set(k, (count.get(k) ?? 0) + 1);
      }
    }
    for (const f of favs) if (!f.meal || f.meal === meal) count.set(f.name, (count.get(f.name) ?? 0) + 0.5);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k]) => k);
  }, [past, favs, meal]);
  const toggle = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const items = [...sel, ...other.split(/,\s*/).map((x) => x.trim()).filter(Boolean)];
  void today;
  return (
    <>
      <div className="chips" style={{ marginBottom: 14 }}>
        {MEALS.map((m) => <button key={m} className={`chip${meal === m ? ' on' : ''}`} onClick={() => setMeal(m)}>{m}</button>)}
      </div>
      {options.length > 0 ? (
        <>
          <p className="sub" style={{ marginBottom: 8 }}>O que você costuma comer. Toque em tudo o que comeu:</p>
          <div className="chips pickchips" style={{ marginBottom: 12 }}>
            {options.map((k) => <button key={k} className={`chip${sel.includes(k) ? ' on' : ''}`} aria-pressed={sel.includes(k)} onClick={() => toggle(k)}>{sel.includes(k) ? '✓ ' : ''}{k}</button>)}
          </div>
        </>
      ) : (
        <p className="sub" style={{ marginBottom: 8 }}>Escreva o que comeu. Da próxima vez, aparece aqui para um toque só.</p>
      )}
      <input type="text" placeholder="Outra coisa (separe por vírgula)" value={other} onChange={(e) => setOther(e.target.value)} />
      <button className="btn primary big" style={{ marginTop: 12, width: '100%' }} disabled={!items.length}
        onClick={() => ui.run(async () => { const u = await M.logMeal(meal, items.join(', ')); onDone(); return u; }, `${meal}: ${items.join(', ')}`)}>
        Registrar
      </button>
    </>
  );
}

/** Dinheiro: Gastei | A receber. Valores e descrições já usados aparecem para tocar. */
function MoneyQuick({ today, onDone, start }: { today: string; onDone: () => void; start: 'gastei' | 'receber' }) {
  const [tab, setTab] = useState<'gastei' | 'receber'>(start);
  return (
    <>
      <div className="seg" style={{ marginBottom: 12 }}>
        <button className={tab === 'gastei' ? 'on' : ''} onClick={() => setTab('gastei')}>Gastei</button>
        <button className={tab === 'receber' ? 'on' : ''} onClick={() => setTab('receber')}>A receber</button>
      </div>
      {tab === 'gastei' ? <SpentQuick today={today} onDone={onDone} /> : <DebtQuick today={today} onDone={onDone} />}
    </>
  );
}

export function SpentQuick({ today, onDone }: { today: string; onDone: () => void }) {
  const ui = useUI();
  const all = useLiveQuery(() => db.expenses.toArray(), [], []);
  const freq = new Map<string, number>();
  for (const e of all) freq.set(e.what, (freq.get(e.what) ?? 0) + 1);
  const used = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w]) => w);
  const [what, setWhat] = useState('');
  const [amount, setAmount] = useState('');
  const val = Number(amount.replace(',', '.'));
  return (
    <>
      <NumInput inputMode="decimal" placeholder="Quanto? (R$)" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Valor gasto" />
      {used.length > 0 && <div className="chips" style={{ margin: '10px 0 0' }}>{used.map((w) => <button key={w} className={`chip${what === w ? ' on' : ''}`} onClick={() => setWhat(w)}>{w}</button>)}</div>}
      <input type="text" style={{ marginTop: 8 }} placeholder="Com o quê? (ex.: mercado, uber)" value={what} onChange={(e) => setWhat(e.target.value)} />
      <button className="btn primary big" style={{ marginTop: 12, width: '100%' }} disabled={!val || Number.isNaN(val) || val <= 0}
        onClick={() => ui.run(async () => { const u = await addExpense({ amount: val, what: what || 'Outro', date: today }); onDone(); return u; }, `Gasto anotado: R$ ${val.toFixed(2).replace('.', ',')}`)}>
        Anotar gasto
      </button>
    </>
  );
}

/** A receber: escolhe a pessoa (ou escreve uma nova) e o motivo. */
function DebtQuick({ today, onDone }: { today: string; onDone: () => void }) {
  const ui = useUI();
  const all = useLiveQuery(() => db.debts.toArray(), [], []);
  const people = [...new Set(all.map((d) => d.person))];
  const [person, setPerson] = useState('');
  const [text, setText] = useState('');
  const [amount, setAmount] = useState('');
  const val = amount ? Number(amount.replace(',', '.')) : undefined;
  return (
    <>
      {people.length > 0 && (
        <div className="chips" style={{ marginBottom: 10 }}>
          {people.map((p) => <button key={p} className={`chip${person === p ? ' on' : ''}`} onClick={() => setPerson(p)}>{p}</button>)}
        </div>
      )}
      <input type="text" placeholder="Quem? (ex.: Mãe)" value={person} onChange={(e) => setPerson(e.target.value)} />
      <input type="text" style={{ marginTop: 8 }} placeholder="Motivo (opcional, ex.: livro, mercado)" value={text} onChange={(e) => setText(e.target.value)} />
      <NumInput inputMode="decimal" style={{ marginTop: 8 }} placeholder="Valor em R$ (opcional)" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <button className="btn primary big" style={{ marginTop: 12, width: '100%' }} disabled={!person.trim()}
        onClick={() => ui.run(async () => { const u = await addDebt({ person, text: text || 'Dinheiro', amount: val && !Number.isNaN(val) ? val : undefined, date: today }); onDone(); return u; }, `A receber de ${person.trim()}`)}>
        Anotar
      </button>
    </>
  );
}
