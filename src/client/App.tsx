import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { initialReview, type ReviewState } from '../domain/review';
import { fmt, Ledger } from '../domain/scoring';
import { isProfile, type Profile } from '../domain/types';
import { api, ApiError, newId, ROLE_LABEL, type AppState, type CommandResult, type User } from './api';
import { AuthScreen } from './Auth';
import { withMotion } from './motion';
import { Family, TaskForm } from './Family';
import {
  LearnerQuick,
  QUICK_TITLE,
  QuickAdd,
  ThemeChoice,
  ThemeToggle,
  VersionBadge,
  type QuickKind,
} from './Extras';
import { Icon, type IconName } from './icons';
import { monthOf } from '../domain/dates';
import { takeTickTickOutcome, TICKTICK_API, tickTickIssues, type TickTickStatus } from './TickTick';
import { HabitForm, Habits } from './Habits';
import { DailyLog } from './DailyLog';
import { Progress } from './Progress';
import { RequestForm, RewardForm, Rewards } from './Rewards';
import { Plans } from './Plans';
import { Today, Wallet } from './Today';
import { AppCtx, Avatar, Modal, profileName, useTopDialog, type Ctx, type View } from './ui';

interface SessionInfo {
  user: User | null;
  needsSetup: boolean;
  setupEnabled: boolean;
  storage: string;
}

export function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setError(null);
      setSession(await api<SessionInfo>('auth/session'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
    const out = () => setSession((s) => (s ? { ...s, user: null } : s));
    window.addEventListener('khoi:signed-out', out);
    return () => window.removeEventListener('khoi:signed-out', out);
  }, [load]);

  if (error) return <FullMessage title="Can’t open Khoi’s points" text={error} retry={load} />;
  if (!session) return <FullMessage title="Loading…" />;
  if (!session.user || location.hash.startsWith('#invite='))
    return (
      <AuthScreen
        info={session}
        onDone={() => {
          history.replaceState(null, '', location.pathname);
          load();
        }}
      />
    );
  return <Signed user={session.user} onSignOut={load} />;
}

