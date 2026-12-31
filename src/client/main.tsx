import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initTheme } from './Extras';
import './styles.css';
import './khoi-v3.css';

initTheme();

function syncTopbar() {
  const bar = document.querySelector('.topbar');
  if (!(bar instanceof HTMLElement)) return;
  const inner = bar.querySelector('.topbar-inner');
  const height =
    inner instanceof HTMLElement ? inner.getBoundingClientRect().height : bar.getBoundingClientRect().height;
  document.documentElement.style.setProperty('--top', `${height}px`);
}

const topbarSize = new ResizeObserver(syncTopbar);
const watchTopbar = () => {
  const bar = document.querySelector('.topbar');
  if (bar instanceof HTMLElement) {
    topbarSize.observe(bar);
    const inner = bar.querySelector('.topbar-inner');
    if (inner instanceof HTMLElement) topbarSize.observe(inner);
  }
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
