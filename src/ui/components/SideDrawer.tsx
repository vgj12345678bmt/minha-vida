// Aba lateral discreta: puxe da borda esquerda (ou toque na alça) para ver todas as funções, organizadas.
import { useEffect, useRef, useState } from 'react';
import { addDays } from '../../core/dates';
import { useUI } from '../ui';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { useStudy } from './Study';

type Entry = [string, () => void];
interface Section { key: string; label: string; go?: () => void; kids: Entry[]; pages?: string[] }

export function SideDrawer({ today }: { today: string }) {
  const ui = useUI();
  const [open, setOpen] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const f = () => setOpen(true);
    window.addEventListener('mv:menu', f);
    return () => window.removeEventListener('mv:menu', f);
  }, []);
  useEffect(() => {
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      start.current = !open && t.clientX < 22 ? { x: t.clientX, y: t.clientY } : open ? { x: t.clientX, y: t.clientY } : null;
    };
    const move = (e: TouchEvent) => {
      if (!start.current) return;
      const t = e.touches[0];
      const dx = t.clientX - start.current.x;
      if (Math.abs(t.clientY - start.current.y) > 40) { start.current = null; return; }
      if (!open && dx > 50) { setOpen(true); start.current = null; }
      if (open && dx < -60) { setOpen(false); start.current = null; }
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    return () => { window.removeEventListener('touchstart', down); window.removeEventListener('touchmove', move); };
  }, [open]);

  const go = (fn: () => void) => () => { setOpen(false); fn(); };
  const page = (k: string) => go(() => { ui.setTab('mais'); ui.goPage(k); });
  const tab = (t: 'hoje' | 'semana' | 'objetivos') => go(() => { if (t === 'semana') ui.openDay(null); ui.setTab(t); });
  const objectives = useLiveQuery(() => db.objectives.toArray(), [], []);
  const { meta: sMeta } = useStudy();
  const [openSec, setOpenSec] = useState<string | null>(null);
  const studyView = (v: string) => go(() => { try { localStorage.setItem('mv:study:view', JSON.stringify(v)); } catch { /* */ } ui.setTab('mais'); ui.goPage('estudos'); window.dispatchEvent(new Event('mv:study-view')); });
  const adj = (t: string) => go(() => { try { localStorage.setItem('mv:adjTab', JSON.stringify(t)); } catch { /* */ } ui.setTab('mais'); ui.goPage('ajustes'); window.dispatchEvent(new Event('mv:adj-tab')); });
  const pickObj = (id: string) => go(() => { try { localStorage.setItem('mv:objSel', JSON.stringify(id)); } catch { /* */ } ui.setTab('objetivos'); window.dispatchEvent(new Event('mv:obj-sel')); });
  const goals = (sMeta?.goals ?? []).map((g) => g.name);
  // onde ela está agora
  const here = ui.tab === 'mais' ? `page:${(ui.page ?? '').split(':')[0]}` : `tab:${ui.tab}`;
  const pname = sMeta?.goals.find((g) => g.key === 'projeto')?.name ?? 'Projeto';
  const sections: Section[] = [
    { key: 'tab:hoje', label: 'Hoje', go: tab('hoje'), kids: [
      ['Agora', tab('hoje')],
      ['Montar amanhã', go(() => ui.open({ type: 'montar', date: addDays(today, 1) }))],
      ['Montar hoje', go(() => ui.open({ type: 'montar', date: today }))],
      ['O dia inteiro', go(() => { try { localStorage.setItem('mv:hoje:dia', 'true'); } catch { /* */ } ui.setTab('hoje'); window.dispatchEvent(new Event('mv:open-day')); })],
      ['Conferir amanhã', go(() => ui.open({ type: 'revisao', date: addDays(today, 1) }))],
    ] },
    { key: 'tab:semana', label: 'Semana', go: tab('semana'), kids: [] },
    { key: 'page:estudos', label: 'Estudos', go: page('estudos'), kids: [
      [pname, studyView('projeto')],
      ['Dia a dia', studyView('dias')],
      ['Aulas', studyView('cursos')],
      ['Temas avulsos', studyView('avulsos')],
      ['Dúvidas', page('inbox')],
    ] },
    { key: 'tab:objetivos', label: 'Objetivos', go: tab('objetivos'), kids: [
      ...objectives.filter((o) => o.state !== 'done').map((o) => [o.title, pickObj(o.id)] as Entry),
      ...(goals.length ? [['Mapa (dia, semana e mês)', pickObj('study:mapa')] as Entry] : []),
      ['Novo', go(() => { ui.setTab('objetivos'); window.dispatchEvent(new Event('mv:obj-new')); })],
    ] },
    { key: 'page:pendencias', label: 'Pendências', go: page('pendencias'), kids: [] },
    { key: 'grp:cuidar', label: 'Cuidar de mim', kids: [
      ['Autocuidado', page('autocuidado')],
      ['Remédios e estoque', page('saude-meds')],
      ['Treino e corpo', page('saude')],
      ['Comida, água e sono', page('alimentacao')],
    ], pages: ['alimentacao', 'saude', 'saude-meds', 'autocuidado', 'treino-run'] },
    { key: 'grp:dinheiro', label: 'Dinheiro', kids: [
      ['Gastos', page('gastos')],
      ['A receber', page('devendo')],
      ['Contas e resumo', page('financas')],
    ], pages: ['financas', 'devendo', 'gastos'] },
    { key: 'page:inbox', label: 'Ideias', go: page('inbox'), kids: [] },
    { key: 'page:ajustes', label: 'Ajustes', go: page('ajustes'), kids: [
      ['iPhone, Mac e avisos', adj('sync')],
      ['Minhas frases', adj('frases')],
      ['Modelos de dia', adj('rotinas')],
      ['Tempo real', adj('tempo')],
      ['Revisão semanal', adj('semana')],
      ['Cópia de segurança', adj('dados')],
    ] },
    { key: 'page:', label: 'Ver tudo em quadros', go: go(() => { ui.setTab('mais'); ui.goPage(null); }), kids: [] },
  ];
  const isHere = (sec: Section) => sec.key === here || (sec.pages ?? []).some((p) => here === `page:${p}`);
  const expanded = (sec: Section) => openSec === sec.key || (openSec === null && isHere(sec));

  return (
    <>
      {!open && <button className="drawerhandle" aria-label="Abrir todas as funções" onClick={() => setOpen(true)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>}
      {open && (
        <div className="drawer-bg" onClick={() => setOpen(false)}>
          <nav className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Todas as funções">
            <div className="drawerhead">
              <h2>Nesta edição</h2>
              <button className="btn ghost small" onClick={() => setOpen(false)}>Fechar</button>
            </div>
            {sections.map((sec, i) => (
              <div key={sec.key} className={`drawersec${isHere(sec) ? ' here' : ''}`}>
                <div className="secrow">
                  <button className="seclabel" onClick={sec.go ?? (() => setOpenSec(expanded(sec) ? '' : sec.key))} aria-current={isHere(sec) ? 'page' : undefined}>
                    {sec.key !== 'page:' && <span className="secn">{i + 1}</span>}
                    <span className="secname">{sec.label}</span>
                    <span className="lead" aria-hidden="true" />
                    {isHere(sec) && <small>você está aqui</small>}
                  </button>
                  {sec.kids.length > 0 && (
                    <button className="secarrow" aria-label={expanded(sec) ? `Fechar ${sec.label}` : `Abrir ${sec.label}`} aria-expanded={expanded(sec)} onClick={() => setOpenSec(expanded(sec) ? '' : sec.key)}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: expanded(sec) ? 'rotate(90deg)' : undefined }}><path d="M9 5l7 7-7 7" /></svg>
                    </button>
                  )}
                </div>
                {expanded(sec) && sec.kids.length > 0 && (
                  <div className="seckids">
                    {sec.kids.map(([label, fn]) => <button key={label} onClick={fn}>{label}</button>)}
                  </div>
                )}
              </div>
            ))}
          </nav>
        </div>
      )}
    </>
  );
}
