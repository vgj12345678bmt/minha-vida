import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './ui/App';
import '@fontsource/league-gothic/latin-400.css';
import '@fontsource/source-serif-4/latin-400.css';
import '@fontsource/source-serif-4/latin-600.css';
import '@fontsource/source-serif-4/latin-700.css';
import '@fontsource/source-serif-4/latin-400-italic.css';
import './ui/styles.css';

// Funciona offline depois da primeira abertura; atualiza sozinho quando há versão nova.
registerSW({ immediate: true });

// Pede ao navegador para não apagar os dados em caso de falta de espaço.
navigator.storage?.persist?.().catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
