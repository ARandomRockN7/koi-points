import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { Ledger } from '../domain/scoring';
import type { TickTickStatus } from './TickTick';
import type { Profile } from '../domain/types';
import type { ReviewState } from '../domain/review';
import type { AppState, CommandResult, User } from './api';

export type View = 'today' | 'progress' | 'log' | 'plans' | 'rewards' | 'family' | 'habits';

export interface Ctx {
  user: User;
  profile: Profile;
  state: AppState;
  ledger: Ledger;
  today: string;
  canMark: boolean;
  isReviewer: boolean;
  busy: boolean;
  lastError: { current: string };
  /** The form currently submitting, so a toast Retry can finish that form. */
  submitting: { current: (() => boolean) | null };
  run: (
    type: string,
    args?: Record<string, unknown>,
    opts?: { quiet?: boolean },
  ) => Promise<CommandResult | null>;
  setState: (s: AppState) => void;
  notify: (msg: string, kind?: 'ok' | 'error') => void;
  go: (v: View) => void;
  date: string;
  setDate: (d: string) => void;
  openDay: (d: string, habitId?: string) => void;
  focusHabit: string | null;
  review: ReviewState;
  setReview: (r: ReviewState) => void;
  requestReward: (id: string) => void;
  addHabit: () => void;
  ticktick: boolean;
  tickTickStatus: TickTickStatus | null;
  openReward: (key: string) => void;
  focusReward: string | null;
  openHabitProgress: (habitId: string, date: string) => void;
  progressHabit: string | null;
  clearProgressHabit: () => void;
}

export const AppCtx = createContext<Ctx>(null!);
export const useApp = () => useContext(AppCtx);

export const profileName = (p: Profile) => (p === 'practice' ? 'Testing' : 'Live');

export function WorkspaceTag() {
  const { profile } = useApp();
  return (
    <span className={`ws-tag ${profile}`}>
      {profile === 'practice' ? 'Testing workspace' : 'Live workspace'}
    </span>
  );
}

/** Stops the browser password manager from treating a title as a saved login. */
export const TITLE_FIELD = {
  name: 'title',
  autoComplete: 'off',
  autoCorrect: 'off',
  spellCheck: false,
  'aria-label': 'Title',
} as const;

export function Panel({
  title,
  action,
  children,
  className = '',
  id,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section className={`panel ${className}`} id={id}>
      {(title || action) && (
        <header className="panel-head">
          {title && <h2>{title}</h2>}
          {action}
        </header>
      )}
      <div className="panel-body">{children}</div>
    </section>
  );
}

const openDialogs: HTMLDialogElement[] = [];
const dialogListeners = new Set<() => void>();
const dialogsChanged = () => dialogListeners.forEach((l) => l());
const subscribeDialogs = (l: () => void) => {
  dialogListeners.add(l);
  return () => dialogListeners.delete(l);
};
/** The topmost open dialog, so feedback can be shown above it. */
export const useTopDialog = () => useSyncExternalStore(subscribeDialogs, () => openDialogs.at(-1) ?? null);

export function Modal({
  title,
  onClose,
  children,
  wide,
  plain,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  plain?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    d.showModal();
    openDialogs.push(d);
    dialogsChanged();
    return () => {
      openDialogs.splice(openDialogs.indexOf(d), 1);
      dialogsChanged();
      d.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'wide' : ''}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <h2 id={id}>{title}</h2>
          {!plain && <WorkspaceTag />}
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Bar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      className="bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function StatTiles({
  items,
  testid,
}: {
  items: { label: string; value: string; testid?: string }[];
  testid?: string;
}) {
  return (
    <dl className="tiles glance-stats info-tiles" data-testid={testid}>
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd data-testid={item.testid}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

/** A form that runs a command and shows failures inline. */
export function CommandForm({
  submit,
  onSubmit,
  onDone,
  confirm,
  danger,
  children,
}: {
  submit: string;
  onSubmit: () => Promise<CommandResult | null>;
  onDone?: () => void;
  confirm?: string;
  danger?: boolean;
  children?: ReactNode;
}) {
  const { busy, lastError, submitting } = useApp();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const errorId = useId();
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      className={`form ${error ? 'has-error' : ''}`}
      autoComplete="off"
      aria-describedby={error ? errorId : undefined}
      onInvalidCapture={(e) => {
        // Reveal fields tucked inside a collapsed section so their message can be seen.
        for (
          let el = (e.target as HTMLElement).parentElement;
          el && el !== form.current;
          el = el.parentElement
        )
          if (el instanceof HTMLDetailsElement) el.open = true;
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        lastError.current = '';
        const retry = () => {
          if (!form.current?.isConnected) return false;
          form.current.requestSubmit();
          return true;
        };
        submitting.current = retry;
        let r: CommandResult | null;
        try {
          r = await onSubmit();
        } finally {
          if (submitting.current === retry) submitting.current = null;
        }
        if (r) onDone?.();
        else setError(lastError.current);
      }}
    >
      {children}
      {confirm && (
        <label className="check">
          <input type="checkbox" required checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          <span>{confirm}</span>
        </label>
      )}
      {error && (
        <p className="alert error" role="alert" id={errorId}>
          <span aria-hidden>⚠ </span>
          {error}
        </p>
      )}
      <div className="form-actions">
        <button
          className={`btn ${danger ? 'danger' : 'primary'}`}
          disabled={busy || (!!confirm && !checked)}
          aria-busy={busy || undefined}
        >
          {busy ? 'Saving…' : submit}
        </button>
      </div>
    </form>
  );
}

export function useForm<T extends Record<string, any>>(initial: T) {
  const [v, setV] = useState(initial);
  const bind = (k: keyof T) => ({
    value: v[k] ?? '',
    onChange: (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value })),
  });
  return { v, setV, bind };
}