function FullMessage({ title, text, retry }: { title: string; text?: string; retry?: () => void }) {
  return (
    <main className="center-screen">
      <div className="panel">
        <div className="panel-body">
          <h1>{title}</h1>
          {text && <p>{text}</p>}
          {retry && (
            <button className="btn primary" onClick={retry}>
              Try again
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

interface WsInfo {
  profile: Profile;
  initialized: boolean;
  handoff: boolean;
}

function Signed({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [list, setList] = useState<WsInfo[] | null>(null);
  const [integrations, setIntegrations] = useState<string[]>([]);
  const [profile, setProfile] = useState<Profile | null>(() => {
    if (new URLSearchParams(location.search).has('ticktick')) {
      sessionStorage.setItem('khoi:profile', 'personal');
      sessionStorage.setItem('khoi:personal:family-tab', JSON.stringify('settings'));
      return 'personal';
    }
    const p = sessionStorage.getItem('khoi:profile');
    return isProfile(p) ? p : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setError(null);
      const r = await api('workspaces');
      setList(r.workspaces);
      setIntegrations(r.integrations ?? []);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const choose = (p: Profile | null) => {
    if (p) sessionStorage.setItem('khoi:profile', p);
    else sessionStorage.removeItem('khoi:profile');
    setProfile(p);
    if (!p) load();
  };
  const signOut = async () => {
    sessionStorage.clear();
    await api('auth/logout', {}).catch(() => {});
    onSignOut();
  };

  if (profile)
    return (
      <Workspace
        key={profile}
        user={user}
        profile={profile}
        ticktick={profile === 'personal' && user.role !== 'viewer' && integrations.includes('ticktick')}
        onSwitch={() => choose(null)}
        onSignOut={signOut}
      />
    );
  if (error && !list) return <FullMessage title="Couldn’t load workspaces" text={error} retry={load} />;
  if (!list) return <FullMessage title="Loading…" />;

  const setup = async (p: Profile) => {
    setBusy(true);
    setError(null);
    try {
      await api(`workspaces/${p}/setup`, {});
      choose(p);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="center-screen">
      <div className="chooser">
        <h1>Hi, {user.name}</h1>
        <p>Choose a workspace.</p>
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        <div className="chooser-grid">
          {list.map((w) => (
            <section key={w.profile} className={`panel choice ${w.profile}`}>
              <div className="panel-body">
                <h2>{w.profile === 'personal' ? 'Khoi' : 'Practice'}</h2>
                <p>
                  {w.profile === 'personal'
                    ? 'Khoi’s real habits, points and rewards.'
                    : 'Sample activity from fall 2026 to explore safely. It never touches Khoi’s record.'}
                </p>
                {w.initialized ? (
                  <button className="btn primary" onClick={() => choose(w.profile)}>
                    Open {profileName(w.profile)}
                  </button>
                ) : user.role === 'reviewer' ? (
                  w.handoff ? (
                    <div className="row">
                      <button className="btn primary" disabled={busy} onClick={() => setup(w.profile)}>
                        Set up {profileName(w.profile)}
                      </button>
                      <button className="link small" onClick={() => choose(w.profile)}>
                        Restore or import a file
                      </button>
                    </div>
                  ) : (
                    <button className="btn primary" onClick={() => choose(w.profile)}>
                      Import data for {profileName(w.profile)}
                    </button>
                  )
                ) : (
                  <p className="muted">A family reviewer needs to set this up first.</p>
                )}
              </div>
            </section>
          ))}
        </div>
        <div className="row">
          <button className="btn ghost" onClick={signOut}>
            Sign out
          </button>
          <ThemeToggle />
          <VersionBadge />
        </div>
      </div>
    </main>
  );
}

interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'error';
  undo?: Record<string, unknown>;
  retry?: () => void;
}

const NAV: { view: View; label: string; icon: IconName }[] = [
  { view: 'today', label: 'Today', icon: 'today' },
  { view: 'progress', label: 'Progress', icon: 'progress' },
  { view: 'log', label: 'Log', icon: 'log' },
  { view: 'rewards', label: 'Rewards', icon: 'rewards' },
];

const MORE: { view: View; label: string; icon: IconName; blurb: string }[] = [
  { view: 'plans', label: 'Plans', icon: 'target', blurb: 'Goals, projects, and core tasks' },
  { view: 'habits', label: 'Habits', icon: 'habits', blurb: 'What each habit is worth' },
  { view: 'family', label: 'Review', icon: 'task', blurb: 'Requests, bonus tasks, and account' },
];

function readView(): View {
  const v = location.hash.slice(1) as View;
  return [...NAV.map((n) => n.view), ...MORE.map((n) => n.view)].includes(v) ? v : 'today';
}

function Workspace({
  user,
  profile,
  ticktick,
  onSwitch,
  onSignOut,
}: {
  user: User;
  profile: Profile;
  ticktick: boolean;
  onSwitch: () => void;
  onSignOut: () => void;
}) {
  const [state, setStateRaw] = useState<AppState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>(readView);
  const [date, setDateRaw] = useState<string>(() => sessionStorage.getItem(`khoi:${profile}:date`) ?? '');
  const [review, setReviewRaw] = useState<ReviewState>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`khoi:${profile}:review`) ?? '') as ReviewState;
    } catch {
      return initialReview;
    }
  });
  const [focusHabit, setFocusHabit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [requesting, setRequesting] = useState<string | null>(null);
  const [adding, setAdding] = useState<QuickKind | null>(null);
  const [sheet, setSheet] = useState<'wallet' | 'account' | 'more' | null>(null);
  const [focusReward, setFocusReward] = useState<string | null>(null);
  const [progressHabit, setProgressHabit] = useState<string | null>(null);
  const [toastHeld, setToastHeld] = useState(false);
  const [tickTickStatus, setTickTickStatus] = useState<TickTickStatus | null>(null);
  const told = useRef(new Set<string>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const shownView = useRef(view);
  const topDialog = useTopDialog();
  const inDoubt = useRef(new Map<string, string>());
  const busyRef = useRef(false);
  const inflight = useRef<Promise<unknown>>(Promise.resolve());
  const submitting = useRef<(() => boolean) | null>(null);
  const lastError = useRef('');
  const stateRef = useRef<AppState | null>(null);

  const setState = useCallback((s: AppState) => {
    const cur = stateRef.current;
    // Ignore a response that was produced before the state already shown.
    if (cur && s.data.settings.revision < cur.data.settings.revision) return;
    stateRef.current = s;
    setStateRaw(s);
  }, []);

  const load = useCallback(async () => {
    try {
      const s = await api<AppState>(`workspaces/${profile}/state`);
      const before = stateRef.current?.today;
      setState(s);
      setLoadError(null);
      setOnline(true);
      setDateRaw((d) => {
        if (!d) {
          const opening = s.data.settings.openingDate;
          return opening && opening <= s.today ? opening : s.today;
        }
        if (before && before !== s.today && d === before) {
          sessionStorage.removeItem(`khoi:${profile}:date`);
          return s.today;
        }
        return d;
      });
    } catch (e) {
      if (!stateRef.current) setLoadError((e as Error).message);
      else if ((e as ApiError).code === 'offline') setOnline(false);
    }
  }, [profile, setState]);

  useEffect(() => {
    load();
    const onHash = () => setView(readView());
    const off = () => setOnline(false);
    const on = () => {
      setOnline(true);
      load();
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('offline', off);
    window.addEventListener('online', on);
    const timer = setInterval(async () => {
      const cur = stateRef.current;
      if (!cur || busyRef.current || document.hidden) return;
      try {
        const r = await api(`workspaces/${profile}/revision`);
        setOnline(true);
        if (r.revision !== cur.data.settings.revision || r.today !== cur.today) load();
      } catch (e) {
        if ((e as ApiError).code === 'offline') setOnline(false);
      }
    }, 5000);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('offline', off);
      window.removeEventListener('online', on);
      clearInterval(timer);
    };
  }, [load, profile]);

  useEffect(() => {
    if (!toast || toast.kind === 'error' || toastHeld) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast, toastHeld]);
  useEffect(() => setToastHeld(false), [toast?.id]);

  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    if (view !== 'rewards') setFocusReward(null);
    if (view === 'today' && focusHabit) return;
    if (document.querySelector('dialog[open]')) return;
    const h = document.querySelector<HTMLElement>('#main h1');
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
  }, [view]);

  const notify = useCallback(
    (text: string, kind: 'ok' | 'error' = 'ok') => setToast({ id: Date.now(), text, kind }),
    [],
  );

  const send = useCallback(
    async (cmd: Record<string, unknown>, quiet = false): Promise<CommandResult | null> => {
      if (busyRef.current) return null;
      busyRef.current = true;
      setBusy(true);
      let release = () => {};
      inflight.current = new Promise<void>((r) => (release = r));
      const formRetry = cmd.type === 'checkin.set' ? null : submitting.current;
      const { requestId, ...body } = cmd;
      const key = JSON.stringify(body);
      try {
        const r = await api<{ result: CommandResult; state: AppState }>(`workspaces/${profile}/command`, cmd);
        inDoubt.current.delete(key);
        setState(r.state);
        setOnline(true);
        if (!quiet) setToast({ id: Date.now(), text: r.result.message, kind: 'ok', undo: r.result.undo });
        return r.result;
      } catch (e) {
        const err = e as ApiError;
        lastError.current = err.message;
        const transient = err.status === 0 || err.status >= 500;
        if (transient) inDoubt.current.set(key, requestId as string);
        else inDoubt.current.delete(key);
        if (err.code === 'offline') setOnline(false);
        setToast({
          id: Date.now(),
          text: transient ? `Not saved. ${err.message}` : err.message,
          kind: 'error',
          retry: transient
            ? () => {
                if (!formRetry?.()) send(cmd, quiet);
              }
            : undefined,
        });
        if (err.status === 409) load();
        return null;
      } finally {
        busyRef.current = false;
        setBusy(false);
        release();
      }
    },
    [profile, setState, load],
  );

  const run = useCallback<Ctx['run']>(
    (type, args = {}, opts) => {
      const body = { type, ...args };
      if (type === 'checkin.set' && stateRef.current) {
        const cur = stateRef.current;
        const date = String(args.date ?? '');
        const habitId = String(args.habitId ?? '');
        const status = (args.status ?? null) as 'Done' | 'Missed' | null;
        const ledger = new Ledger(cur.data, cur.today);
        const habit = ledger.habits.get(habitId);
        const prev = cur.data.checkins.find((c) => c.date === date && c.habitId === habitId);
        const points = status === 'Done' && habit ? ledger.pointsFor(habit, date) : null;
        const next = {
          ...cur,
          data: {
            ...cur.data,
            checkins: [
              ...cur.data.checkins.filter((c) => !(c.date === date && c.habitId === habitId)),
              {
                date,
                habitId,
                dayId: prev?.dayId ?? date,
                entryId: prev?.entryId ?? null,
                status,
                capturedPoints: points,
                notes: prev?.notes ?? null,
                sourceCell: prev?.sourceCell ?? null,
                updatedAt: prev?.updatedAt ?? null,
              },
            ],
          },
        };
        stateRef.current = next;
        setStateRaw(next);
      }
      const go = () => {
        // Resubmitting after a lost response reuses the same ID, so it applies once.
        const requestId = inDoubt.current.get(JSON.stringify(body)) ?? newId();
        return send({ ...body, requestId }, opts?.quiet);
      };
      if (type !== 'checkin.set') return go();
      // Check-ins tapped in quick succession are saved one after another.
      const next = queue.current.then(async () => {
        while (busyRef.current) await inflight.current;
        return go();
      });
      queue.current = next;
      return next;
    },
    [send],
  );

  const go = useCallback((v: View) => {
    withMotion(() => {
      setSheet(null);
      location.hash = v;
      setView(v);
    });
    window.scrollTo({ top: 0 });
  }, []);
  const setDate = useCallback(
    (d: string) => {
      setDateRaw(d);
      sessionStorage.setItem(`khoi:${profile}:date`, d);
    },
    [profile],
  );
  const setReview = useCallback(
    (r: ReviewState) => {
      setReviewRaw(r);
      sessionStorage.setItem(`khoi:${profile}:review`, JSON.stringify(r));
    },
    [profile],
  );

  const ledger = useMemo(() => (state ? new Ledger(state.data, state.today) : null), [state]);
  const ready = !!state?.data.settings.initialized;

  useEffect(() => {
    if (profile !== 'personal') return;
    const o = takeTickTickOutcome();
    if (o) notify(o.text, o.ok ? 'ok' : 'error');
  }, [profile, notify]);

  useEffect(() => {
    if (!ticktick || !ready) return;
    let live = true;
    const refresh = async () => {
      try {
        const s = await api<TickTickStatus>(TICKTICK_API);
        if (live) setTickTickStatus(s);
        return s;
      } catch {
        return null;
      }
    };
    const sync = async () => {
      if (document.hidden || busyRef.current) return;
      let failure = '';
      try {
        const r = await api(`${TICKTICK_API}/sync`, { auto: true });
        if (r.state) setState(r.state);
        if (r.result?.marked || r.result?.bonuses || r.result?.flagged) notify(r.result.message);
        if (!r.result?.skipped) window.dispatchEvent(new Event('khoi:ticktick'));
      } catch (e) {
        failure = (e as Error).message;
        window.dispatchEvent(new Event('khoi:ticktick'));
      }
      const s = await refresh();
      const problem = s?.needsReconnect ? 'TickTick access has expired. Reconnect it in Review.' : failure;
      // Mention each problem once per visit; Family keeps showing it.
      if (live && problem && !told.current.has(problem)) {
        told.current.add(problem);
        notify(s?.needsReconnect ? problem : `TickTick sync failed. ${problem}`, 'error');
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('khoi:ticktick', refresh);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('khoi:ticktick', refresh);
    };
  }, [ticktick, ready, setState, notify]);

  if (loadError) return <FullMessage title="Couldn’t load this workspace" text={loadError} retry={load} />;
  if (!state || !ledger) return <FullMessage title="Loading…" />;

  const isReviewer = user.role === 'reviewer';
  const ctx: Ctx = {
    user,
    profile,
    state,
    ledger,
    today: state.today,
    canMark: user.role !== 'viewer',
    isReviewer,
    busy,
    lastError,
    submitting,
    run,
    setState,
    notify,
    go,
    date: date || state.today,
    setDate: (d) => {
      setFocusHabit(null);
      setDate(d);
    },
    openDay: (d, h) => {
      setDate(d);
      setFocusHabit(h ?? null);
      go('today');
    },
    focusHabit,
    review,
    setReview,
    requestReward: setRequesting,
    addHabit: () => setAdding('habit'),
    ticktick,
    tickTickStatus,
    openReward: (key) => {
      setFocusReward(key);
      go('rewards');
    },
    focusReward,
    openHabitProgress: (id, d) => {
      setReview({
        month: monthOf(d) === monthOf(state.today) ? null : monthOf(d),
        view: 'month',
        meeting: false,
      });
      setProgressHabit(id);
      go('progress');
    },
    progressHabit,
    clearProgressHabit: () => setProgressHabit(null),
  };

  const initialized = state.data.settings.initialized;
  const pending =
    state.data.purchases.filter((p) => p.status === 'Requested').length +
    state.data.bonusTasks.filter((t) => t.status === 'Done').length +
    tickTickIssues(tickTickStatus).length;

  return (
    <AppCtx.Provider value={ctx}>
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to content
      </a>
      <header className={`topbar ${profile}`}>
        <div className="topbar-inner">
          <span className="brand">Khoi’s points</span>
          <button className={`ws-switch ${profile}`} onClick={onSwitch} title="Switch workspace">
            {profile === 'practice' ? (
              <>
                PRACTICE<span className="ws-extra"> · sample data</span>
              </>
            ) : (
              'Khoi'
            )}
            <span aria-hidden> ▾</span>
            <span className="sr-only">, switch workspace</span>
          </button>
          {initialized && (
            <button
              className="top-balance"
              aria-haspopup="dialog"
              title="Show wallet details"
              onClick={() => setSheet('wallet')}
            >
              {ledger.wallet.usable ? `${fmt(ledger.wallet.available)} pts` : 'Wallet on hold'}
            </button>
          )}
          <span className="save-state" role="status">
            {busy ? 'Saving…' : !online ? 'Offline' : ''}
          </span>
          <span className={`top-tools ${initialized ? '' : 'push'}`}>
            <ThemeToggle />
            <button
              className="account-chip"
              aria-label={`Your account, ${user.name}`}
              aria-haspopup="dialog"
              onClick={() => setSheet('account')}
            >
              <Avatar name={user.name} />
              <span className="account-chip-text">
                <strong>{user.name}</strong>
                <small>{ROLE_LABEL[user.role]}</small>
              </span>
            </button>
          </span>
        </div>
      </header>
      <nav className="nav" aria-label="Main">
        {initialized && user.role !== 'viewer' && <QuickAdd onPick={setAdding} />}
        {NAV.map((n) => (
          <a
            key={n.view}
            href={`#${n.view}`}
            aria-current={view === n.view ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              go(n.view);
            }}
          >
            <span className="nav-icon" aria-hidden>
              <Icon name={n.icon} />
            </span>
            <span>{n.label}</span>
          </a>
        ))}
        <button
          type="button"
          className={`nav-more${MORE.some((n) => n.view === view) ? ' parent' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={sheet === 'more'}
          aria-current={MORE.some((n) => n.view === view) ? 'page' : undefined}
          onClick={() => setSheet('more')}
        >
          <span className="nav-icon" aria-hidden>
            <Icon name="more" />
          </span>
          <span>More</span>
          {isReviewer && pending > 0 && (
            <span className="badge">
              <span aria-hidden>{pending}</span>
              <span className="sr-only">, {pending} waiting</span>
            </span>
          )}
        </button>
        {MORE.filter((n) => n.view !== 'habits' || initialized).map((n) => (
          <a
            key={n.view}
            className="nav-more-link"
            href={`#${n.view}`}
            aria-current={view === n.view ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              go(n.view);
            }}
          >
            <span className="nav-icon" aria-hidden>
              <Icon name={n.icon} />
            </span>
            <span>{n.label}</span>
            {n.view === 'family' && isReviewer && pending > 0 && (
              <span className="badge">
                <span aria-hidden>{pending}</span>
                <span className="sr-only">, {pending} waiting</span>
              </span>
            )}
          </a>
        ))}
        <div className="nav-user">
          <button className="link" onClick={onSignOut}>
            Sign out
          </button>
          <VersionBadge />
        </div>
      </nav>
      <main id="main" className="main" tabIndex={-1} key={view}>
        {!online && (
          <div className="alert error" role="alert">
            You’re offline. Changes can’t be saved until the connection returns.{' '}
            <button className="link" onClick={load}>
              Retry
            </button>
          </div>
        )}
        {user.role === 'viewer' && (
          <p className="readonly-note">You’re viewing as {user.name}. Viewer accounts are read-only.</p>
        )}
        {!initialized ? (
          <Family onSignOut={onSignOut} setupOnly />
        ) : view === 'today' ? (
          <Today />
        ) : view === 'progress' ? (
          <Progress />
        ) : view === 'log' ? (
          <DailyLog />
        ) : view === 'plans' ? (
          <Plans />
        ) : view === 'rewards' ? (
          <Rewards />
        ) : view === 'habits' ? (
          <Habits />
        ) : (
          <Family onSignOut={onSignOut} />
        )}
        <footer className="main-foot">
          <VersionBadge />
        </footer>
      </main>
      {requesting && (
        <Modal title="Request a reward" onClose={() => setRequesting(null)}>
          <RequestForm rewardId={requesting} onDone={() => setRequesting(null)} />
        </Modal>
      )}
      {adding && (
        <Modal title={QUICK_TITLE[adding]} onClose={() => setAdding(null)}>
          {adding === 'habit' ? (
            <HabitForm onDone={() => setAdding(null)} />
          ) : adding === 'task' ? (
            <TaskForm onDone={() => setAdding(null)} />
          ) : adding === 'reward' ? (
            <RewardForm onDone={() => setAdding(null)} />
          ) : (
            <LearnerQuick kind={adding} onDone={() => setAdding(null)} />
          )}
        </Modal>
      )}
      {sheet === 'wallet' && (
        <Modal title="Wallet" onClose={() => setSheet(null)}>
          <Wallet sheet />
        </Modal>
      )}
      {sheet === 'more' && (
        <Modal title="More" onClose={() => setSheet(null)}>
          <div className="menu-list">
            {MORE.filter((n) => n.view !== 'habits' || initialized).map((n) => (
              <button
                key={n.view}
                onClick={() => {
                  setSheet(null);
                  go(n.view);
                }}
              >
                <Icon name={n.icon} />
                <span>
                  <strong>{n.label}</strong>
                  <small>
                    {n.view === 'family' && isReviewer ? 'Requests, bonus tasks, and settings' : n.blurb}
                  </small>
                </span>
                {n.view === 'family' && isReviewer && pending > 0 && <span className="badge">{pending}</span>}
                <Icon name="right" size={16} />
              </button>
            ))}
          </div>
        </Modal>
      )}
      {sheet === 'account' && (
        <Modal title="Your account" onClose={() => setSheet(null)}>
          <div className="person">
            <Avatar name={user.name} />
            <span>
              <strong>{user.name}</strong>
              <br />
              <small className="muted">{ROLE_LABEL[user.role]}</small>
            </span>
          </div>
          <ThemeChoice />
          <div className="menu-list">
            {initialized && (
              <button
                onClick={() => {
                  setSheet(null);
                  go('habits');
                }}
              >
                Habit library
              </button>
            )}
            <button
              onClick={() => {
                setSheet(null);
                onSwitch();
              }}
            >
              Switch workspace
            </button>
            <button onClick={onSignOut}>Sign out</button>
          </div>
        </Modal>
      )}
      {createPortal(
        <div className="toast-region" aria-live="polite">
          {toast && (
            <div
              key={toast.id}
              className={`toast ${toast.kind}`}
              role={toast.kind === 'error' ? 'alert' : 'status'}
              onMouseEnter={() => setToastHeld(true)}
              onMouseLeave={(e) => !e.currentTarget.contains(document.activeElement) && setToastHeld(false)}
              onFocus={() => setToastHeld(true)}
              onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setToastHeld(false)}
            >
              <span>{toast.text}</span>
              {toast.undo && (
                <button
                  className="btn small"
                  onClick={() => {
                    const u = toast.undo!;
                    setToast(null);
                    const { type, ...args } = u;
                    run(type as string, args);
                  }}
                >
                  Undo
                </button>
              )}
              {toast.retry && (
                <button
                  className="btn small"
                  onClick={() => {
                    const r = toast.retry!;
                    setToast(null);
                    r();
                  }}
                >
                  Retry
                </button>
              )}
              <button className="icon-btn" aria-label="Dismiss" onClick={() => setToast(null)}>
                ×
              </button>
            </div>
          )}
        </div>,
        topDialog ?? document.body,
      )}
    </AppCtx.Provider>
  );
}
