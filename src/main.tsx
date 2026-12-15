import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let refreshing = false;

    const trySafeSwReload = () => {
      if (refreshing || window.__isCallActive || window.__isFilePickerOpen) return;
      try {
        const last = Number(sessionStorage.getItem('baatcheet_sw_reload_at') || '0');
        if (Date.now() - last < 15_000) return;
        sessionStorage.setItem('baatcheet_sw_reload_at', String(Date.now()));
      } catch {
        // Ignore storage errors
      }
      refreshing = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      trySafeSwReload();
    });

    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
        window.addEventListener('focus', () => {
          reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(<App />);
