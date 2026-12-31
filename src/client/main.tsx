import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initTheme } from './Extras';
import './styles.css';
import './khoi-v3.css';

initTheme();

function chromeEl() {
  const chrome = document.querySelector('.app-chrome');
  if (chrome instanceof HTMLElement) return chrome;
  const bar = document.querySelector('.topbar');
  return bar instanceof HTMLElement ? bar : null;
}

function syncTopbar() {
  const chrome = chromeEl();
  if (!chrome) return;
  document.documentElement.style.setProperty('--top', `${chrome.getBoundingClientRect().height}px`);
}

const topbarSize = new ResizeObserver(syncTopbar);
const watchTopbar = () => {
  const chrome = chromeEl();
  if (chrome) topbarSize.observe(chrome);
  syncTopbar();
};
new MutationObserver(watchTopbar).observe(document.getElementById('root')!, {
  childList: true,
  subtree: true,
});
window.addEventListener('resize', syncTopbar);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
