// Financeiro consciente: atualização semanal, metas, renda variável (plantões e procedimentos) e compras conscientes.
// O app não movimenta dinheiro, não integra banco e não proíbe compras: só mostra o impacto.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addDays, longDate, h12 } from '../../../core/dates';
import { billDue, brl, bucketProgress, equivalents, incomeGoal, logValue, monthOf, purchaseImpact, SCENARIO_LABEL, snapshot, type Scenario } from '../../../core/finance';
import type { FinAccount, FinBill, FinBucket, Wish, WorkLog, WorkStatus, WorkType } from '../../../core/types';
import { db } from '../../../db/db';
import * as M from '../../../db/modules';
import { PageHead } from '../../components/PageHead';
import { Sheet } from '../../components/Sheet';
import { usePersistent } from '../../hooks';
import { useUI } from '../../ui';
import { NumInput } from '../../components/NumInput';

const parseMoney = (v: string) => {
  const n = Number(v.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
/** Valor em dinheiro que precisa ser positivo: devolve o erro, ou undefined. */
const moneyErr = (v: string, label = 'O valor') => {
  if (!v.trim()) return undefined;
  if (!/\d/.test(v) || /[a-df-z]/i.test(v.replace(/r\$/i, ''))) return `${label} precisa ser um número, por exemplo 1.250,90.`;
  return parseMoney(v) <= 0 ? `${label} precisa ser maior que zero.` : undefined;
};
const STATUS_LABEL: Record<WorkStatus, string> = { previsto: 'Previsto', confirmado: 'Confirmado', realizado: 'Feito, a receber', recebido: 'Recebido' };
const NEXT: Record<WorkStatus, WorkStatus | undefined> = { previsto: 'confirmado', confirmado: 'realizado', realizado: 'recebido', recebido: undefined };

function useFin(today: string) {
  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const buckets = useLiveQuery(() => db.buckets.toArray(), [], []);
  const bills = useLiveQuery(() => db.bills.toArray(), [], []);
  const logs = useLiveQuery(() => db.workLogs.toArray(), [], []);
  const types = useLiveQuery(() => db.workTypes.toArray(), [], []);
  const wishes = useLiveQuery(() => db.wishes.toArray(), [], []);
  const month = monthOf(today);
  const fm = useLiveQuery(() => db.finMonths.get(month), [month]);
  const snap = snapshot(accounts, buckets, bills, logs, month);
  return { accounts, buckets, bills, logs, types, wishes, month, fm, snap };
}

export function FinancasPage({ today }: { today: string }) {
  const [tab, setTab] = usePersistent<'resumo' | 'renda' | 'metas' | 'compras'>('finTab', 'resumo');
  const fin = useFin(today);
  return (
    <div>
      <PageHead title="Dinheiro" sub="Consciente, uma vez por semana" />
      <div className="seg" style={{ marginBottom: 16 }}>
        {(['resumo', 'renda', 'metas', 'compras'] as const).map((t) => (
          <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ resumo: 'Resumo', renda: 'Renda', metas: 'Metas', compras: 'Compras' }[t]}</button>
        ))}
      </div>
      <MoneyShortcuts today={today} />
      {tab === 'resumo' && <Resumo today={today} fin={fin} />}
      {tab === 'renda' && <Renda today={today} fin={fin} />}
      {tab === 'metas' && <Metas today={today} fin={fin} />}
      {tab === 'compras' && <Compras today={today} fin={fin} />}
    </div>
  );
}

type Fin = ReturnType<typeof useFin>;

