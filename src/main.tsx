import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { liveQuery } from 'dexie';
import { App } from './ui/App';
import { db } from './db/db';
import { projectNameOf, setCourseShort } from './core/study';
import { startAutoPush } from './sync/push';
import { startAutoSync, SYNC_URL } from './sync/sync';
import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-600.css';
import '@fontsource/figtree/latin-700.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/dm-serif-display/latin-400.css';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/courier-prime/latin-700.css';
import './ui/styles.css';

// Funciona offline depois da primeira abertura; atualiza sozinho quando há versão nova.
// Ao voltar ao app, procura versão nova na hora (o iPhone deixa o app aberto em segundo plano por dias).
registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => { if (document.visibilityState === 'visible') void reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', check);
    setInterval(check, 30 * 60_000);
  },
});

// Pede ao navegador para não apagar os dados em caso de falta de espaço.
navigator.storage?.persist?.().catch(() => {});

// iPhone e Mac: sincroniza e atualiza a lista de avisos sozinho (só se ela ligou).
if (SYNC_URL) { startAutoSync(); startAutoPush(); }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Nomes curtos dos cursos (do arquivo privado) para "ATB · Aula 1".
liveQuery(() => db.studyMeta.get('main')).subscribe({ next: (m) => setCourseShort(m?.courseShort, projectNameOf(m)), error: () => {} });
