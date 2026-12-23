import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App';
import { startAutoPush } from './sync/push';
import { startAutoSync, SYNC_URL } from './sync/sync';
import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-600.css';
import '@fontsource/figtree/latin-700.css';
import './ui/styles.css';

// Funciona offline depois da primeira abertura; atualiza sozinho quando há versão nova.
registerSW({ immediate: true });

// Pede ao navegador para não apagar os dados em caso de falta de espaço.
navigator.storage?.persist?.().catch(() => {});

// iPhone e Mac: sincroniza e atualiza a lista de avisos sozinho (só se ela ligou).
if (SYNC_URL) { startAutoSync(); startAutoPush(); }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
