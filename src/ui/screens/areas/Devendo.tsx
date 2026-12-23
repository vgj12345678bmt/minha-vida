// A receber: uma lista por pessoa, somando o que cada uma deve.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { brl } from '../../../core/finance';
import { addDebt, deleteDebt, setPaid } from '../../../db/debts';
import { deleteExpense } from '../../../db/expenses';
import { db } from '../../../db/db';
import { IconCheck } from '../../icons';
import { PageHead } from '../../components/PageHead';
import { useUI } from '../../ui';
import { NumInput } from '../../components/NumInput';

export function DevendoPage({ today }: { today: string }) {
  const ui = useUI();
  const all = useLiveQuery(() => db.debts.toArray(), [], []);
  const [showPaid, setShowPaid] = useState(false);
  const [person, setPerson] = useState('');
  const [text, setText] = useState('');
  const [amount, setAmount] = useState('');
  const open = all.filter((d) => !d.paid);
  const people = [...new Set(all.map((d) => d.person))];
  const byPerson = people
    .map((p) => ({ p, list: all.filter((d) => d.person === p && (showPaid || !d.paid)).sort((a, b) => a.createdAt - b.createdAt) }))
    .filter((x) => x.list.length);
  const val = amount ? Number(amount.replace(',', '.')) : undefined;
  const add = () =>
    ui.run(async () => {
      const u = await addDebt({ person, text: text || 'Dinheiro', amount: val && !Number.isNaN(val) ? val : undefined, date: today });
      setText('');
      setAmount('');
      return u;
    }, `A receber de ${person.trim()}`);

  return (
    <div>
      <PageHead title="A receber" sub={open.length ? `${open.length} ${open.length === 1 ? 'coisa em aberto' : 'coisas em aberto'}` : 'Nada a receber agora'} />
      <div className="cols">
        <div>
          {byPerson.map(({ p, list }) => {
            const total = list.filter((d) => !d.paid).reduce((n, d) => n + (d.amount ?? 0), 0);
            return (
              <div key={p} className="card" style={{ marginBottom: 12 }}>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <h2 style={{ fontSize: 22 }}>{p}</h2>
                  {total > 0 && <span className="num" style={{ fontWeight: 600 }}>{brl(total)}</span>}
                </div>
                <div className="idx" style={{ marginTop: 4 }}>
                  {list.map((d) => (
                    <div key={d.id} className={`idxrow${d.paid ? ' done' : ''}`}>
                      <span className="name" style={{ flex: '0 1 auto' }}>{d.text}</span>
                      <span className="lead" />
                      <span className="end">{d.amount ? brl(d.amount) : d.date.split('-').reverse().slice(0, 2).join('/')}</span>
                      <button className={`check${d.paid ? ' on' : ''}`} aria-label={d.paid ? `Desmarcar ${d.text}` : `Recebi de ${p}: ${d.text}`}
                        onClick={() => ui.run(() => setPaid(d.id, !d.paid), d.paid ? 'Voltou para a receber' : `Recebi de ${p}`)}>{d.paid ? <IconCheck /> : null}</button>
                    </div>
                  ))}
                </div>
                {showPaid && list.some((d) => d.paid) && (
                  <button className="link" onClick={() => ui.run(async () => { const us = await Promise.all(list.filter((d) => d.paid).map((d) => deleteDebt(d.id))); return async () => { for (const u of us) await u(); }; }, 'Recebidos apagados')}>Apagar os recebidos de {p}</button>
                )}
              </div>
            );
          })}
          {!byPerson.length && <p className="empty">Quando tiver algo a receber de alguém, anote aqui ou pelo botão + › Dinheiro.</p>}
          {all.some((d) => d.paid) && (
            <div className="linkrow"><button className="link" onClick={() => setShowPaid(!showPaid)}>{showPaid ? 'Esconder os recebidos' : 'Ver os recebidos'}</button></div>
          )}
        </div>
        <div>
          <div className="card">
            <span className="label">Anotar</span>
            {people.length > 0 && (
              <div className="chips" style={{ margin: '8px 0' }}>
                {people.map((p) => <button key={p} className={`chip${person === p ? ' on' : ''}`} onClick={() => setPerson(p)}>{p}</button>)}
              </div>
            )}
            <input type="text" style={{ marginTop: 8 }} placeholder="Quem? (ex.: Mãe)" value={person} onChange={(e) => setPerson(e.target.value)} />
            <input type="text" style={{ marginTop: 8 }} placeholder="Motivo (opcional)" value={text} onChange={(e) => setText(e.target.value)} />
            <NumInput inputMode="decimal" style={{ marginTop: 8 }} placeholder="Valor em R$ (opcional)" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button className="btn primary wide" style={{ marginTop: 10 }} disabled={!person.trim()} onClick={add}>Anotar</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Gastos do dia a dia, por mês, com o total. */
export function GastosPage({ today }: { today: string }) {
  const ui = useUI();
  const [month, setMonth] = useState(today.slice(0, 7));
  const all = useLiveQuery(() => db.expenses.where('date').startsWith(month).toArray(), [month], []);
  const list = [...all].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const total = list.reduce((n, e) => n + e.amount, 0);
  const shift = (k: number) => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  return (
    <div>
      <PageHead title="Gastos" sub={`${MONTHS[Number(month.slice(5)) - 1]}: ${brl(total)}`} />
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <button className="link" onClick={() => shift(-1)}>‹ Mês anterior</button>
        {month !== today.slice(0, 7) && <button className="link" onClick={() => shift(1)}>Próximo ›</button>}
      </div>
      <div className="card">
        <div className="idx">
          {list.map((e) => (
            <div key={e.id} className="idxrow">
              <span className="t">{e.date.split('-').reverse().slice(0, 2).join('/')}</span>
              <span className="name">{e.what}</span>
              <span className="lead" />
              <span className="end">{brl(e.amount)}</span>
              <button className="link small" aria-label={`Apagar ${e.what}`} onClick={() => ui.run(() => deleteExpense(e.id), 'Gasto apagado')}>Apagar</button>
            </div>
          ))}
        </div>
        {!list.length && <p className="empty">Nenhum gasto anotado neste mês. Anote pelo botão + › Dinheiro › Gastei.</p>}
      </div>
    </div>
  );
}
