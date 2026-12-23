import { useEffect, useState } from 'react';
import * as A from '../db/actions';
import { useNow, usePersistent, useSettings } from './hooks';
import { logicalDate } from '../core/dates';
import { IconPlus } from './icons';
import { TABS, UIProvider, useUI, type Tab } from './ui';
import { Onboarding } from './screens/Onboarding';
import { Hoje } from './screens/Hoje';
import { Semana } from './screens/Agenda';
import { ObjetivosTab } from './screens/Objetivos';
import { DoneSheet } from './screens/Piloto';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { MinhaVida } from './screens/MinhaVida';
import { QuickSheet } from './components/QuickSheet';
import { SideDrawer } from './components/SideDrawer';
import { Revisao } from './screens/Revisao';
import { AjudaSheet, BlockSheet, CaptureSheet, LateSheet, MoveSheet, PrioritySheet, WaterSheet } from './overlays';
import type { Settings } from '../core/types';

export function App() {
  const settings = useSettings();
  useEffect(() => {
    if (settings?.onboarded) A.upgradeTemplates().catch(() => {});
  }, [settings?.onboarded]);
  const [rawTab, setTab] = usePersistent<Tab>('tab', 'hoje');
  const tab: Tab = TABS.includes(rawTab) ? rawTab : 'hoje';
  const [page, setPage] = usePersistent<string | null>('page', null);
  if (settings === null) return null; // carregando
  if (!settings || !settings.onboarded) return <Onboarding />;
  return (
    <UIProvider tab={tab} setTab={setTab} page={page} setPage={setPage}>
      <Shell settings={settings} />
    </UIProvider>
  );
}

function Shell({ settings }: { settings: Settings }) {
  const ui = useUI();
  const now = useNow(30000);
  const today = logicalDate(now, settings.dayStartHour);
  const o = ui.overlay;
  return (
    <>
      <main className="app" data-sec={secOf(ui.tab, ui.page)}>
        {ui.tab === 'hoje' && <Hoje settings={settings} date={today} />}
        {ui.tab === 'semana' && <Semana settings={settings} today={today} />}
        {ui.tab === 'objetivos' && <ObjetivosTab settings={settings} today={today} />}
        {ui.tab === 'mais' && <MinhaVida settings={settings} today={today} />}
      </main>
      <TopBar today={today} />
      <SideDrawer today={today} />
      <nav className="tabbar">
        <div className="brand">MINHA VIDA</div>
        {([
          ['hoje', 'Hoje'],
          ['semana', 'Semana'],
          ['objetivos', 'Objetivos'],
          ['mais', 'Estudos'],
        ] as [Tab, string][]).flatMap(([k, label]) => [
          k === 'objetivos' && (
            <button key="plus" className="plus" aria-label="Registrar ou tirar da cabeça" onClick={() => ui.open({ type: 'capture' })}>
              <IconPlus /><span>Tirar da cabeça</span>
            </button>
          ),
          <button key={k} className={(k === 'mais' ? ui.tab === 'mais' && (ui.page ?? '').startsWith('estudos') : ui.tab === k) ? 'on' : ''} onClick={() => { if (k === 'mais') ui.goPage('estudos'); if (k === 'semana') ui.openDay(null); ui.setTab(k); }}>
            {label}
          </button>,
        ])}
      </nav>
      {o?.type === 'capture' && (o.dump ? <CaptureSheet kind={o.kind} context={o.context} dump /> : <QuickSheet settings={settings} kind={o.kind} context={o.context} />)}
      {o?.type === 'late' && <LateSheet date={o.date} />}
      {o?.type === 'move' && <MoveSheet date={o.date} blockId={o.blockId} settings={settings} />}
      {o?.type === 'done' && <DoneOverlay date={o.date} blockId={o.blockId} />}
      {o?.type === 'ajuda' && <AjudaSheet settings={settings} date={today} initial={o.mode} />}
      {o?.type === 'revisao' && <Revisao date={o.date} settings={settings} />}
      {o?.type === 'block' && <BlockSheet date={o.date} blockId={o.blockId} settings={settings} />}
      {o?.type === 'priority' && <PrioritySheet date={o.date} />}
      {o?.type === 'water' && <WaterSheet settings={settings} />}
    </>
  );
}

