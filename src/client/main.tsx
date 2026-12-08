import { createRoot } from 'react-dom/client';
import { App } from './app';
import { AuthProvider } from './auth-context';
import { ToastProvider } from './toast';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element');

createRoot(rootElement).render(
  <ToastProvider>
    <AuthProvider>
      <App />
    </AuthProvider>
  </ToastProvider>,
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Installability is an enhancement; the app still works without a service worker.
    });
  });
}
