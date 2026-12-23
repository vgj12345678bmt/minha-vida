// "O que você está fazendo?": aparece com o app aberto quando ela está enrolando
// há 10 min ou passou 5 min do previsto. Um toque, uma frase direta, volta ao que importa.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { Sheet } from './Sheet';
import { useStudy } from './Study';
import { lowerFirst } from '../../core/text';

const OPTIONS: [string, (cur: string) => string][] = [
  ['Nada', (c) => `Nada também é uma escolha. Escolha a próxima: ${c}.`],
  ['Redes sociais', (c) => `O feed não acaba. O seu dia acaba. Larga o celular e volta para ${c}.`],
  ['Mexendo na pele', (c) => `Levanta, lava as mãos e ocupa elas com ${c}.`],
  ['Muito tempo no banheiro', (c) => `Hora de sair. Levanta agora e vai para ${c}.`],
  ['Sendo perfeccionista', (c) => `Feito vale mais que perfeito. Fecha do jeito que está e segue para ${c}.`],
  ['Arrumando resumo', () => 'Planejar de novo não é estudar. Abrir a aula é.'],
  ['Arrumando algo que não precisa', (c) => `Isso pode esperar. ${c[0].toUpperCase()}${c.slice(1)}, não.`],
];

const SEEN = 'mv:enrolando:visto';

export const readSeen = (): string | null => { try { return localStorage.getItem(SEEN); } catch { return null; } };
export const writeSeen = (k: string) => { try { localStorage.setItem(SEEN, k); } catch { /* */ } };

export function EnrolandoSheet({ curTitle, overrun, onBack, onClose }: { curTitle: string; overrun: boolean; onBack: () => void; onClose: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const objectives = useLiveQuery(() => db.objectives.toArray(), [], []);
  const { meta } = useStudy();
  const goal = meta?.goals?.find((g) => g.key !== 'projeto')?.name ?? objectives.find((o) => o.state === 'active')?.title;
  const deadline = meta?.deadline ?? objectives.find((o) => o.state === 'active')?.deadline;
  const cur = lowerFirst(curTitle);
  return (
    <Sheet onClose={onClose} title="O que você está fazendo?">
      {picked === null ? (
        <>
          <p className="meta" style={{ margin: '0 0 12px' }}>{overrun ? `${curTitle} já passou do tempo previsto.` : `Era hora de ${cur}.`} Um toque, sem julgamento.</p>
          <div className="stack">
            {OPTIONS.map(([label], i) => <button key={label} className="btn" onClick={() => setPicked(i)}>{label}</button>)}
          </div>
        </>
      ) : (
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.3, margin: '8px 0 12px' }}>{OPTIONS[picked][1](cur)}</p>
          {goal && <p className="meta" style={{ margin: '0 0 16px' }}>Seu objetivo: <b>{goal}</b>{deadline ? ` · até ${deadline.split('-').reverse().slice(0, 2).join('/')}` : ''}</p>}
          <button className="btn primary big" style={{ width: '100%' }} onClick={onBack}>{overrun ? 'Terminar e seguir' : `Ir para ${cur}`}</button>
          <div className="linkrow" style={{ justifyContent: 'center', marginTop: 8 }}><button className="link" onClick={onClose}>Fechar</button></div>
        </div>
      )}
    </Sheet>
  );
}
