import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDate, isIsoDate } from '../domain/dates';
import { isValidHabit } from '../domain/scoring';
import { api, newId, type AppState } from './api';
import { Icon } from './icons';
import { CommandForm, Empty, Field, Modal, num, Panel, useApp } from './ui';

export const TICKTICK_API = 'workspaces/personal/integrations/ticktick';

export function takeTickTickOutcome() {
  const q = new URLSearchParams(location.search);
  const o = q.get('ticktick');
  if (!o) return null;
  history.replaceState(null, '', location.pathname + location.hash);
  if (o === 'connected') return { ok: true, text: 'TickTick is connected.' };
  if (o === 'cancelled') return { ok: false, text: 'TickTick was not connected.' };
  return { ok: false, text: 'TickTick could not be connected. Try again.' };
}

interface List {
  id: string;
  name: string;
  since?: string;
}
export interface TickTickStatus {
  connected: boolean;
  needsReconnect: boolean;
  connectedBy: string | null;
  connectedAt: string | null;
  expiresAt: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  settings: { enabled: boolean; habitId: string | null; lists: List[]; startDate: string } | null;
  links: {
    id: string;
    title: string | null;
    dueDate: string | null;
    status: string;
    bonusName: string | null;
    bonusStatus: string | null;
  }[];
  flags: { id: string; title: string | null; flag: string; day: string | null }[];
  recent: { id: string; title: string | null; day: string | null }[];
}
interface Candidate {
  id: string;
  listId: string;
  title: string;
  dueDate: string | null;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
const day = (d: string | null) => (d && isIsoDate(d) ? formatDate(d) : '');

export function TickTickPanel() {
  const { isReviewer, setState, notify, ledger } = useApp();
  const [s, setS] = useState<TickTickStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'setup' | 'link' | 'disconnect' | null>(null);

  const load = useCallback(
    () =>
      api<TickTickStatus>(TICKTICK_API).then(
        (x) => setS(x),
        (e) => setError(e.message),
      ),
    [],
  );
  useEffect(() => {
    load();
    window.addEventListener('khoi:ticktick', load);
    return () => window.removeEventListener('khoi:ticktick', load);
  }, [load]);

  const call = async (action: string, body: unknown = {}) => {
    const r = await api<{ result: { message: string }; status?: TickTickStatus; state?: AppState }>(
      `${TICKTICK_API}/${action}`,
      body,
    );
    if (r.state) setState(r.state);
    if (r.status) {
      setS(r.status);
      window.dispatchEvent(new Event('khoi:ticktick'));
    }
    if (r.result.message) notify(r.result.message);
    return r.result;
  };
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      await load();
      window.dispatchEvent(new Event('khoi:ticktick'));
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const connect = () =>
    act(async () => {
      const { url } = await api(`${TICKTICK_API}/connect`, {});
      location.assign(url);
    });

  const settings = s?.settings;
  const habit = settings?.habitId ? ledger.habits.get(settings.habitId) : undefined;
  const live = !!s?.connected && !s.needsReconnect;

  return (
    <Panel
      title="TickTick"
      action={
        live &&
        settings?.enabled && (
          <button className="btn small primary" disabled={busy} onClick={() => act(() => call('sync'))}>
            <Icon name="sync" size={16} /> Sync now
          </button>
        )
      }
    >
      <p className="small muted">
        Finished tasks in chosen TickTick lists can check off one daily habit or finish a linked bonus task.
        This app only reads from TickTick.
      </p>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {!s ? (
        !error && <p className="muted">Loading…</p>
      ) : !s.connected ? (
        <>
          <p>TickTick is not connected. Connect with Khoi’s TickTick account.</p>
          <button className="btn primary" disabled={busy} onClick={connect}>
            Connect TickTick
          </button>
        </>
      ) : (
        <>
          <p>
            Connected by <strong>{s.connectedBy}</strong>
            {s.expiresAt && !s.needsReconnect && (
              <span className="muted">
                {' '}
                · access lasts until {new Date(s.expiresAt).toLocaleDateString()}
              </span>
            )}
          </p>
          {s.needsReconnect ? (
            <div className="alert warn">
              TickTick access has expired.{' '}
              <button className="link" disabled={busy} onClick={connect}>
                Reconnect TickTick
              </button>
            </div>
          ) : (
            s.lastError && !error && <p className="alert warn small">{s.lastError}</p>
          )}
          {settings ? (
            <dl className="kv">
              <div>
                <dt>Syncing</dt>
                <dd>{settings.enabled ? 'On' : 'Paused'}</dd>
              </div>
              <div>
                <dt>Lists</dt>
                <dd>
                  {settings.lists
                    .map((l) => (l.since ? `${l.name} (from ${day(l.since)})` : l.name))
                    .join(', ')}
                </dd>
              </div>
              <div>
                <dt>Daily habit</dt>
                <dd>{habit?.name ?? 'None'}</dd>
              </div>
              <div>
                <dt>Last sync</dt>
                <dd>{s.lastSyncAt ? when(s.lastSyncAt) : 'Not yet'}</dd>
              </div>
            </dl>
          ) : (
            <p className="alert info small">
              {isReviewer
                ? 'Choose the school lists and a daily habit to start syncing.'
                : 'A family reviewer needs to choose which lists to sync.'}
            </p>
          )}
          {settings && (
            <p className="small muted">
              Counts tasks finished from {day(settings.startDate)}. Days without a finished task stay
              unmarked.
            </p>
          )}
          {s.flags.length > 0 && (
            <div className="alert warn">
              <strong>Changes to review</strong>
              <ul className="plain">
                {s.flags.map((f) => (
                  <li key={f.id} className="lib-row">
                    <span>
                      {f.title}: {f.flag}
                      {f.day && ` (${day(f.day)})`}. Points were left as they are.
                    </span>
                    {isReviewer && (
                      <button
                        className="btn small"
                        disabled={busy}
                        onClick={() => act(() => call('dismiss', { id: f.id }))}
                      >
                        Dismiss
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {s.links.length > 0 && (
            <div>
              <h3>Linked bonus tasks</h3>
              <ul className="plain divided small">
                {s.links.map((l) => (
                  <li key={l.id}>
                    <strong>{l.bonusName ?? l.title}</strong> · {l.bonusStatus ?? 'Removed'}
                    <br />
                    <span className="muted">
                      TickTick: {l.title}
                      {l.dueDate && ` · due ${day(l.dueDate)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {s.recent.length > 0 && (
            <details>
              <summary>Recent finished tasks</summary>
              <ul className="plain divided small">
                {s.recent.map((r) => (
                  <li key={r.id}>
                    {r.title} <span className="muted">· {day(r.day)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <div className="row">
            {isReviewer && live && (
              <button className={`btn small ${settings ? '' : 'primary'}`} onClick={() => setDialog('setup')}>
                {settings ? 'Edit sync settings' : 'Set up syncing'}
              </button>
            )}
            {isReviewer && live && settings && (
              <button className="btn small" onClick={() => setDialog('link')}>
                Link a bonus task
              </button>
            )}
            {isReviewer && settings?.enabled && (
              <button className="btn small" disabled={busy} onClick={() => act(() => call('pause'))}>
                Pause syncing
              </button>
            )}
            <button className="btn small danger" onClick={() => setDialog('disconnect')}>
              Disconnect
            </button>
          </div>
        </>
      )}
      {dialog === 'setup' && s && (
        <Modal title="TickTick sync settings" onClose={() => setDialog(null)}>
          <SetupForm status={s} call={call} onDone={() => setDialog(null)} />
        </Modal>
      )}
      {dialog === 'link' && (
        <Modal title="Link a TickTick task" onClose={() => setDialog(null)}>
          <LinkForm call={call} onDone={() => setDialog(null)} />
        </Modal>
      )}
      {dialog === 'disconnect' && (
        <Modal title="Disconnect TickTick" onClose={() => setDialog(null)}>
          <Form
            submit="Disconnect"
            danger
            confirm="Disconnect TickTick."
            onDone={() => setDialog(null)}
            run={() => call('disconnect', { confirmed: true })}
          >
            <p>Syncing stops. Points already earned stay as they are.</p>
          </Form>
        </Modal>
      )}
    </Panel>
  );
}

type Call = (action: string, body?: unknown) => Promise<{ message: string }>;

function Form({
  run,
  ...rest
}: Omit<Parameters<typeof CommandForm>[0], 'onSubmit'> & { run: () => Promise<{ message: string }> }) {
  const { lastError } = useApp();
  const pending = useRef(false);
  return (
    <CommandForm
      {...rest}
      onSubmit={async () => {
        if (pending.current) return null;
        pending.current = true;
        try {
          return await run();
        } catch (e) {
          lastError.current = (e as Error).message;
          return null;
        } finally {
          pending.current = false;
        }
      }}
    />
  );
}

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<T>(`${TICKTICK_API}/${path}`).then(setData, (e) => setError(e.message));
  }, [path]);
  return { data, error };
}

function SetupForm({ status, call, onDone }: { status: TickTickStatus; call: Call; onDone: () => void }) {
  const { state, today } = useApp();
  const prev = status.settings;
  const { data, error } = useLoad<{ lists: List[] }>('lists');
  const [ids, setIds] = useState<string[]>(prev?.lists.map((l) => l.id) ?? []);
  const [habitId, setHabitId] = useState(prev?.habitId ?? '');
  const [startDate, setStart] = useState(prev?.startDate ?? today);
  if (error) return <p className="alert error">{error}</p>;
  if (!data) return <p className="muted">Loading TickTick lists…</p>;
  if (!data.lists.length) return <Empty title="No TickTick lists">Create a list in TickTick first.</Empty>;
  const habits = state.data.habits.filter(isValidHabit);
  const chosen = ids.filter((id) => data.lists.some((l) => l.id === id));
  const restarted = !!prev && ((habitId || null) !== prev.habitId || !prev.enabled);
  const floor = prev && !restarted && prev.startDate < today ? prev.startDate : today;
  const start = restarted && startDate < today ? today : startDate;
  const added =
    prev && !restarted && start < today
      ? data.lists.filter((l) => chosen.includes(l.id) && !prev.lists.some((p) => p.id === l.id))
      : [];
  return (
    <Form
      submit="Save and turn on"
      onDone={onDone}
      run={() =>
        call('configure', { listIds: chosen, habitId: habitId || null, startDate: start, enabled: true })
      }
    >
      <fieldset className="check-list">
        <legend>School lists</legend>
        {data.lists.map((l) => (
          <label key={l.id} className="check">
            <input
              type="checkbox"
              checked={ids.includes(l.id)}
              onChange={(e) => setIds(e.target.checked ? [...ids, l.id] : ids.filter((x) => x !== l.id))}
            />
            <span>{l.name}</span>
          </label>
        ))}
      </fieldset>
      <Field label="Daily habit" hint="One finished task marks this habit done for the day.">
        <select value={habitId} onChange={(e) => setHabitId(e.target.value)}>
          <option value="">None, only linked bonus tasks</option>
          {habits.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Start date">
        <input type="date" required min={floor} value={start} onChange={(e) => setStart(e.target.value)} />
      </Field>
      {restarted && prev!.startDate < today && (
        <p className="alert info small">
          {prev!.enabled ? 'A different daily habit' : 'Resuming syncing'} only counts tasks finished from{' '}
          {day(start)} on.
        </p>
      )}
      {added.length > 0 && (
        <p className="alert info small">
          {added.map((l) => l.name).join(', ')} will count tasks finished from {day(today)} on.
        </p>
      )}
    </Form>
  );
}

function LinkForm({ call, onDone }: { call: Call; onDone: () => void }) {
  const { data, error } = useLoad<{ tasks: Candidate[] }>('candidates');
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [points, setPoints] = useState('');
  const requestId = useRef(newId());
  if (error) return <p className="alert error">{error}</p>;
  if (!data) return <p className="muted">Loading TickTick tasks…</p>;
  if (!data.tasks.length)
    return <Empty title="No open tasks">Open, one-time tasks from the chosen lists appear here.</Empty>;
  const t = data.tasks.find((x) => x.id === id);
  return (
    <Form
      submit="Create bonus task"
      onDone={onDone}
      run={() =>
        call('link', {
          listId: t?.listId,
          taskId: t?.id,
          name,
          points: num(points),
          requestId: requestId.current,
        })
      }
    >
      <Field label="TickTick task">
        <select
          required
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setName(data.tasks.find((x) => x.id === e.target.value)?.title ?? '');
            requestId.current = newId();
          }}
        >
          <option value="">Choose a task</option>
          {data.tasks.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title}
              {x.dueDate ? ` (due ${formatDate(x.dueDate, 'short')})` : ''}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Title" hint="Viewers can see this title.">
        <input
          required
          maxLength={120}
          name="title"
          autoComplete="off"
          aria-label="Title"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label="Points">
        <input
          type="number"
          min={1}
          max={100000}
          required
          value={points}
          onChange={(e) => setPoints(e.target.value)}
        />
      </Field>
      <p className="small muted">When it’s finished in TickTick, the bonus task waits for your approval.</p>
    </Form>
  );
}

/** Problems a family member should hear about outside the TickTick panel. */
export function tickTickIssues(s: TickTickStatus | null) {
  if (!s?.connected) return [];
  const out: { id: string; text: string; flag?: string }[] = [];
  if (s.needsReconnect)
    out.push({ id: 'expired', text: 'TickTick access has expired. Reconnect to keep syncing.' });
  else if (s.lastError) out.push({ id: 'error', text: `TickTick sync failed: ${s.lastError}` });
  for (const f of s.flags)
    out.push({
      id: f.id,
      flag: f.id,
      text: `${f.title ?? 'A TickTick task'}: ${f.flag}${f.day ? ` (${day(f.day)})` : ''}. Points were left as they are.`,
    });
  return out;
}