// ---------- Resumo ----------
function Resumo({ today, fin }: { today: string; fin: Fin }) {
  const ui = useUI();
  const [review, setReview] = useState(false);
  const [acc, setAcc] = useState<Partial<FinAccount> | null>(null);
  const [bill, setBill] = useState<Partial<FinBill> | null>(null);
  const { snap, accounts, bills, month } = fin;
  const stale = snap.oldestUpdate ? (Date.now() - snap.oldestUpdate) / 86400_000 > 8 : false;
  return (
    <div className="cols">
      <div>
        <div className="card soft">
          <span className="label">Livre de verdade</span>
          <div className="money" style={{ marginTop: 6 }}>{brl(snap.free)}</div>
          <div className="meta" style={{ marginTop: 4 }}>
            {snap.oldestUpdate ? `Saldos atualizados em ${new Date(snap.oldestUpdate).toLocaleDateString('pt-BR')}` : 'Cadastre suas contas para começar.'}
          </div>
          <div style={{ marginTop: 12 }}>
            <div className="kv"><span>Nas contas</span><b>{brl(snap.total)}</b></div>
            <div className="kv"><span>Separado em reservas e metas</span><b>− {brl(snap.reserved)}</b></div>
            <div className="kv"><span>Contas deste mês ainda a pagar</span><b>− {brl(snap.committed)}</b></div>
          </div>
        </div>
        <div className="card" style={{ marginTop: 12 }}>
          <div className="kv"><span>A receber do trabalho já feito</span><b>{brl(snap.toReceive)}</b></div>
          <div className="kv"><span>Previsto/confirmado neste mês</span><b>{brl(snap.forecast)}</b></div>
          <p className="meta" style={{ marginTop: 6 }}>Esses valores não entram no “livre” até serem recebidos.</p>
        </div>
        {stale && <div className="note" style={{ marginTop: 12 }}>Os saldos têm mais de uma semana. A revisão semanal leva uns 10 minutos.</div>}
        <button className="btn primary big" style={{ marginTop: 14 }} onClick={() => setReview(true)}>Fazer a revisão semanal</button>
      </div>
      <div>
        <div className="section"><span className="label">Contas e carteiras</span><button className="link" onClick={() => setAcc({ name: '', balance: 0 })}>+ Adicionar saldo</button></div>
        <div className="list">
          {accounts.map((a) => (
            <button key={a.id} className="li" onClick={() => setAcc(a)}>
              <div className="grow"><div className="ttl">{a.name}</div><div className="meta">atualizado {new Date(a.updatedAt).toLocaleDateString('pt-BR')}</div></div>
              <b className="num">{brl(a.balance)}</b>
            </button>
          ))}
          {!accounts.length && <div className="empty">Ex.: conta corrente, poupança, carteira. Só o saldo, sem extrato.</div>}
        </div>
        <div className="section"><span className="label">Contas</span><button className="link" onClick={() => setBill({ name: '', amount: 0, group: 'essencial' })}>+ Nova conta</button></div>
        <div className="list">
          {bills.filter((b) => b.active).map((b) => {
            const paid = b.paidMonths.includes(month);
            return (
              <div key={b.id} className={`li${paid ? ' done' : ''}`}>
                <button className={`check${paid ? ' on' : ''}`} aria-label={paid ? 'Marcar como não paga' : 'Marcar como paga'} onClick={() => ui.run(() => M.toggleBillPaid(b.id, month), paid ? 'Desmarcada' : 'Paga')} />
                <button className="grow" style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }} onClick={() => setBill(b)}>
                  <div className="ttl">{b.name}</div>
                  <div className="meta">{b.group === 'essencial' ? 'Essencial' : 'Conforto'}{billDue(b, month).note ? ` · ${billDue(b, month).note}` : ''}{b.dueDay ? ` · dia ${b.dueDay}` : ''}</div>
                </button>
                <b className="num">{billDue(b, month).amount ? brl(billDue(b, month).amount) : '—'}</b>
              </div>
            );
          })}
          {!bills.length && <div className="empty">Aluguel, plano de saúde, assinaturas, compras parceladas. “Conforto” = autocuidado, lazer e extras.</div>}
        </div>
      </div>
      {acc && <AccountSheet a={acc} onClose={() => setAcc(null)} />}
      {bill && <BillSheet b={bill} onClose={() => setBill(null)} />}
      {review && <WeeklyReview today={today} fin={fin} onClose={() => setReview(false)} />}
    </div>
  );
}

function AccountSheet({ a, onClose }: { a: Partial<FinAccount>; onClose: () => void }) {
  const ui = useUI();
  const [name, setName] = useState(a.name ?? '');
  const [bal, setBal] = useState(a.balance !== undefined && a.id ? String(a.balance) : '');
  return (
    <Sheet onClose={onClose} title={a.id ? 'Conta' : 'Nova conta'}>
      <div className="stack">
        <input type="text" placeholder="Nome (ex.: Conta corrente)" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="field"><span>Saldo atual</span><input type="text" inputMode="decimal" placeholder="0,00" value={bal} onChange={(e) => setBal(e.target.value)} /></label>
        <button className="btn primary" disabled={!name.trim()} onClick={() => ui.run(async () => {
          const value = parseMoney(bal);
          if (a.id) { await db.accounts.update(a.id, { name: name.trim() }); const u = await M.updateBalance(a.id, value); onClose(); return u; }
          const r = await M.put('accounts', { name: name.trim(), balance: value, updatedAt: Date.now(), history: [{ ts: Date.now(), value }] } as FinAccount);
          onClose(); return r.undo;
        }, 'Saldo salvo')}>Salvar</button>
        {a.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const u = await M.remove('accounts', a.id!); onClose(); return u; }, 'Conta apagada')}>Apagar conta</button>}
      </div>
    </Sheet>
  );
}

