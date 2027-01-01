import '@fontsource/lilita-one';
import '@fontsource-variable/inter';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { preload } from './lib/catalogue';
import './index.css';

// The Clash font is Supercell's; it follows the same off switch as the game art.
if (import.meta.env.VITE_GAME_ART !== 'off') document.documentElement.classList.add('game-font');

// Just after an update, an open tab can ask for a screen's file that has been replaced. Reload once (index.html does the same for the app itself).
window.addEventListener('vite:preloadError', () => {
  if (Date.now() - Number(sessionStorage.getItem('reloaded')) < 30000) return;
  sessionStorage.setItem('reloaded', String(Date.now()));
  window.location.reload();
});

const root = document.getElementById('root')!;
// The Worker sends public pages with their text (worker/site.ts): it stays on screen until the app can draw the same.
void (root.childElementCount ? preload(window.location.pathname) : Promise.resolve()).then(() =>
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);

// Cache the site for offline use; production builds only, so development stays uncached.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js'));
}
