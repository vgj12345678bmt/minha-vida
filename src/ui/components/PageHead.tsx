import { IconBack } from '../icons';
import { useUI } from '../ui';

/** Cabeçalho das páginas internas de Minha Vida, com voltar. */
export function PageHead({ title, sub, back, right }: { title: string; sub?: string; back?: string | null; right?: React.ReactNode }) {
  const ui = useUI();
  return (
    <div className="top" style={{ alignItems: 'center' }}>
      <button className="iconbtn plain" aria-label="Voltar" onClick={() => ui.goPage(back ?? null)}><IconBack /></button>
      <div className="grow">
        <h1 style={{ fontSize: 24 }}>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {right}
    </div>
  );
}
