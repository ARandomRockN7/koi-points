import {
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { Ledger } from '../domain/scoring';
import type { TickTickStatus } from './TickTick';
import type { Profile } from '../domain/types';
import type { ReviewState } from '../domain/review';
import type { AppState, CommandResult, User } from './api';
import { DECLINE_PHOTO_LIMIT, PHOTO_ACCEPT, preparePhoto } from './photos';

export type View =
  'today' | 'progress' | 'log' | 'rewards' | 'family' | 'habits' | 'tasks' | 'chores' | 'projects' | 'inbox';

export interface Ctx {
  user: User;
  setUser: (user: User) => void;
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
  openRewardGroup: (id: string) => void;
  rewardGroup: string | null;
  clearRewardTarget: () => void;
  openHabitProgress: (habitId: string, date: string) => void;
  progressHabit: string | null;
  clearProgressHabit: () => void;
  pageAdd: boolean;
  pickQuick: (kind: import('./Extras').QuickKind) => void;
  openQueue: () => void;
  queueIntent: boolean;
  clearQueueIntent: () => void;
  learnerId: string;
  setLearnerId: (id: string) => void;
}

export const AppCtx = createContext<Ctx>(null!);
export const useApp = () => useContext(AppCtx);

export function WorkspaceTag() {
  return <span className="ws-tag personal">Family workspace</span>;
}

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
          {title && (
            <h2 tabIndex={className.includes('needs-you') || id === 'approved-rewards' ? -1 : undefined}>
              {title}
            </h2>
          )}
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

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const described = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const child = isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: (children as ReactElement<{ id?: string }>).props.id ?? id,
        'aria-describedby': described,
        'aria-invalid': error ? true : undefined,
      })
    : children;
  return (
    <label className="field">
      <span>{label}</span>
      {child}
      {hint && <small id={hintId}>{hint}</small>}
      {error && (
        <small id={errorId} className="field-error">
          {error}
        </small>
      )}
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
  locked = false,
  className,
  children,
}: {
  submit: string;
  onSubmit: () => Promise<CommandResult | null>;
  onDone?: () => void;
  confirm?: string;
  danger?: boolean;
  locked?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const { busy, lastError, submitting } = useApp();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const [validated, setValidated] = useState(false);
  const errorId = useId();
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      className={`form ${className ?? ''} ${error ? 'has-error' : ''} ${validated ? 'was-validated' : ''}`}
      aria-describedby={error ? errorId : undefined}
      onInvalidCapture={(e) => {
        setValidated(true);
        // Reveal fields tucked inside a collapsed section so their message can be seen.
        for (
          let el = (e.target as HTMLElement).parentElement;
          el && el !== form.current;
          el = el.parentElement
        )
          if (el instanceof HTMLDetailsElement) el.open = true;
        const first = form.current?.querySelector<HTMLElement>(':invalid');
        first?.focus();
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (locked) return;
        setValidated(true);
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
      <div className="form-fields">
        {children}
        {confirm && (
          <label className="check">
            <input
              type="checkbox"
              required
              disabled={locked}
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
            />
            <span>{confirm}</span>
          </label>
        )}
        {error && (
          <p className="alert error" role="alert" id={errorId}>
            <span aria-hidden>⚠ </span>
            {error}
          </p>
        )}
      </div>
      <div className="form-actions">
        <button
          className={`btn ${danger ? 'danger' : 'primary'}`}
          disabled={locked || busy || (!!confirm && !checked)}
        >
          {busy ? 'Saving…' : submit}
        </button>
      </div>
    </form>
  );
}

/** Optional photos using the same JPEG/PNG/WebP handling as profile photos. */
export function IncludeMedia({
  photos,
  onChange,
  disabled,
}: {
  photos: string[];
  onChange: (photos: string[]) => void;
  disabled?: boolean;
}) {
  const [error, setError] = useState('');
  const [preparing, setPreparing] = useState(false);
  return (
    <section className="include-media" aria-labelledby="include-media-title">
      <h3 id="include-media-title">Include media</h3>
      <p className="small muted">Photos are optional. You can add up to {DECLINE_PHOTO_LIMIT}.</p>
      {photos.length > 0 && (
        <ul className="media-thumbs">
          {photos.map((src, i) => (
            <li key={`${i}-${src.slice(-12)}`}>
              <img src={src} alt={`Attached photo ${i + 1}`} />
              <button
                type="button"
                className="btn small"
                disabled={disabled || preparing}
                onClick={() => onChange(photos.filter((_, j) => j !== i))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {photos.length < DECLINE_PHOTO_LIMIT && (
        <label className="btn small">
          Add photo
          <input
            className="sr-only"
            type="file"
            accept={PHOTO_ACCEPT}
            disabled={disabled || preparing}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              try {
                setError('');
                setPreparing(true);
                onChange([...photos, await preparePhoto(file)]);
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setPreparing(false);
              }
            }}
          />
        </label>
      )}
      {preparing && <span role="status">Preparing photo…</span>}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
    </section>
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

export function scrollPageTop() {
  window.scrollTo({ top: 0 });
  const main = document.querySelector('.main');
  if (main instanceof HTMLElement) main.scrollTo({ top: 0 });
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
  if (cats.length < 2) return null;
  if (cats.length > 8)
    return (
      <select aria-label="Filter by category" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">All categories</option>
        {cats.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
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
  id,
  label,
  value,
  options,
  onChange,
  small,
}: {
  id: string;
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  small?: boolean;
}) {
  const move = (next: T) => {
    onChange(next);
    requestAnimationFrame(() => document.getElementById(`${id}-tab-${next}`)?.focus());
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = options.findIndex((o) => o.value === value);
    if (i < 0) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const n = e.key === 'ArrowRight' ? (i + 1) % options.length : (i - 1 + options.length) % options.length;
      move(options[n].value);
    } else if (e.key === 'Home') {
      e.preventDefault();
      move(options[0].value);
    } else if (e.key === 'End') {
      e.preventDefault();
      move(options[options.length - 1].value);
    }
  };
  return (
    <div className={`tabs ${small ? 'small' : ''}`} role="tablist" aria-label={label} onKeyDown={onKey}>
      {options.map((o) => {
        const selected = value === o.value;
        return (
          <button
            key={o.value}
            id={`${id}-tab-${o.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${id}-panel-${o.value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  id,
  value,
  selected,
  children,
}: {
  id: string;
  value: string;
  selected: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${id}-panel-${value}`}
      aria-labelledby={`${id}-tab-${value}`}
      hidden={!selected}
      tabIndex={selected ? 0 : undefined}
    >
      {selected ? children : null}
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
      <div className="form">{children}</div>
    </details>
  );
}

export function Avatar({ name, photo }: { name: string; photo?: string | null }) {
  return (
    <span className="avatar" aria-hidden>
      {photo ? <img src={photo} alt="" /> : (name.trim()[0] ?? '?').toUpperCase()}
    </span>
  );
}
