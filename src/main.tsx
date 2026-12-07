import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Installed from a web page (for example "Add to Home Screen" on iPhone): work offline too.
if (location.protocol === 'https:' && 'serviceWorker' in navigator && !window.argmapDesktop && !('Capacitor' in window)) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
