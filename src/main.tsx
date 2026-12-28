import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

if (typeof window !== 'undefined') {
  if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
  }
  window.scrollTo(0, 0);

  // Capturar evento PWA para instalación 1-tap en móviles
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    (window as any).__pwaInstallPrompt = e;
  });

  // Protección contra copia/descarga directa de código fuente desde el navegador
  window.addEventListener('keydown', (e) => {
    const key = (e.key || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (key === 'u' || key === 's')) {
      e.preventDefault();
    }
  });
}

const mountApp = () => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

// Esperar a que termine el cierre del splash (720ms) antes de montar React para evitar cuelgues en APK
if (typeof document !== 'undefined' && document.getElementById('upn-boot-splash')) {
  setTimeout(mountApp, 760);
} else {
  mountApp();
}
