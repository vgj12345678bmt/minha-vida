import { useEffect } from 'react';
import * as A from '../db/actions';
import { useNow, usePersistent, useSettings } from './hooks';
import { logicalDate } from '../core/dates';
import { IconCal, IconDots, IconFlag, IconPlus, IconSun } from './icons';
import { TABS, UIProvider, useUI, type Tab } from './ui';
import { Onboarding } from './screens/Onboarding';
import { Hoje } from './screens/Hoje';
import { Semana } from './screens/Agenda';
import { ObjetivosTab } from './screens/Objetivos';
import { DoneSheet } from './screens/Piloto';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { MinhaVida } from './screens/MinhaVida';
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
      <main className="app">
        {ui.tab === 'hoje' && <Hoje settings={settings} date={today} />}
        {ui.tab === 'semana' && <Semana settings={settings} today={today} />}
        {ui.tab === 'objetivos' && <ObjetivosTab settings={settings} today={today} />}
        {ui.tab === 'mais' && <MinhaVida settings={settings} today={today} />}
      </main>
      <nav className="tabbar">
        <div className="brand">MINHA VIDA</div>
        {([
          ['hoje', 'Hoje', <IconSun key="i" />],
          ['semana', 'Semana', <IconCal key="i" />],
          ['objetivos', 'Objetivos', <IconFlag key="i" />],
          ['mais', 'Mais', <IconDots key="i" />],
        ] as [Tab, string, React.ReactNode][]).flatMap(([k, label, icon]) => [
          k === 'objetivos' && (
            <button key="plus" className="plus" aria-label="Tirar da cabeça" onClick={() => ui.open({ type: 'capture' })}>
              <IconPlus /><span>Tirar da cabeça</span>
            </button>
          ),
          <button key={k} className={ui.tab === k ? 'on' : ''} onClick={() => { if (k === 'mais') ui.goPage(null); if (k === 'semana') ui.openDay(null); ui.setTab(k); }}>
            {icon}
            {label}
          </button>,
        ])}
      </nav>
      {o?.type === 'capture' && <CaptureSheet kind={o.kind} context={o.context} dump={o.dump} />}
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