function BillSheet({ b, onClose }: { b: Partial<FinBill>; onClose: () => void }) {
  const ui = useUI();
  const thisMonth = new Date().toISOString().slice(0, 7);
  const [f, setF] = useState({
    name: b.name ?? '',
    freq: b.freq ?? 'mensal',
    amount: b.id ? String(b.freq === 'anual' ? b.yearTotal ?? (b.amount ?? 0) * 12 : b.amount) : '',
    yearBy: b.chargeMonth ? 'uma' : 'todo',
    chargeMonth: b.chargeMonth ? String(b.chargeMonth) : String(new Date().getMonth() + 1),
    installments: b.installments ? String(b.installments) : '',
    firstMonth: b.firstMonth ?? thisMonth,
    group: b.group ?? 'essencial',
    dueDay: b.dueDay ? String(b.dueDay) : '',
  });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const nInst = Number(f.installments);
  const dayBad = !!f.dueDay && (Number(f.dueDay) < 1 || Number(f.dueDay) > 31);
  const instBad = f.freq === 'parcelada' && (!nInst || nInst < 2 || nInst > 120);
  const err = moneyErr(f.amount) ?? (dayBad ? 'O dia precisa ser de 1 a 31.' : undefined);
  const value = f.amount.trim() && !moneyErr(f.amount) ? parseMoney(f.amount) : 0;
  const preview = f.freq === 'anual' && value ? (f.yearBy === 'todo' ? `${brl(value / 12)} por mês` : `${brl(value)} em ${MONTHS[Number(f.chargeMonth) - 1]}`) : f.freq === 'parcelada' && value && nInst ? `${nInst}× de ${brl(value)} = ${brl(value * nInst)}` : '';
  return (
    <Sheet onClose={onClose} title={b.id ? 'Conta' : 'Nova conta'}>
      <div className="stack">
        <input type="text" placeholder="Nome (ex.: Aluguel, plano de saúde)" value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <div className="seg">
          {(['mensal', 'anual', 'parcelada'] as const).map((k) => <button key={k} className={f.freq === k ? 'on' : ''} onClick={() => set({ freq: k })}>{k === 'mensal' ? 'Todo mês' : k === 'anual' ? 'Por ano' : 'Parcelada'}</button>)}
        </div>
        <div className="grid2">
          <label className="field"><span>{f.freq === 'anual' ? 'Valor do ano' : f.freq === 'parcelada' ? 'Valor da parcela' : 'Valor por mês'}</span><NumInput inputMode="decimal" className={moneyErr(f.amount) ? 'invalid' : ''} value={f.amount} onChange={(e) => set({ amount: e.target.value })} /></label>
          {f.freq === 'parcelada'
            ? <label className="field"><span>Quantas parcelas</span><NumInput min={2} max={120} className={f.installments && instBad ? 'invalid' : ''} value={f.installments} onChange={(e) => set({ installments: e.target.value })} /></label>
            : <label className="field"><span>Dia (opcional)</span><NumInput min={1} max={31} value={f.dueDay} onChange={(e) => set({ dueDay: e.target.value })} /></label>}
        </div>
        {f.freq === 'anual' && (
          <div className="seg">
            <button className={f.yearBy === 'todo' ? 'on' : ''} onClick={() => set({ yearBy: 'todo' })}>Pago todo mês</button>
            <button className={f.yearBy === 'uma' ? 'on' : ''} onClick={() => set({ yearBy: 'uma' })}>Uma vez no ano</button>
          </div>
        )}
        {f.freq === 'anual' && f.yearBy === 'uma' && (
          <div className="chips">{MONTHS.map((m, i) => <button key={m} className={`chip${Number(f.chargeMonth) === i + 1 ? ' on' : ''}`} onClick={() => set({ chargeMonth: String(i + 1) })}>{m}</button>)}</div>
        )}
        {f.freq === 'parcelada' && (
          <label className="field"><span>Primeira parcela</span><input type="month" value={f.firstMonth} onChange={(e) => set({ firstMonth: e.target.value || thisMonth })} /></label>
        )}
        {preview && <p className="meta" style={{ margin: 0 }}>{preview}</p>}
        <div className="seg">
          <button className={f.group === 'essencial' ? 'on' : ''} onClick={() => set({ group: 'essencial' })}>Essencial</button>
          <button className={f.group === 'conforto' ? 'on' : ''} onClick={() => set({ group: 'conforto' })}>Conforto</button>
        </div>
        {err && <p className="err">{err}</p>}
        <button className="btn primary" disabled={!f.name.trim() || !f.amount.trim() || !!err || instBad} onClick={() => ui.run(async () => {
          const base = { ...(b as FinBill), name: f.name.trim(), group: f.group, dueDay: f.dueDay ? Number(f.dueDay) : undefined, paidMonths: b.paidMonths ?? [], active: true, freq: f.freq };
          const r = await M.put('bills', f.freq === 'anual'
            ? { ...base, yearTotal: value, amount: Math.round((value / 12) * 100) / 100, chargeMonth: f.yearBy === 'uma' ? Number(f.chargeMonth) : undefined, installments: undefined, firstMonth: undefined }
            : f.freq === 'parcelada'
              ? { ...base, amount: value, installments: nInst, firstMonth: f.firstMonth, yearTotal: undefined, chargeMonth: undefined }
              : { ...base, amount: value, yearTotal: undefined, chargeMonth: undefined, installments: undefined, firstMonth: undefined });
          onClose(); return r.undo;
        }, 'Conta salva')}>Salvar</button>
        {b.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const u = await M.remove('bills', b.id!); onClose(); return u; }, 'Conta apagada')}>Apagar</button>}
      </div>
    </Sheet>
  );
}

