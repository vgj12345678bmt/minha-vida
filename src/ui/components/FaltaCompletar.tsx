// "Falta completar": o que ainda não foi preenchido e o app precisa para funcionar bem.
// Um cartão pequeno que mostra uma coisa por vez e vai alternando. Cada item abre direto
// o lugar de preencher e some quando estiver feito.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { addDays, logicalDate } from '../../core/dates';
import { db } from '../../db/db';
import { useUI } from '../ui';

interface Todo { key: string; text: string; go: () => void }

export function FaltaCompletar({ backupOld }: { backupOld?: boolean }) {
  const ui = useUI();
  const [k, setK] = useState(0);
  const data = useLiveQuery(async () => {
    const s = await db.settings.get('main');
    if (!s) return null;
    const today = logicalDate(Date.now(), s.dayStartHour);
    const tomorrow = addDays(today, 1);
    const tp = await db.plans.get(tomorrow);
    const cycles = await db.cycles.toArray();
    const dueCare = cycles.filter((c) => !c.apptId && (!c.lastDone || addDays(c.lastDone, c.everyDays) <= addDays(today, 7)));
    const money = (await db.expenses.count()) + (await db.bills.count()) + (await db.accounts.count()) + (await db.debts.count());
    const objectives = await db.objectives.filter((o) => o.state !== 'done').count();
    const meds = await db.meds.count();
    return { s, tomorrow, tomorrowReady: !!tp && (tp.adjusted || tp.templateId !== 'zero'), cycles: cycles.length, dueCare, money, objectives, meds };
  }, []);
  if (!data) return null;
  const todos: Todo[] = [];
  if (!data.tomorrowReady) todos.push({ key: 'amanha', text: 'Montar o dia de amanhã', go: () => ui.open({ type: 'montar', date: data.tomorrow }) });
  if (!data.cycles) todos.push({ key: 'care', text: 'Cadastrar o seu autocuidado (unhas, sobrancelha, consultas)', go: () => ui.goPage('autocuidado') });
  else if (data.dueCare.length) todos.push({ key: 'care', text: `Agendar ${data.dueCare.map((c) => c.name).slice(0, 2).join(' e ')}${data.dueCare.length > 2 ? ' e mais' : ''}`, go: () => ui.goPage('autocuidado') });
  if (!data.objectives) todos.push({ key: 'obj', text: 'Criar o seu primeiro objetivo', go: () => ui.setTab('objetivos') });
  if (!data.money) todos.push({ key: 'money', text: 'Começar o Dinheiro (um gasto ou uma conta já basta)', go: () => ui.goPage('financas') });
  if (!data.meds) todos.push({ key: 'meds', text: 'Cadastrar remédios, se você toma algum', go: () => ui.goPage('saude-meds') });
  if (!data.s.lastBackupAt) todos.push({ key: 'backup', text: 'Fazer a primeira cópia de segurança (10 segundos)', go: () => ui.goPage('ajustes') });
  else if (backupOld) todos.push({ key: 'backup', text: 'Fazer a cópia de segurança da semana (10 segundos)', go: () => ui.goPage('ajustes') });
  return <Rotating todos={todos} k={k} setK={setK} />;
}

function Rotating({ todos, k, setK }: { todos: Todo[]; k: number; setK: (f: (n: number) => number) => void }) {
  const n = todos.length;
  useEffect(() => {
    if (n < 2) return;
    const t = setInterval(() => setK((x) => x + 1), 7000);
    return () => clearInterval(t);
  }, [n, setK]);
  if (!n) return null;
  const t = todos[k % n];
  return (
    <div className="card falta">
      <div className="faltahead">
        <span className="label">Falta completar</span>
        {n > 1 && <button className="link small" aria-label="Ver o próximo" onClick={() => setK((x) => x + 1)}>{(k % n) + 1} de {n} ›</button>}
      </div>
      <button key={t.key} className="faltarow" onClick={t.go}>
        <span>{t.text}</span><span aria-hidden="true">›</span>
      </button>
    </div>
  );
}
