import { useRef, useState, useSyncExternalStore } from 'react';
import { setSoundEnabled, soundEnabled, subscribeSound } from './sound';
import { createPortal } from 'react-dom';
import { fmt } from '../domain/scoring';
import { CategoryIcon, Icon, type IconName } from './icons';
import { Empty, Modal, useApp } from './ui';

export const APP_VERSION = __APP_VERSION__;

export type QuickKind =
  'habit' | 'task' | 'reward' | 'request' | 'update' | 'goal' | 'family-goal' | 'project' | 'core';

export const QUICK_TITLE: Record<QuickKind, string> = {
  habit: 'Add a habit',
  task: 'Add a bonus task',
  reward: 'Add a reward',
  request: 'Request a reward',
  update: 'Update a bonus task',
  goal: 'Choose a reward goal',
  'family-goal': 'Add a goal',
  project: 'Add a project',
  core: 'Add a core task',
};

const REVIEWER: [QuickKind, IconName, string, string][] = [
  ['habit', 'habits', 'Habit', 'Add a new habit'],
  ['task', 'task', 'Bonus task', 'A one-time job'],
  ['reward', 'rewards', 'Reward', 'Something to earn'],
  ['family-goal', 'target', 'Goal', 'Something you are working toward'],
  ['project', 'note', 'Project', 'A job you check day by day'],
  ['core', 'check', 'Core task', 'Required before the day’s points count'],
];
const LEARNER: [QuickKind, IconName, string, string][] = [
  ['request', 'rewards', 'Request a reward', 'Ask for something you earned'],
  ['update', 'task', 'Update a bonus task', 'Show how a one-time job is going'],
  ['goal', 'target', 'Choose a reward goal', 'Pick what you’re saving for'],
  ['project', 'note', 'Project', 'Start a project you can check each day'],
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
                  type="button"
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
            <span className="person">
              <CategoryIcon category={t.category} name={t.name} picture={t.picture} />
              <span>
                <strong>{t.name}</strong>
                <br />
                <small className="muted">
                  {fmt(t.points)} pts · {t.status === 'Done' ? 'Waiting for approval' : t.status}
                </small>
              </span>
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
              <CategoryIcon category={r.category} name={r.name} picture={r.picture} />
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
  { id: 'classic', name: 'Classic', brand: '#14284b', accent: '#0b6e69', wash: '#f2f6f7' },
  { id: 'pond', name: 'Pond', brand: '#0a4f4c', accent: '#0f6e6a', wash: '#e7f4f3' },
  { id: 'ember', name: 'Ember', brand: '#7a3226', accent: '#9a3f2f', wash: '#f8eeeb' },
  { id: 'grove', name: 'Grove', brand: '#174f2c', accent: '#1f6b3a', wash: '#eaf4ec' },
  { id: 'iris', name: 'Iris', brand: '#43358a', accent: '#5b4bb0', wash: '#f0edf8' },
  { id: 'slate', name: 'Slate', brand: '#2f3c4e', accent: '#3d4c63', wash: '#eef1f4' },
  { id: 'honey', name: 'Honey', brand: '#6a450c', accent: '#8a5a12', wash: '#f7f0e0' },
  { id: 'bloom', name: 'Bloom', brand: '#7a3054', accent: '#9a3d68', wash: '#f8edf2' },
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
  pond: { light: '#0a4f4c', dark: '#0f3f3d' },
  ember: { light: '#7a3226', dark: '#5a261e' },
  grove: { light: '#174f2c', dark: '#143d24' },
  iris: { light: '#43358a', dark: '#322a6c' },
  slate: { light: '#2f3c4e', dark: '#232c3a' },
  honey: { light: '#6a450c', dark: '#4a320c' },
  bloom: { light: '#7a3054', dark: '#5a2440' },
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
      <small>A Done mark still shows on the habit and in the message at the top.</small>
    </label>
  );
}

export function PaletteChoice() {
  const current = useTheme().split(':')[2] as Palette;
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const choose = (index: number) => {
    const next = (index + PALETTES.length) % PALETTES.length;
    setPalette(PALETTES[next].id);
    buttons.current[next]?.focus();
  };
  return (
    <fieldset className="palette-choice">
      <legend>Color palette</legend>
      <div className="palette-grid" role="radiogroup" aria-label="Color palette">
        {PALETTES.map((p, index) => (
          <button
            key={p.id}
            ref={(el) => {
              buttons.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={current === p.id}
            tabIndex={current === p.id ? 0 : -1}
            className="palette-swatch"
            onClick={() => setPalette(p.id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                e.preventDefault();
                choose(index + 1);
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault();
                choose(index - 1);
              } else if (e.key === 'Home') {
                e.preventDefault();
                choose(0);
              } else if (e.key === 'End') {
                e.preventDefault();
                choose(PALETTES.length - 1);
              }
            }}
          >
            <span className="palette-dots" aria-hidden>
              <span className="palette-dot" style={{ background: p.brand }} />
              <span className="palette-dot" style={{ background: p.accent }} />
              <span className="palette-dot" style={{ background: p.wash }} />
            </span>
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