/** Revisão semanal guiada: poucos passos, tudo pré-preenchido. */
function WeeklyReview({ today, fin, onClose }: { today: string; fin: Fin; onClose: () => void }) {
  const ui = useUI();
  const [step, setStep] = useState(0);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(fin.accounts.map((a) => [a.id, String(a.balance)])));
  const toReceive = fin.logs.filter((l) => l.status === 'realizado');
  const waiting = fin.wishes.filter((w) => w.decision === 'pensando' || w.decision === 'espera');
  const steps = ['Saldos', 'Contas do mês', 'Recebimentos', 'Metas', 'Resultado'];
  const next = () => setStep(Math.min(steps.length - 1, step + 1));
  return (
    <Sheet onClose={onClose} title={`Revisão semanal · ${step + 1}/${steps.length}`}>
      <span className="label">{steps[step]}</span>
      <div className="stack" style={{ marginTop: 10 }}>
        {step === 0 && (
          <>
            {fin.accounts.map((a) => (
              <label key={a.id} className="field"><span>{a.name}</span><input type="text" inputMode="decimal" value={vals[a.id] ?? ''} onChange={(e) => setVals({ ...vals, [a.id]: e.target.value })} /></label>
            ))}
            {!fin.accounts.length && <p className="meta">Nenhuma conta cadastrada ainda. Você pode cadastrar no Resumo.</p>}
            <button className="btn primary" onClick={() => ui.run(async () => { for (const a of fin.accounts) if (vals[a.id] !== undefined && parseMoney(vals[a.id]) !== a.balance) await M.updateBalance(a.id, parseMoney(vals[a.id])); next(); })}>Salvar e seguir</button>
          </>
        )}
        {step === 1 && (
          <>
            <div className="list">
              {fin.bills.filter((b) => b.active).map((b) => {
                const paid = b.paidMonths.includes(fin.month);
                return (
                  <button key={b.id} className={`li${paid ? ' done' : ''}`} onClick={() => ui.run(() => M.toggleBillPaid(b.id, fin.month))}>
                    <span className={`check${paid ? ' on' : ''}`} /><span className="grow ttl">{b.name}</span><b className="num">{brl(billDue(b, today.slice(0, 7)).amount)}</b>
                  </button>
                );
              })}
              {!fin.bills.length && <div className="empty">Nenhuma conta do mês cadastrada.</div>}
            </div>
            <button className="btn primary" onClick={next}>Seguir</button>
          </>
        )}
        {step === 2 && (
          <>
            <p className="meta">Trabalho feito ainda não pago. Marque o que caiu na conta.</p>
            <div className="list">
              {toReceive.map((l) => (
                <div key={l.id} className="li">
                  <div className="grow"><div className="ttl">{l.qty}× {l.name}</div><div className="meta">{longDate(l.date)}</div></div>
                  <b className="num">{brl(logValue(l))}</b>
                  <button className="btn small" onClick={() => ui.run(() => M.setWorkStatus(l.id, 'recebido', today), 'Recebido')}>Recebi</button>
                </div>
              ))}
              {!toReceive.length && <div className="empty">Nada a receber.</div>}
            </div>
            <button className="btn primary" onClick={next}>Seguir</button>
          </>
        )}
        {step === 3 && (
          <>
            <p className="meta">Livre agora: <b>{brl(fin.snap.free)}</b>. Quer separar algo para uma meta?</p>
            {fin.buckets.map((b) => <BucketMove key={b.id} b={b} />)}
            {!fin.buckets.length && <p className="meta">Sem metas cadastradas. Você pode criar na aba Metas.</p>}
            {waiting.length > 0 && <p className="meta">Compras em espera: {waiting.map((w) => w.title).join(', ')}.</p>}
            <button className="btn primary" onClick={next}>Ver resultado</button>
          </>
        )}
        {step === 4 && (
          <>
            <IncomeGoalCard fin={fin} />
            <button className="btn primary" onClick={() => ui.run(async () => { const m = (await db.finMonths.get(fin.month)) ?? { month: fin.month }; await db.finMonths.put({ ...m, lastReview: Date.now() }); onClose(); }, 'Revisão concluída')}>Concluir revisão</button>
          </>
        )}
        {step > 0 && <button className="btn ghost" onClick={() => setStep(step - 1)}>Voltar</button>}
      </div>
    </Sheet>
  );
}

function BucketMove({ b }: { b: FinBucket }) {
  const ui = useUI();
  const [v, setV] = useState('');
  return (
    <div className="card">
      <div className="row"><div className="grow ttl">{b.name}</div><b className="num">{brl(b.reserved)}</b></div>
      <div className="row" style={{ marginTop: 8 }}>
        <input type="text" inputMode="decimal" placeholder="Valor" value={v} onChange={(e) => setV(e.target.value)} />
        <button className="btn" disabled={!v} onClick={() => ui.run(async () => { const u = await M.moveToBucket(b.id, parseMoney(v)); setV(''); return u; }, 'Separado')}>Separar</button>
        <button className="btn" disabled={!v} onClick={() => ui.run(async () => { const u = await M.moveToBucket(b.id, -parseMoney(v)); setV(''); return u; }, 'Retirado')}>Retirar</button>
      </div>
    </div>
  );
}

// ---------- Renda ----------
function IncomeGoalCard({ fin }: { fin: Fin }) {
  const ui = useUI();
  const [scenario, setScenario] = usePersistent<Scenario>('finScenario', 'confortavel');
  const [sf, setSf] = useState<string>(fin.fm?.startFree !== undefined ? String(fin.fm.startFree) : '');
  const startFree = fin.fm?.startFree ?? 0;
  const g = incomeGoal(scenario, fin.bills, fin.buckets, fin.logs, fin.month, startFree);
  const types = fin.types.filter((t) => !t.archived);
  return (
    <div className="card">
      <span className="label">Quanto preciso ganhar este mês</span>
      <div className="seg" style={{ margin: '10px 0' }}>
        {(['essencial', 'confortavel', 'objetivos'] as const).map((s) => <button key={s} className={scenario === s ? 'on' : ''} onClick={() => setScenario(s)}>{SCENARIO_LABEL[s]}</button>)}
      </div>
      <div className="kv"><span>O mês pede ({SCENARIO_LABEL[scenario].toLowerCase()})</span><b>{brl(g.needs)}</b></div>
      <div className="kv"><span>Livre no início do mês</span><b>− {brl(startFree)}</b></div>
      <div className="kv"><span>Meta de renda líquida</span><b>{brl(g.goal)}</b></div>
      <div className="kv"><span>Já recebido no mês</span><b>− {brl(g.received)}</b></div>
      <div className="kv"><span><b>Ainda falta</b></span><b>{brl(g.missing)}</b></div>
      {g.pending > 0 && <p className="meta" style={{ marginTop: 6 }}>Em andamento (feito a receber + confirmado): {brl(g.pending)}. Mostrado à parte: ainda não é dinheiro.</p>}
      <div className="row" style={{ marginTop: 10 }}>
        <input type="text" inputMode="decimal" placeholder="Livre no início do mês" value={sf} onChange={(e) => setSf(e.target.value)} />
        <button className="btn" onClick={() => ui.run(async () => { await M.setStartFree(fin.month, parseMoney(sf)); }, 'Salvo')}>Salvar</button>
      </div>
      {g.missing > 0 && types.length > 0 && (
        <>
          <div className="label" style={{ marginTop: 14 }}>Equivale a (estimativa, não obrigação)</div>
          {equivalents(g.missing, types).map((e) => (
            <div key={e.type.id} className="kv"><span>{e.type.name}</span><b>{e.count}×{e.hours ? ` · ${e.hours} h` : ''}</b></div>
          ))}
          <Simulator missing={g.missing} types={types} />
          <p className="meta" style={{ marginTop: 6 }}>O objetivo não é trabalhar o máximo: é saber quanto basta e quando dá para preservar seu tempo de descanso, estudo e cuidado.</p>
        </>
      )}
    </div>
  );
}

