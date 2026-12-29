import { useState, useSyncExternalStore } from 'react';
import { setSoundEnabled, soundEnabled, subscribeSound } from './sound';
import { createPortal } from 'react-dom';
import { fmt } from '../domain/scoring';
import { CategoryIcon, Icon, type IconName } from './icons';
import { Empty, Modal, useApp } from './ui';

export const APP_VERSION = __APP_VERSION__;

export type QuickKind = 'habit' | 'task' | 'reward' | 'request' | 'update' | 'goal';

export const QUICK_TITLE: Record<QuickKind, string> = {
  habit: 'Add a habit',
  task: 'Add a bonus task',
  reward: 'Add a reward',
  request: 'Request a reward',
  update: 'Update a bonus task',
  goal: 'Choose a goal',
};

const REVIEWER: [QuickKind, IconName, string, string][] = [
  ['habit', 'habits', 'Habit', 'Repeats every day'],
  ['task', 'task', 'Bonus task', 'A one-time job'],
  ['reward', 'rewards', 'Reward', 'Something to earn'],
];
const LEARNER: [QuickKind, IconName, string, string][] = [
  ['request', 'rewards', 'Request a reward', 'Ask for something you earned'],
  ['update', 'task', 'Update a bonus task', 'Show how a one-time job is going'],
  ['goal', 'target', 'Choose a goal', 'Pick what you’re saving for'],
];

export function QuickAdd({ onPick }: { onPick: (k: QuickKind) => void }) {
  const { isReviewer } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="quick-add"
        aria-haspopup="dialog"
        aria-label="Add something"
        onClick={(e) => {
          e.currentTarget.focus();
          setOpen(true);
        }}
      >
        <Icon name="plus" size={22} />
        <span className="quick-label">Add</span>
      </button>
      {open &&
        createPortal(
          <Modal title="What would you like to do?" onClose={() => setOpen(false)}>
            <div className="choice-list">
              {(isReviewer ? REVIEWER : LEARNER).map(([k, icon, name, hint]) => (
                <button
                  key={k}
                  className="choice-tile"
                  aria-label={name}
                  aria-describedby={`quick-${k}`}
                  onClick={() => {
                    setOpen(false);
                    onPick(k);
                  }}
                >
                  <span className="choice-icon">
                    <Icon name={icon} size={22} />
                  </span>
                  <span>
                    <strong>{name}</strong>
                    <small id={`quick-${k}`}>{hint}</small>
                  </span>
                </button>
              ))}
            </div>
          </Modal>,
          document.body,
        )}
    </>
  );
}

