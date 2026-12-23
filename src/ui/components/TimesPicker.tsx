// Horários escolhidos só por toque: momentos do dia e "Outro horário" (roda do iPhone).
// Nada de digitar dois-pontos. Guarda sempre HH:MM.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { h12 } from '../../core/dates';

const sortT = (a: string, b: string) => a.localeCompare(b);

export function TimesPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const s = useLiveQuery(() => db.settings.get('main'), []);
  const [other, setOther] = useState(false);
  const [custom, setCustom] = useState('09:00');
  const all: [string, string][] = [
    ['Ao acordar', s?.wakeTime ?? '07:00'],
    ['Café da manhã', '08:00'],
    ['No almoço', '12:00'],
    ['À tarde', '16:00'],
    ['No jantar', '19:30'],
    ['Ao dormir', s?.sleepTime ?? '22:30'],
  ];
  // dois momentos no mesmo horário viram um só (ex.: acordar às 8:00 e café às 8:00)
  const moments = all.filter(([, t], i) => all.findIndex(([, u]) => u === t) === i);
  const toggle = (t: string) => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t].sort(sortT));
  const label = (t: string) => moments.find(([, v]) => v === t)?.[0];
  return (
    <div className="timespick">
      <div className="chips">
        {moments.map(([name, t]) => (
          <button type="button" key={name} className={`chip${value.includes(t) ? ' on' : ''}`} aria-pressed={value.includes(t)} onClick={() => toggle(t)}>
            {name} <small>{h12(t)}</small>
          </button>
        ))}
        <button type="button" className={`chip${other ? ' on' : ''}`} onClick={() => setOther(!other)}>Outro horário</button>
      </div>
      {other && (
        <div className="row" style={{ marginTop: 8 }}>
          <input type="time" aria-label="Outro horário" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <button type="button" className="btn" onClick={() => { if (custom && !value.includes(custom)) onChange([...value, custom].sort(sortT)); setOther(false); }}>Pôr</button>
        </div>
      )}
      {value.length > 0 && (
        <p className="meta" style={{ margin: '8px 0 0' }}>
          Escolhido: {value.map((t) => `${h12(t)}${label(t) ? ` (${label(t)!.toLowerCase()})` : ''}`).join(' · ')}
          {' '}<button type="button" className="link" onClick={() => onChange([])}>Limpar</button>
        </p>
      )}
    </div>
  );
}