function Simulator({ missing, types }: { missing: number; types: WorkType[] }) {
  const [q, setQ] = useState<Record<string, number>>({});
  const total = types.reduce((s, t) => s + (q[t.id] ?? 0) * t.net, 0);
  const hours = types.reduce((s, t) => s + (q[t.id] ?? 0) * (t.hours ?? 0), 0);
  return (
    <div className="soft" style={{ marginTop: 12 }}>
      <b>Simular uma combinação</b>
      {types.map((t) => (
        <div key={t.id} className="row" style={{ marginTop: 8 }}>
          <span className="grow">{t.name}</span>
          <div className="stepper">
            <button onClick={() => setQ({ ...q, [t.id]: Math.max(0, (q[t.id] ?? 0) - 1) })}>−</button>
            <span>{q[t.id] ?? 0}</span>
            <button onClick={() => setQ({ ...q, [t.id]: (q[t.id] ?? 0) + 1 })}>+</button>
          </div>
        </div>
      ))}
      <div className="kv" style={{ marginTop: 8 }}><span>Total líquido</span><b>{brl(total)}</b></div>
      {hours > 0 && <div className="kv"><span>Horas de trabalho</span><b>{hours} h</b></div>}
      <div className="kv"><span>{total >= missing ? 'Sobra' : 'Ainda faltaria'}</span><b>{brl(Math.abs(missing - total))}</b></div>
      {hours > 60 && <p className="meta">São muitas horas no mês. Confira se sobra tempo para dormir, estudar e se cuidar.</p>}
    </div>
  );
}

function Renda({ today, fin }: { today: string; fin: Fin }) {
  const [typeEdit, setTypeEdit] = useState<Partial<WorkType> | null>(null);
  const [logFor, setLogFor] = useState<WorkType | null>(null);
  const [show, setShow] = useState<'aberto' | 'recebido'>('aberto');
  const types = fin.types.filter((t) => !t.archived);
  const logs = [...fin.logs].sort((a, b) => b.date.localeCompare(a.date)).filter((l) => (show === 'recebido' ? l.status === 'recebido' : l.status !== 'recebido'));
  return (
    <div className="cols">
      <div>
        <div className="section" style={{ marginTop: 0 }}><span className="label">Registrar trabalho</span><button className="link" onClick={() => setTypeEdit({ kind: 'plantao' })}>+ Tipo</button></div>
        <div className="grid2">
          {types.map((t) => (
            <button key={t.id} className="area" onClick={() => setLogFor(t)}>
              <b>{t.name}</b>
              <span>{brl(t.net)} líquido{t.hours ? ` · ${t.hours} h` : ''}</span>
            </button>
          ))}
        </div>
        {!types.length && <div className="empty">Cadastre uma vez cada tipo de plantão ou procedimento, com o valor líquido habitual. Depois é só tocar.</div>}
        {types.length > 0 && <button className="link" onClick={() => setTypeEdit(types[0])} style={{ marginTop: 6 }}>Editar tipos e valores</button>}
        <div style={{ marginTop: 16 }}><IncomeGoalCard fin={fin} /></div>
      </div>
      <div>
        <div className="section"><span className="label">Registros</span>
          <div className="seg" style={{ width: 200 }}>
            <button className={show === 'aberto' ? 'on' : ''} onClick={() => setShow('aberto')}>Em aberto</button>
            <button className={show === 'recebido' ? 'on' : ''} onClick={() => setShow('recebido')}>Recebidos</button>
          </div>
        </div>
        <div className="list">
          {logs.map((l) => <WorkRow key={l.id} l={l} today={today} />)}
          {!logs.length && <div className="empty">Nada aqui.</div>}
        </div>
      </div>
      {typeEdit && <TypeSheet t={typeEdit} all={fin.types} onClose={() => setTypeEdit(null)} />}
      {logFor && <LogSheet t={logFor} today={today} onClose={() => setLogFor(null)} />}
    </div>
  );
}

function WorkRow({ l, today }: { l: WorkLog; today: string }) {
  const ui = useUI();
  const next = NEXT[l.status];
  return (
    <div className="li">
      <div className="grow">
        <div className="ttl">{l.qty}× {l.name}</div>
        <div className="meta">{longDate(l.date)}{l.start ? ` · ${h12(l.start)}` : ''} · {STATUS_LABEL[l.status]}</div>
      </div>
      <b className="num">{brl(logValue(l))}</b>
      {next && <button className="btn small" onClick={() => ui.run(() => M.setWorkStatus(l.id, next, today), STATUS_LABEL[next])}>{next === 'confirmado' ? 'Confirmar' : next === 'realizado' ? 'Fiz' : 'Recebi'}</button>}
      <button className="link" aria-label="Apagar registro" onClick={() => ui.run(() => M.deleteWork(l.id), 'Registro apagado')}>✕</button>
    </div>
  );
}

