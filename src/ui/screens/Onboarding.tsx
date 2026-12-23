import { parseTimes } from '../../core/validate';
import { useState } from 'react';
import { onboard } from '../../db/actions';

// Configuração inicial mínima: três perguntas. Todo o resto é perguntado na primeira vez que for usado.
export function Onboarding() {
  const [wake, setWake] = useState('08:00');
  const [sleep, setSleep] = useState('23:00');
  const [meds, setMeds] = useState<{ name: string; times: string }[]>([]);
  const medErr = meds.filter((m) => m.name.trim() && m.times.trim()).map((m) => parseTimes(m.times).error).find(Boolean);
  const [busy, setBusy] = useState(false);

  const finish = async () => {
    setBusy(true);
    await onboard({
      wakeTime: wake,
      sleepTime: sleep,
      meds: meds
        .filter((m) => m.name.trim())
        .map((m) => ({ name: m.name, times: parseTimes(m.times).times }))
        .filter((m) => m.times.length),
    });
  };

  return (
    <div className="app" style={{ paddingBottom: 40 }}>
      <h1 style={{ fontSize: 30, margin: '24px 0 2px', letterSpacing: '0.12em' }}>FAROL</h1>
      <p className="meta" style={{ margin: '0 0 10px' }}>O caminho é seu. A luz te acompanha.</p>
      <p className="sub">Três perguntas e você já pode começar. Todo o resto pode ser ajustado depois, aos poucos.</p>

      <div className="stack" style={{ marginTop: 22 }}>
        <label className="field">
          1. Que horas você quer acordar?
          <input type="time" value={wake} onChange={(e) => setWake(e.target.value)} />
        </label>
        <label className="field">
          2. Que horas você quer dormir?
          <input type="time" value={sleep} onChange={(e) => setSleep(e.target.value)} />
        </label>
        <div className="field">
          3. Você toma alguma medicação em horário fixo? (opcional)
          {meds.map((m, i) => (
            <div className="row" key={i}>
              <input type="text" className="grow" placeholder="Nome" value={m.name} onChange={(e) => setMeds(meds.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input type="text" style={{ width: 130 }} className={m.times && parseTimes(m.times).error ? 'invalid' : ''} placeholder="08:00, 20:00" inputMode="numeric" value={m.times} onChange={(e) => setMeds(meds.map((x, j) => (j === i ? { ...x, times: e.target.value } : x)))} />
            </div>
          ))}
          <button className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setMeds([...meds, { name: '', times: '' }])}>
            + Adicionar medicação
          </button>
          <span style={{ fontSize: 12.5 }}>Use exatamente os horários prescritos. O app nunca altera doses ou horários.</span>
        </div>
      </div>

      <div className="soft" style={{ marginTop: 22 }}>
        O app já vem com modelos de dia (estudos, estudos + academia, final de semana, pouca energia, plantão), montados a partir dos seus horários. Você revisa e muda quando quiser.
      </div>

      {medErr && <p className="err" style={{ marginTop: 10 }}>{medErr}</p>}
      <button className="btn primary big" style={{ marginTop: 22 }} disabled={busy || !!medErr} onClick={finish}>
        Começar
      </button>
    </div>
  );
}