function DoneOverlay({ date, blockId }: { date: string; blockId: string }) {
  const ui = useUI();
  const plan = useLiveQuery(() => db.plans.get(date), [date]);
  const b = plan?.blocks.find((x) => x.id === blockId);
  if (!b) return null;
  return <DoneSheet date={date} block={b} onClose={ui.close} />;
}

const PAGE_NAME: Record<string, [string, string?]> = {
  estudos: ['Estudos'],
  pendencias: ['Pendências'],
  inbox: ['Ideias'],
  ajustes: ['Ajustes'],
  autocuidado: ['Cuidar de mim', 'Autocuidado'],
  'saude-meds': ['Cuidar de mim', 'Remédios e estoque'],
  saude: ['Cuidar de mim', 'Treino e corpo'],
  'treino-run': ['Cuidar de mim', 'Treino'],
  alimentacao: ['Cuidar de mim', 'Comida, água e sono'],
  financas: ['Dinheiro', 'Resumo'],
  devendo: ['Dinheiro', 'Quem me deve'],
};

function secOf(tab: Tab, page: string | null): string {
  if (tab !== 'mais') return tab;
  const k = (page ?? '').split(':')[0];
  const n = PAGE_NAME[k]?.[0];
  return n === 'Cuidar de mim' ? 'cuidar' : n === 'Dinheiro' ? 'dinheiro' : k || 'tudo';
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEK = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** Cabeçalho de jornal: Menu | título na caixinha vermelha | página do ano. */
function TopBar({ today }: { today: string }) {
  const ui = useUI();
  const [subs, setSubs] = useState<Record<string, string>>({});
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent).detail as { key: string; sub: string }; setSubs((s) => (s[d.key] === d.sub ? s : { ...s, [d.key]: d.sub })); };
    window.addEventListener('mv:sub', f);
    return () => window.removeEventListener('mv:sub', f);
  }, []);
  const d = new Date(`${today}T12:00:00`);
  const doy = Math.round((d.getTime() - new Date(d.getFullYear(), 0, 1, 12).getTime()) / 86400000) + 1;
  const k = (ui.page ?? '').split(':')[0];
  let title: string;
  let sub: string;
  if (ui.tab === 'hoje') { title = `${WEEK[d.getDay()].replace('-feira', '')}, ${d.getDate()}`; sub = `${MONTHS[d.getMonth()]} de ${d.getFullYear()}`; }
  else if (ui.tab === 'semana') { title = 'Semana'; sub = subs.semana ?? ''; }
  else if (ui.tab === 'objetivos') { title = 'Objetivos'; sub = subs.objetivos ?? `em ${MONTHS[d.getMonth()]}`; }
  else if (k === 'estudos') { title = 'Estudos'; sub = subs.estudos ?? 'Aulas e temas avulsos'; }
  else if (PAGE_NAME[k]) { const [a, b] = PAGE_NAME[k]; title = b ?? a; sub = b ? a : 'Menu › ' + a; }
  else { title = 'Tudo'; sub = 'todas as seções'; }
  return (
    <header className="topbar masthead">
      <div className="mh-in">
        <button className="menubtn" onClick={() => window.dispatchEvent(new Event('mv:menu'))} aria-label="Abrir o menu">Menu</button>
        <div className="mh-title" aria-label={`Você está em ${title}${sub ? ', ' + sub : ''}`}>
          <h1>{title}</h1>
          {sub && <span>{sub}</span>}
        </div>
        <div className="mh-page"><span>página</span><b>{doy}</b></div>
      </div>
    </header>
  );
}
