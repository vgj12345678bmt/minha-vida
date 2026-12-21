import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import * as M from '../../db/modules';
import { db } from '../../db/db';
import { IconCheck } from '../icons';
import { useUI } from '../ui';

export function Challenges({ date }: { date: string }) {
  const ui = useUI();
  const list = useLiveQuery(() => db.challenges.where('date').equals(date).toArray(), [date]);
  useEffect(() => {
    if (list && !list.length) M.ensureChallenges(date);
  }, [list, date]);
  if (!list?.length) return null;
  return (
    <>
      <div className="section">
        <span className="label">Desafios do dia</span>
        <span className="meta">opcionais</span>
      </div>
      <div className="list">
        {list.map((c) => {
          const done = c.state === 'done';
          if (c.state === 'skip') return null;
          return (
            <div className={`li${done ? ' done' : ''}`} key={c.id}>
              <button className={`check${done ? ' on' : ''}`} aria-label={done ? 'Desmarcar desafio' : 'Concluir desafio'} onClick={() => ui.run(() => M.setChallengeState(c.id, done ? 'open' : 'done'), done ? 'Desmarcado' : 'Boa!')}>
                {done && <IconCheck />}
              </button>
              <div className="grow">
                <div className="ttl">{c.text}</div>
                {c.area && <div className="meta">{c.area}</div>}
              </div>
              {!done && (
                <button className="link" onClick={() => ui.run(() => M.swapOne(c.id), 'Desafio trocado')}>Trocar</button>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

