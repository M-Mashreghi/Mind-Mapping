import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { platform } from './platform/platform';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Installed from a web page (for example "Add to Home Screen" on iPhone): work offline too.
if (window.isSecureContext && import.meta.env.PROD && 'serviceWorker' in navigator && platform.kind === 'web') {
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
