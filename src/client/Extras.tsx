import { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { formatDate, localToday, systemClock } from '../domain/dates';
import { fmt } from '../domain/scoring';
import { CHANGELOG, LAUNCH_DATE, type Release } from './changelog';
import { CategoryIcon, Icon, type IconName } from './icons';
import { Empty, Modal, useApp } from './ui';

export const APP_VERSION = __APP_VERSION__;
export const launched = () => localToday(systemClock) >= LAUNCH_DATE;

export type QuickKind = 'habit' | 'daily' | 'chore' | 'task' | 'reward' | 'request' | 'update' | 'goal';

export const QUICK_TITLE: Record<QuickKind, string> = {
  habit: 'Add a habit',
  daily: 'Add a daily task',
  chore: 'Add a chore',
  task: 'Add a task',
  reward: 'Add a reward',
  request: 'Request a reward',
  update: 'Update a task',
  goal: 'Choose a goal',
};

const REVIEWER: [QuickKind, IconName, string, string][] = [
  ['habit', 'habits', 'Habit', 'A practice to keep doing'],
  ['daily', 'task', 'Daily task', 'A scheduled job to finish'],
  ['chore', 'note', 'Chore', 'A home job to finish'],
  ['task', 'calendar', 'Task', 'A one-time job'],
  ['reward', 'rewards', 'Reward', 'Something to earn'],
];
const LEARNER: [QuickKind, IconName, string, string][] = [
  ['request', 'rewards', 'Request a reward', 'Ask for something you earned'],
  ['update', 'task', 'Update a task', 'Show how a one-time job is going'],
  ['goal', 'target', 'Choose a goal', 'Pick what you’re saving for'],
];

export function PageAdd() {
  const { pageAdd, pickQuick } = useApp();
  if (!pageAdd) return null;
  return <QuickAdd onPick={pickQuick} />;
}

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
  if (kind === 'update') {
    const tasks = state.data.bonusTasks.filter((t) =>
      ['Not started', 'In progress', 'Done'].includes(t.status),
    );
    if (!tasks.length) return <Empty title="No open tasks">New tasks will show up here.</Empty>;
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
    return <Empty title="The wallet is on hold">A reviewer needs to fix a reward record first.</Empty>;
  const rewards = state.data.rewards
    .filter((r) => r.availability === 'Available')
    .sort((a, b) => a.cost - b.cost);
  if (!rewards.length) return <Empty title="No rewards available" />;
  return (
    <div className="choice-list">
      {rewards.map((r) => {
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
            <CategoryIcon category={r.category} icon={r.icon} photo={r.photo} />
            <span>
              <strong>{r.name}</strong>
              <small>
                {fmt(r.cost)} pts{goal ? ' · ★ Current goal' : ''}
              </small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const SEEN = 'khoi:seen-version';
const seenListeners = new Set<() => void>();
let seen = (() => {
  try {
    return localStorage.getItem(SEEN);
  } catch {
    return null;
  }
})();
function markSeen() {
  seen = APP_VERSION;
  try {
    localStorage.setItem(SEEN, APP_VERSION);
  } catch {}
  seenListeners.forEach((l) => l());
}
const subscribeSeen = (l: () => void) => {
  seenListeners.add(l);
  return () => seenListeners.delete(l);
};

function Changes({ r }: { r: Release }) {
  return (
    <ul className="changes">
      {r.changes.map((c) => (
        <li key={c.text}>
          <span className={`chip kind-${c.kind.toLowerCase()}`}>{c.kind}</span> {c.text}
        </li>
      ))}
    </ul>
  );
}

export function VersionBadge() {
  const [open, setOpen] = useState(false);
  const fresh = useSyncExternalStore(subscribeSeen, () => seen !== APP_VERSION);
  if (!launched())
    return (
      <span className="version" aria-label={`Version ${APP_VERSION}`}>
        v{APP_VERSION}
      </span>
    );
  const [latest, ...older] = CHANGELOG;
  return (
    <>
      <button
        className="version"
        onClick={() => {
          setOpen(true);
          markSeen();
        }}
        aria-label={`Version ${APP_VERSION}, v${APP_VERSION}${fresh ? ' New' : ''}, see what’s new`}
      >
        v{APP_VERSION}
        {fresh && (
          <span className="version-new">
            <span className="dot" aria-hidden /> New
          </span>
        )}
      </button>
      {open &&
        createPortal(
          <Modal title="What’s new" plain onClose={() => setOpen(false)}>
            <section className="release">
              <h3>
                Version {latest.version} <small className="muted">{formatDate(latest.date)}</small>
              </h3>
              <Changes r={latest} />
            </section>
            {older.map((r) => (
              <details key={r.version} className="release">
                <summary>
                  Version {r.version} <small className="muted">{formatDate(r.date)}</small>
                </summary>
                <Changes r={r} />
              </details>
            ))}
          </Modal>,
          document.body,
        )}
    </>
  );
}

export type Theme = 'system' | 'light' | 'dark';
const KEY = 'khoi:theme';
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

export function applyTheme() {
  const dark = theme === 'dark' || (theme === 'system' && media().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#102d40' : '#102d40');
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
export function initTheme() {
  applyTheme();
  media().addEventListener('change', applyTheme);
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const useTheme = () =>
  useSyncExternalStore(subscribe, () => `${theme}:${document.documentElement.dataset.theme}`);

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
    <label className="field theme-choice">
      <span>Appearance</span>
      <select value={choice} onChange={(e) => setTheme(e.target.value as Theme)}>
        <option value="system">System (match this device)</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
