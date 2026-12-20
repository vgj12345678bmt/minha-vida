import { useNow, usePersistent, useSettings } from './hooks';
import { logicalDate } from '../core/dates';
import { IconCal, IconGrid, IconSun, IconTimer } from './icons';
import { UIProvider, useUI, type Tab } from './ui';
import { Onboarding } from './screens/Onboarding';
import { Hoje } from './screens/Hoje';
import { Agenda } from './screens/Agenda';
import { Piloto } from './screens/Piloto';
import { MinhaVida } from './screens/MinhaVida';
import { Revisao } from './screens/Revisao';
import { AjudaSheet, BlockSheet, CaptureSheet, PercebiSheet, PrioritySheet, WaterSheet } from './overlays';
import type { Settings } from '../core/types';

export function App() {
  const settings = useSettings();
  const [tab, setTab] = usePersistent<Tab>('tab', 'hoje');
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
        {ui.tab === 'agenda' && <Agenda settings={settings} today={today} />}
        {ui.tab === 'piloto' && <Piloto settings={settings} date={today} />}
        {ui.tab === 'vida' && <MinhaVida settings={settings} today={today} />}
      </main>
      <nav className="tabbar">
        <div className="brand">MINHA VIDA</div>
        {([
          ['hoje', 'Hoje', <IconSun key="i" />],
          ['agenda', 'Agenda', <IconCal key="i" />],
          ['piloto', 'Piloto', <IconTimer key="i" />],
          ['vida', 'Minha Vida', <IconGrid key="i" />],
        ] as [Tab, string, React.ReactNode][]).map(([k, label, icon]) => (
          <button key={k} className={ui.tab === k ? 'on' : ''} onClick={() => { if (k === 'vida' && ui.tab === 'vida') ui.goPage(null); ui.setTab(k); }}>
            {icon}
            {label}
          </button>
        ))}
      </nav>
      {o?.type === 'capture' && <CaptureSheet kind={o.kind} context={o.context} dump={o.dump} />}
      {o?.type === 'percebi' && <PercebiSheet settings={settings} />}
      {o?.type === 'ajuda' && <AjudaSheet settings={settings} date={today} initial={o.mode} />}
      {o?.type === 'revisao' && <Revisao date={o.date} settings={settings} />}
      {o?.type === 'block' && <BlockSheet date={o.date} blockId={o.blockId} settings={settings} />}
      {o?.type === 'priority' && <PrioritySheet date={o.date} />}
      {o?.type === 'water' && <WaterSheet settings={settings} />}
    </>
  );
}