export function LearnerQuick({ kind, onDone }: { kind: QuickKind; onDone: () => void }) {
  const { state, ledger, run, busy, requestReward } = useApp();
  const [page, setPage] = useState(0);
  if (kind === 'update') {
    const tasks = state.data.bonusTasks.filter((t) =>
      ['Not started', 'In progress', 'Done'].includes(t.status),
    );
    if (!tasks.length) return <Empty title="No open bonus tasks">New bonus tasks will show up here.</Empty>;
    const move = async (id: string, status: string) =>
      (await run('task.progress', { id, status })) && onDone();
    return (
      <ul className="plain divided">
        {tasks.map((t) => (
          <li key={t.id} className="lib-row">
            <span>
              <strong>{t.name}</strong>
              <br />
              <small className="muted">
                {fmt(t.points)} pts · {t.status === 'Done' ? 'Waiting for approval' : t.status}
              </small>
            </span>
            <span className="row">
              {t.status === 'Not started' && (
                <button className="btn small" disabled={busy} onClick={() => move(t.id, 'In progress')}>
                  Start
                </button>
              )}
              {t.status === 'Done' ? (
                <button className="btn small" disabled={busy} onClick={() => move(t.id, 'In progress')}>
                  Back to in progress
                </button>
              ) : (
                <button className="btn small primary" disabled={busy} onClick={() => move(t.id, 'Done')}>
                  Mark done
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (kind === 'request' && !ledger.wallet.usable)
    return <Empty title="The wallet is on hold">A family reviewer needs to fix a reward record first.</Empty>;
  const rewards = state.data.rewards
    .filter((r) => r.availability === 'Available')
    .sort((a, b) => a.cost - b.cost);
  const pages = Math.max(1, Math.ceil(rewards.length / 6));
  const shown = rewards.slice(page * 6, page * 6 + 6);
  if (!rewards.length) return <Empty title="No rewards available" />;
  return (
    <div className="stack">
      <div className="choice-list">
        {shown.map((r) => {
          const goal = state.data.settings.selectedRewardId === r.id;
          return (
            <button
              key={r.id}
              className="choice-tile"
              disabled={kind === 'goal' && (busy || goal)}
              onClick={async () => {
                if (kind === 'request') {
                  onDone();
                  requestReward(r.id);
                } else if (await run('goal.select', { rewardId: r.id })) onDone();
              }}
            >
              <CategoryIcon category={r.category} name={r.name} />
              <span>
                <strong>{r.name}</strong>
                <small>
                  {fmt(r.cost)} pts{goal ? ' · Current goal' : ''}
                </small>
              </span>
            </button>
          );
        })}
      </div>
      {pages > 1 && (
        <div className="pager">
          <button className="btn small" disabled={page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>
            Page {page + 1} of {pages}
          </span>
          <button className="btn small" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </div>
  );
}

export function VersionBadge() {
  return (
    <span className="version" aria-label={`Version ${APP_VERSION}`}>
      {APP_VERSION}
    </span>
  );
}

export type Theme = 'system' | 'light' | 'dark';
export const PALETTES = [
  { id: 'classic', name: 'Classic', swatch: '#14284b' },
  { id: 'pond', name: 'Pond', swatch: '#0f6e6a' },
  { id: 'ember', name: 'Ember', swatch: '#9a3f2f' },
  { id: 'grove', name: 'Grove', swatch: '#1f6b3a' },
  { id: 'iris', name: 'Iris', swatch: '#5b4bb0' },
  { id: 'slate', name: 'Slate', swatch: '#3d4c63' },
  { id: 'honey', name: 'Honey', swatch: '#8a5a12' },
  { id: 'bloom', name: 'Bloom', swatch: '#9a3d68' },
] as const;
export type Palette = (typeof PALETTES)[number]['id'];
const KEY = 'khoi:theme';
const PALETTE_KEY = 'khoi:palette';
const PALETTE_IDS = new Set<string>(PALETTES.map((p) => p.id));
const media = () => window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function readTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}
let theme: Theme = readTheme();

function readPalette(): Palette {
  try {
    const p = localStorage.getItem(PALETTE_KEY);
    return p && PALETTE_IDS.has(p) ? (p as Palette) : 'classic';
  } catch {
    return 'classic';
  }
}
let palette: Palette = readPalette();

const THEME_COLORS: Record<Palette, { light: string; dark: string }> = {
  classic: { light: '#14284b', dark: '#1b2f52' },
  pond: { light: '#0f6e6a', dark: '#134e4b' },
  ember: { light: '#9a3f2f', dark: '#6e2e24' },
  grove: { light: '#1f6b3a', dark: '#1a4d2c' },
  iris: { light: '#5b4bb0', dark: '#3d3480' },
  slate: { light: '#3d4c63', dark: '#2a3548' },
  honey: { light: '#8a5a12', dark: '#5c3d0e' },
  bloom: { light: '#9a3d68', dark: '#6d2c4a' },
};

export function applyTheme() {
  const dark = theme === 'dark' || (theme === 'system' && media().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (palette === 'classic') delete document.documentElement.dataset.palette;
  else document.documentElement.dataset.palette = palette;
  const colors = THEME_COLORS[palette];
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? colors.dark : colors.light);
  listeners.forEach((l) => l());
}
export function setTheme(t: Theme) {
  theme = t;
  try {
    if (t === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, t);
  } catch {}
  applyTheme();
}
export function setPalette(next: Palette) {
  palette = next;
  try {
    if (next === 'classic') localStorage.removeItem(PALETTE_KEY);
    else localStorage.setItem(PALETTE_KEY, next);
  } catch {}
  applyTheme();
}
export function initTheme() {
  applyTheme();
  media().addEventListener('change', applyTheme);
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const useTheme = () =>
  useSyncExternalStore(subscribe, () => `${theme}:${document.documentElement.dataset.theme}:${palette}`);

export function ThemeToggle() {
  const [, shown] = useTheme().split(':');
  const dark = shown === 'dark';
  return (
    <button
      className="top-btn theme"
      aria-label="Dark mode"
      aria-pressed={dark}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      <Icon name={dark ? 'sun' : 'moon'} size={18} />
    </button>
  );
}

export function ThemeChoice() {
  const [choice] = useTheme().split(':');
  return (
    <>
      <label className="field theme-choice">
        <span>Appearance</span>
        <select value={choice} onChange={(e) => setTheme(e.target.value as Theme)}>
          <option value="system">System (match this device)</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <PaletteChoice />
      <SoundChoice />
    </>
  );
}

function SoundChoice() {
  const on = useSyncExternalStore(subscribeSound, soundEnabled, () => true);
  return (
    <label className="field sound-choice">
      <span>Success sound</span>
      <select
        aria-label="Success sound"
        value={on ? 'on' : 'off'}
        onChange={(e) => setSoundEnabled(e.target.value === 'on')}
      >
        <option value="on">On</option>
        <option value="off">Off</option>
      </select>
    </label>
  );
}

export function PaletteChoice() {
  const current = useTheme().split(':')[2] as Palette;
  return (
    <fieldset className="palette-choice">
      <legend>Color palette</legend>
      <div className="palette-grid" role="radiogroup" aria-label="Color palette">
        {PALETTES.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={current === p.id}
            className="palette-swatch"
            onClick={() => setPalette(p.id)}
          >
            <span className="palette-dot" style={{ background: p.swatch }} aria-hidden />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
