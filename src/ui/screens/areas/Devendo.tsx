// Quem está me devendo: uma lista por pessoa, somando o que cada uma deve.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { brl } from '../../../core/finance';
import { addDebt, deleteDebt, setPaid } from '../../../db/debts';
import { db } from '../../../db/db';
import { IconCheck } from '../../icons';
import { PageHead } from '../../components/PageHead';
import { useUI } from '../../ui';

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
    }, `Anotado: ${person.trim()} te deve`);

  return (
    <div>
      <PageHead title="Quem me deve" sub={open.length ? `${open.length} ${open.length === 1 ? 'coisa em aberto' : 'coisas em aberto'}` : 'Ninguém te devendo agora'} />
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
                      <button className={`check${d.paid ? ' on' : ''}`} aria-label={d.paid ? `Desmarcar ${d.text}` : `${p} pagou ${d.text}`}
                        onClick={() => ui.run(() => setPaid(d.id, !d.paid), d.paid ? 'Voltou para em aberto' : `${p} pagou`)}>{d.paid ? <IconCheck /> : null}</button>
                    </div>
                  ))}
                </div>
                {showPaid && list.some((d) => d.paid) && (
                  <button className="link" onClick={() => ui.run(async () => { const us = await Promise.all(list.filter((d) => d.paid).map((d) => deleteDebt(d.id))); return async () => { for (const u of us) await u(); }; }, 'Pagos apagados')}>Apagar os pagos de {p}</button>
                )}
              </div>
            );
          })}
          {!byPerson.length && <p className="empty">Quando alguém te dever algo, anote aqui ou pelo botão +.</p>}
          {all.some((d) => d.paid) && (
            <div className="linkrow"><button className="link" onClick={() => setShowPaid(!showPaid)}>{showPaid ? 'Esconder os pagos' : 'Ver os pagos'}</button></div>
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
            <input type="text" style={{ marginTop: 8 }} placeholder="O quê?" value={text} onChange={(e) => setText(e.target.value)} />
            <input type="number" inputMode="decimal" style={{ marginTop: 8 }} placeholder="Valor em R$ (opcional)" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button className="btn primary wide" style={{ marginTop: 10 }} disabled={!person.trim() || (!text.trim() && !val)} onClick={add}>Anotar</button>
          </div>
        </div>
      </div>
    </div>
  );
}