export const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

/** Remembers a view preference for this browser session. */
export function useSession<T>(key: string, initial: T | (() => T)) {
  const { profile } = useApp();
  const k = `khoi:${profile}:${key}`;
  const [v, setV] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(k);
      if (raw !== null) return JSON.parse(raw) as T;
    } catch {}
    return typeof initial === 'function' ? (initial as () => T)() : initial;
  });
  const set = (next: T) => {
    setV(next);
    try {
      sessionStorage.setItem(k, JSON.stringify(next));
    } catch {}
  };
  return [v, set] as const;
}

export function useNarrow(px = 760) {
  const q = `(max-width: ${px}px)`;
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [q]);
  return on;
}

export function Chips<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className="filter-chip"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function CategoryFilter({
  cats,
  value,
  onChange,
}: {
  cats: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const narrow = useNarrow();
  if (cats.length < 2) return null;
  if (narrow || cats.length > 8)
    return (
      <label className="field category-filter">
        <span>Category</span>
        <select aria-label="Filter by category" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <Chips
      label="Filter by category"
      value={value}
      onChange={onChange}
      options={[{ value: '', label: 'All' }, ...cats.map((c) => ({ value: c, label: c }))]}
    />
  );
}

export function Tabs<T extends string>({
  label,
  value,
  options,
  onChange,
  small,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  const move = (next: number, root: HTMLElement) => {
    const i = (next + options.length) % options.length;
    onChange(options[i].value);
    const tabs = root.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs[i]?.focus();
  };
  return (
    <div
      className={`tabs ${small ? 'small' : ''}`}
      role="tablist"
      aria-label={label}
      onKeyDown={(e) => {
        const i = options.findIndex((o) => o.value === value);
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          move(i + 1, e.currentTarget);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          move(i - 1, e.currentTarget);
        } else if (e.key === 'Home') {
          e.preventDefault();
          move(0, e.currentTarget);
        } else if (e.key === 'End') {
          e.preventDefault();
          move(options.length - 1, e.currentTarget);
        }
      }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Steps({ steps, at, label }: { steps: string[]; at: number; label: string }) {
  return (
    <ol className="steps" aria-label={label}>
      {steps.map((s, i) => (
        <li
          key={s}
          className={i < at ? 'past' : i === at ? 'now' : ''}
          aria-current={i === at ? 'step' : undefined}
        >
          <span className="step-dot" aria-hidden>
            {i < at ? '✓' : i + 1}
          </span>
          <span>{s}</span>
        </li>
      ))}
    </ol>
  );
}

export function Presets({
  values,
  current,
  onPick,
}: {
  values: number[];
  current: string;
  onPick: (v: string) => void;
}) {
  return (
    <div className="presets" role="group" aria-label="Quick amounts">
      {values.map((n) => (
        <button
          key={n}
          type="button"
          className="filter-chip"
          aria-pressed={current === String(n)}
          onClick={() => onPick(String(n))}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

export function MoreOptions({ children, open }: { children: ReactNode; open?: boolean }) {
  return (
    <details className="more-options" open={open || undefined}>
      <summary>More options</summary>
      <div className="form more-options-fields">{children}</div>
    </details>
  );
}

export function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar" aria-hidden>
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  );
}