function TypeSheet({ t, all, onClose }: { t: Partial<WorkType>; all: WorkType[]; onClose: () => void }) {
  const ui = useUI();
  const [cur, setCur] = useState<Partial<WorkType>>(t);
  const [net, setNet] = useState(t.net ? String(t.net) : '');
  return (
    <Sheet onClose={onClose} title="Tipos de trabalho">
      <div className="chips scroll" style={{ marginBottom: 10 }}>
        {all.filter((x) => !x.archived).map((x) => <button key={x.id} className={`chip${cur.id === x.id ? ' on' : ''}`} onClick={() => { setCur(x); setNet(String(x.net)); }}>{x.name}</button>)}
        <button className={`chip${!cur.id ? ' on' : ''}`} onClick={() => { setCur({ kind: 'plantao' }); setNet(''); }}>+ Novo</button>
      </div>
      <div className="stack">
        <input type="text" placeholder="Nome (ex.: Plantão 12 h)" value={cur.name ?? ''} onChange={(e) => setCur({ ...cur, name: e.target.value })} />
        <div className="seg">
          {(['plantao', 'procedimento', 'outro'] as const).map((k) => <button key={k} className={cur.kind === k ? 'on' : ''} onClick={() => setCur({ ...cur, kind: k })}>{{ plantao: 'Plantão', procedimento: 'Procedimento', outro: 'Outro' }[k]}</button>)}
        </div>
        <div className="grid2">
          <label className="field"><span>Valor líquido habitual</span><input type="text" inputMode="decimal" className={moneyErr(net) ? 'invalid' : ''} value={net} onChange={(e) => setNet(e.target.value)} /></label>
          <label className="field"><span>Valor bruto (opcional)</span><input type="text" inputMode="decimal" value={cur.gross ?? ''} onChange={(e) => setCur({ ...cur, gross: e.target.value ? parseMoney(e.target.value) : undefined })} /></label>
          <label className="field"><span>Duração (horas)</span><NumInput inputMode="decimal" value={cur.hours ?? ''} onChange={(e) => setCur({ ...cur, hours: e.target.value ? Number(e.target.value) : undefined })} /></label>
          <label className="field"><span>Local (opcional)</span><input type="text" value={cur.place ?? ''} onChange={(e) => setCur({ ...cur, place: e.target.value })} /></label>
        </div>
        {moneyErr(net) && <p className="err">{moneyErr(net)}</p>}
        <p className="meta">Mudar o valor habitual não altera registros antigos: cada registro guarda o valor do dia.</p>
        <button className="btn primary" disabled={!cur.name?.trim() || !net || !!moneyErr(net)} onClick={() => ui.run(async () => { const r = await M.put('workTypes', { ...cur, name: cur.name!.trim(), net: parseMoney(net) } as WorkType); onClose(); return r.undo; }, 'Tipo salvo')}>Salvar</button>
        {cur.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const r = await M.put('workTypes', { ...(cur as WorkType), archived: true }); onClose(); return r.undo; }, 'Tipo arquivado (histórico mantido)')}>Arquivar tipo</button>}
      </div>
    </Sheet>
  );
}

function LogSheet({ t, today, onClose }: { t: WorkType; today: string; onClose: () => void }) {
  const ui = useUI();
  const [qty, setQty] = useState(1);
  const [date, setDate] = useState(today);
  const [status, setStatus] = useState<WorkStatus>(t.kind === 'plantao' ? 'confirmado' : 'realizado');
  const [start, setStart] = useState('07:00');
  return (
    <Sheet onClose={onClose} title={t.name}>
      <div className="stack">
        <div className="row">
          <span className="grow">Quantidade</span>
          <div className="stepper"><button onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span>{qty}</span><button onClick={() => setQty(qty + 1)}>+</button></div>
        </div>
        <div className="chips">
          {[[today, 'Hoje'], [addDays(today, -1), 'Ontem'], [addDays(today, 1), 'Amanhã']].map(([d, l]) => <button key={d} className={`chip${date === d ? ' on' : ''}`} onClick={() => setDate(d)}>{l}</button>)}
        </div>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <div className="chips">
          {(['previsto', 'confirmado', 'realizado', 'recebido'] as const).map((s) => <button key={s} className={`chip${status === s ? ' on' : ''}`} onClick={() => setStatus(s)}>{STATUS_LABEL[s]}</button>)}
        </div>
        {t.kind === 'plantao' && (status === 'previsto' || status === 'confirmado') && (
          <label className="field"><span>Início (entra na agenda, uma vez só)</span><input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        )}
        <div className="soft">Total: <b>{brl(qty * t.net)}</b> líquido</div>
        <button className="btn primary big" onClick={() => ui.run(async () => { const u = await M.logWork(t, { date, qty, status, start: t.kind === 'plantao' ? start : undefined }); onClose(); return u; }, 'Registrado')}>Registrar</button>
      </div>
    </Sheet>
  );
}

