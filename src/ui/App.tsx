import { useEffect } from 'react';
import * as A from '../db/actions';
import { useNow, usePersistent, useSettings } from './hooks';
import { logicalDate } from '../core/dates';
import { IconBook, IconCal, IconFlag, IconPlus, IconSun } from './icons';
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
      <TopBar />
      <SideDrawer today={today} />
      <nav className="tabbar">
        <div className="brand">MINHA VIDA</div>
        {([
          ['hoje', 'Hoje', <IconSun key="i" />],
          ['semana', 'Semana', <IconCal key="i" />],
          ['objetivos', 'Objetivos', <IconFlag key="i" />],
          ['mais', 'Estudos', <IconBook key="i" />],
        ] as [Tab, string, React.ReactNode][]).flatMap(([k, label, icon]) => [
          k === 'objetivos' && (
            <button key="plus" className="plus" aria-label="Registrar ou tirar da cabeça" onClick={() => ui.open({ type: 'capture' })}>
              <IconPlus /><span>Tirar da cabeça</span>
            </button>
          ),
          <button key={k} className={(k === 'mais' ? ui.tab === 'mais' && (ui.page ?? '').startsWith('estudos') : ui.tab === k) ? 'on' : ''} onClick={() => { if (k === 'mais') ui.goPage('estudos'); if (k === 'semana') ui.openDay(null); ui.setTab(k); }}>
            {icon}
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

/** Faixa do alto: botão Menu e onde ela está agora. */
function TopBar() {
  const ui = useUI();
  const k = (ui.page ?? '').split(':')[0];
  const where: string[] = ui.tab === 'hoje' ? ['Hoje'] : ui.tab === 'semana' ? ['Semana'] : ui.tab === 'objetivos' ? ['Objetivos'] : PAGE_NAME[k] ? (PAGE_NAME[k].filter(Boolean) as string[]) : ['Tudo'];
  return (
    <div className="topbar">
      <button className="menubtn" onClick={() => window.dispatchEvent(new Event('mv:menu'))} aria-label="Abrir o menu">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10" /></svg>
        Menu
      </button>
      <span className="crumb" aria-label={`Você está em ${where.join(', ')}`}>{where.join(' › ')}</span>
    </div>
  );
}
