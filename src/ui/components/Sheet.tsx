import type { ReactNode } from 'react';

export function Sheet({ onClose, children, full, title }: { onClose: () => void; children: ReactNode; full?: boolean; title?: string }) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className={`sheet${full ? ' full' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          {title ? <h3 style={{ margin: 0 }}>{title}</h3> : <span />}
          <button className="btn ghost small" onClick={onClose}>Fechar</button>
        </div>
        {children}
      </div>
    </div>
  );
}