// ---------- Metas e reservas ----------
function Metas({ today, fin }: { today: string; fin: Fin }) {
  const [edit, setEdit] = useState<Partial<FinBucket> | null>(null);
  return (
    <div>
      <div className="section" style={{ marginTop: 0 }}><span className="label">Reservas e metas</span><button className="link" onClick={() => setEdit({ kind: 'meta' })}>+ Nova</button></div>
      <div className="stack">
        {fin.buckets.map((b) => {
          const p = bucketProgress(b, today);
          return (
            <button key={b.id} className="card tap" onClick={() => setEdit(b)}>
              <div className="row"><div className="grow"><div className="ttl">{b.name}</div><div className="meta">{b.kind === 'reserva' ? 'Reserva' : 'Meta'}{b.deadline ? ` · até ${new Date(b.deadline + 'T12:00').toLocaleDateString('pt-BR')}` : ''}</div></div><b className="num">{brl(b.reserved)}</b></div>
              {p.pct !== undefined && <div className="progress"><div style={{ width: `${p.pct * 100}%` }} /></div>}
              {p.remaining !== undefined && <div className="meta">Faltam {brl(p.remaining)}{p.perMonth ? ` · ${brl(p.perMonth)}/mês até o prazo` : ''}</div>}
              {b.why && <div className="meta" style={{ fontStyle: 'italic', marginTop: 4 }}>“{b.why}”</div>}
            </button>
          );
        })}
        {!fin.buckets.length && <div className="empty">Ex.: reserva de emergência, estudos, viagem. Lembrar por que você guarda ajuda a decidir.</div>}
      </div>
      {edit && <BucketSheet b={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function BucketSheet({ b, onClose }: { b: Partial<FinBucket>; onClose: () => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<FinBucket>>(b);
  const [target, setTarget] = useState(b.target ? String(b.target) : '');
  const [monthly, setMonthly] = useState(b.monthly ? String(b.monthly) : '');
  return (
    <Sheet onClose={onClose} title={b.id ? b.name ?? 'Meta' : 'Nova reserva ou meta'}>
      <div className="stack">
        {b.id && <BucketMove b={b as FinBucket} />}
        <input type="text" placeholder="Nome (ex.: Viagem)" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <div className="seg">
          <button className={f.kind === 'meta' ? 'on' : ''} onClick={() => setF({ ...f, kind: 'meta' })}>Meta</button>
          <button className={f.kind === 'reserva' ? 'on' : ''} onClick={() => setF({ ...f, kind: 'reserva' })}>Reserva</button>
        </div>
        <div className="grid2">
          <label className="field"><span>Valor desejado</span><input type="text" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
          <label className="field"><span>Prazo (opcional)</span><input type="date" value={f.deadline ?? ''} onChange={(e) => setF({ ...f, deadline: e.target.value || undefined })} /></label>
          <label className="field"><span>Quero guardar por mês</span><input type="text" inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></label>
          <label className="field"><span>Prioridade</span>
            <select value={f.priority ?? 2} onChange={(e) => setF({ ...f, priority: Number(e.target.value) as 1 | 2 | 3 })}><option value={1}>Alta</option><option value={2}>Média</option><option value={3}>Baixa</option></select>
          </label>
        </div>
        <input type="text" placeholder="Por que estou guardando?" value={f.why ?? ''} onChange={(e) => setF({ ...f, why: e.target.value })} />
        <button className="btn primary" disabled={!f.name?.trim()} onClick={() => ui.run(async () => {
          const r = await M.put('buckets', { reserved: 0, history: [], ...f, name: f.name!.trim(), kind: f.kind ?? 'meta', target: target ? parseMoney(target) : undefined, monthly: monthly ? parseMoney(monthly) : undefined } as FinBucket);
          onClose(); return r.undo;
        }, 'Salvo')}>Salvar</button>
        {b.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const u = await M.remove('buckets', b.id!); onClose(); return u; }, 'Apagada')}>Apagar</button>}
      </div>
    </Sheet>
  );
}

// ---------- Compras conscientes ----------
const WISH_KIND: Record<Wish['kind'], string> = { reposicao: 'Reposição', necessidade: 'Necessidade', desejo: 'Desejo', planejada: 'Compra planejada' };

function Compras({ today, fin }: { today: string; fin: Fin }) {
  const [edit, setEdit] = useState<Partial<Wish> | null>(null);
  const open = fin.wishes.filter((w) => w.decision === 'pensando' || w.decision === 'espera' || w.decision === 'comprar');
  const closed = fin.wishes.filter((w) => w.decision === 'comprei' || w.decision === 'desisti');
  return (
    <div>
      <button className="btn primary big" onClick={() => setEdit({ kind: 'desejo', decision: 'pensando' })}>Quero comprar algo</button>
      <div className="section"><span className="label">Pensando</span></div>
      <div className="list">
        {open.map((w) => (
          <button key={w.id} className="li" onClick={() => setEdit(w)}>
            <div className="grow"><div className="ttl">{w.title}</div><div className="meta">{WISH_KIND[w.kind]}{w.waitUntil ? ` · esperar até ${new Date(w.waitUntil + 'T12:00').toLocaleDateString('pt-BR')}` : ''}</div></div>
            <b className="num">{brl(w.value)}</b>
          </button>
        ))}
        {!open.length && <div className="empty">Registre aqui antes de comprar. O app mostra o impacto, sem proibir.</div>}
      </div>
      {closed.length > 0 && (
        <>
          <div className="section"><span className="label">Decididas</span></div>
          <div className="list">
            {closed.map((w) => (
              <button key={w.id} className="li done" onClick={() => setEdit(w)}>
                <div className="grow ttl">{w.title}</div><span className="tag">{w.decision === 'comprei' ? 'Comprei' : 'Desisti'}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {edit && <WishSheet w={edit} today={today} fin={fin} onClose={() => setEdit(null)} />}
    </div>
  );
}

function WishSheet({ w, today, fin, onClose }: { w: Partial<Wish>; today: string; fin: Fin; onClose: () => void }) {
  const ui = useUI();
  const [f, setF] = useState<Partial<Wish>>(w);
  const [val, setVal] = useState(w.value ? String(w.value) : '');
  const vErr = moneyErr(val);
  const value = vErr ? 0 : parseMoney(val);
  const imp = purchaseImpact(value, fin.snap, fin.buckets);
  const eq = equivalents(value, fin.types);
  const save = async (patch: Partial<Wish>, msg: string) =>
    ui.run(async () => {
      const r = await M.put('wishes', { createdAt: Date.now(), decision: 'pensando', ...f, ...patch, title: (f.title ?? '').trim(), value } as Wish);
      onClose();
      return r.undo;
    }, msg);
  return (
    <Sheet onClose={onClose} title={w.id ? w.title ?? 'Compra' : 'Quero comprar'}>
      <div className="stack">
        <input type="text" placeholder="O quê?" value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <label className="field"><span>Valor</span><input type="text" inputMode="decimal" className={vErr ? 'invalid' : ''} placeholder="R$" value={val} onChange={(e) => setVal(e.target.value)} /></label>
        {vErr && <p className="err">{vErr}</p>}
        <div className="chips">
          {(Object.keys(WISH_KIND) as Wish['kind'][]).map((k) => <button key={k} className={`chip${f.kind === k ? ' on' : ''}`} onClick={() => setF({ ...f, kind: k })}>{WISH_KIND[k]}</button>)}
        </div>
        <input type="text" placeholder="Motivo (opcional)" value={f.reason ?? ''} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        <label className="row meta"><input type="checkbox" checked={!!f.similar} onChange={(e) => setF({ ...f, similar: e.target.checked })} /> Já tenho algo parecido</label>
        {value > 0 && (
          <div className="card">
            <span className="label">Impacto</span>
            <div className="kv"><span>Livre hoje</span><b>{brl(fin.snap.free)}</b></div>
            <div className="kv"><span>Livre depois da compra</span><b>{brl(imp.freeAfter)}</b></div>
            {imp.shortfall > 0 && (
              <>
                <div className="kv"><span>Faltaria do dinheiro livre</span><b>{brl(imp.shortfall)}</b></div>
                {imp.goalsAtRisk.length > 0 && <p className="note" style={{ marginTop: 8 }}>Para pagar sem renda extra, sairia de: {imp.goalsAtRisk.map((g) => `${g.name}${g.why ? ` (“${g.why}”)` : ''}`).join(', ')}. Ou seria preciso ganhar {brl(imp.shortfall)} a mais.</p>}
              </>
            )}
            {eq.length > 0 && <p className="meta" style={{ marginTop: 8 }}>Equivale a {eq.map((e) => `${e.count}× ${e.type.name}`).join(' ou ')}.</p>}
            {!fin.accounts.length && <p className="meta">Cadastre seus saldos no Resumo para ver o impacto real.</p>}
          </div>
        )}
        <div className="grid2">
          <button className="btn" disabled={!f.title?.trim() || !(value > 0)} onClick={() => save({ decision: 'espera', waitUntil: addDays(today, 7) }, 'Em espera por 7 dias')}>Esperar 7 dias</button>
          <button className="btn" disabled={!f.title?.trim() || !(value > 0)} onClick={() => save({ decision: 'pensando' }, 'Guardado')}>Só guardar</button>
          <button className="btn primary" disabled={!f.title?.trim() || !(value > 0)} onClick={() => save({ decision: 'comprei' }, 'Registrado: comprei')}>Comprei</button>
          <button className="btn" disabled={!f.title?.trim()} onClick={() => save({ decision: 'desisti' }, 'Desisti, sem culpa')}>Desisti</button>
        </div>
        <p className="meta">A decisão é sua. Registrar “comprei” não mexe nos saldos: atualize-os na revisão semanal.</p>
        {w.id && <button className="btn ghost danger" onClick={() => ui.run(async () => { const u = await M.remove('wishes', w.id!); onClose(); return u; }, 'Apagado')}>Apagar</button>}
      </div>
    </Sheet>
  );
}

/** Atalhos do dia a dia no topo do Dinheiro: gasto rápido, gastos do mês e quem te deve. */
function MoneyShortcuts({ today }: { today: string }) {
  const ui = useUI();
  const debts = useLiveQuery(() => db.debts.toArray(), [], []);
  const spent = useLiveQuery(() => db.expenses.where('date').startsWith(today.slice(0, 7)).toArray(), [today], []);
  const owed = debts.filter((d) => !d.paid);
  const owedSum = owed.reduce((n, d) => n + (d.amount ?? 0), 0);
  const people = new Set(owed.map((d) => d.person)).size;
  return (
    <div className="moneyshort">
      <button className="card tap" onClick={() => ui.open({ type: 'capture', money: true })}>
        <span className="label">Anotar</span><b>Um gasto ou quem te deve</b>
      </button>
      <button className="card tap" onClick={() => ui.goPage('gastos')}>
        <span className="label">Gastos do mês</span><b>{brl(spent.reduce((n, e) => n + e.amount, 0))}</b>
      </button>
      <button className="card tap" onClick={() => ui.goPage('devendo')}>
        <span className="label">A receber de pessoas</span><b>{owed.length ? `${owedSum ? brl(owedSum) : owed.length + ' em aberto'}${people ? ` · ${people} ${people === 1 ? 'pessoa' : 'pessoas'}` : ''}` : 'Nada agora'}</b>
      </button>
    </div>
  );
}
