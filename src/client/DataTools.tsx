import { useEffect, useState } from 'react';
import { formatDate } from '../domain/dates';
import { fmt } from '../domain/scoring';
import { api, download, request, type AppState } from './api';
import { CommandForm, Modal, Panel, useApp } from './ui';

export function DataTools({ setup }: { setup?: boolean }) {
  const { profile, state, setState, notify, run, today, lastError, ledger, openDay } = useApp();
  const [qLimit, setQLimit] = useState(50);
  const base = `workspaces/${profile}`;
  const initialized = state.data.settings.initialized;
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [handoff, setHandoff] = useState(false);

  useEffect(() => {
    api('workspaces').then(
      (r) => setHandoff(!!r.workspaces.find((w: any) => w.profile === profile)?.handoff),
      () => {},
    );
  }, [profile]);

  const attempt = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setBusyAction('');
    }
  };

  const get = (path: string, name: string, type: string, action: string) => {
    setBusyAction(action);
    return attempt(async () => download(`khoi-${profile}-${name}`, await request(`${base}/${path}`), type));
  };

  const finish = (s: AppState, msg: string) => {
    setState(s);
    notify(msg);
  };

  const startLabel = profile === 'practice' ? 'Start Testing' : 'Start Live';

  return (
    <Panel title="Data">
      <div className="stack-sm">
        {!initialized && (
          <div className="row">
            {handoff && (
              <button
                className="btn primary"
                disabled={busy}
                aria-busy={busyAction === 'setup' || undefined}
                onClick={() => {
                  setBusyAction('setup');
                  void attempt(async () => finish(await api(`${base}/setup`, {}), 'Workspace is ready.'));
                }}
              >
                {busyAction === 'setup' ? 'Loading…' : 'Load the starting data'}
              </button>
            )}
            <button
              className={`btn ${handoff ? '' : 'primary'}`}
              disabled={busy}
              aria-busy={busyAction === 'start' || undefined}
              onClick={() => {
                setBusyAction('start');
                void attempt(async () =>
                  finish(
                    await api(`${base}/start`, {}),
                    profile === 'practice' ? 'Testing is ready.' : 'Live is ready.',
                  ),
                );
              }}
            >
              {busyAction === 'start' ? 'Starting…' : startLabel}
            </button>
          </div>
        )}
        {initialized && (
          <div className="row">
            <button
              className="btn primary"
              disabled={busy}
              aria-busy={busyAction === 'export' || undefined}
              onClick={() => get('export', `export-${today}.json`, 'application/json', 'export')}
            >
              {busyAction === 'export' ? 'Exporting…' : 'Export workspace'}
            </button>
            <button
              className="btn"
              disabled={busy}
              aria-busy={busyAction === 'checkins' || undefined}
              onClick={() => get('export/checkins.csv', `checkins-${today}.csv`, 'text/csv', 'checkins')}
            >
              {busyAction === 'checkins' ? 'Exporting…' : 'Export check-ins'}
            </button>
            <button
              className="btn"
              disabled={busy}
              aria-busy={busyAction === 'rewards' || undefined}
              onClick={() => get('export/purchases.csv', `rewards-${today}.csv`, 'text/csv', 'rewards')}
            >
              {busyAction === 'rewards' ? 'Exporting…' : 'Export rewards'}
            </button>
            <button
              className="btn"
              disabled={busy}
              aria-busy={busyAction === 'backup' || undefined}
              onClick={() => get('backup', `backup-${today}.json`, 'application/json', 'backup')}
            >
              {busyAction === 'backup' ? 'Downloading…' : 'Download backup'}
            </button>
          </div>
        )}
        {setup && !initialized && (
          <p className="small muted">
            {profile === 'practice'
              ? 'Testing stays separate from the live family record.'
              : 'Live holds Khoi’s family record.'}
          </p>
        )}
        {busy && (
          <p role="status" className="small muted">
            Working…
          </p>
        )}
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}

        {ledger.invalidMarks.length > 0 && (
          <details>
            <summary>{ledger.invalidMarks.length} check-ins that don’t count</summary>
            <ul className="plain divided small">
              {ledger.invalidMarks.slice(0, 100).map((c) => (
                <li key={`${c.date}|${c.habitId}`} className="lib-row">
                  <span>
                    {formatDate(c.date)} · {ledger.habits.get(c.habitId)?.name ?? c.habitId} · {c.status}
                  </span>
                  <button className="btn small" onClick={() => openDay(c.date, c.habitId)}>
                    Open day
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}

        {state.quarantine.length > 0 && (
          <details>
            <summary>{state.quarantine.length} skipped records to review</summary>
            <ul className="plain divided small">
              {state.quarantine.slice(0, qLimit).map((q) => (
                <li key={q.id} className="lib-row">
                  <div>
                    <strong>
                      {q.kind} {q.ref}
                    </strong>
                    : {q.reason}
                    {q.record != null && (
                      <details>
                        <summary>Show record</summary>
                        <pre className="record">{JSON.stringify(q.record, null, 2)}</pre>
                      </details>
                    )}
                  </div>
                  <button className="btn small" onClick={() => run('quarantine.resolve', { id: q.id })}>
                    Mark reviewed
                  </button>
                </li>
              ))}
            </ul>
            {state.quarantine.length > qLimit && (
              <button className="btn small" onClick={() => setQLimit(qLimit + 50)}>
                Show more ({state.quarantine.length - qLimit} left)
              </button>
            )}
          </details>
        )}

        {profile === 'practice' && initialized && (
          <div>
            <button className="btn danger" onClick={() => setConfirmReset(true)}>
              Reset Testing workspace
            </button>
          </div>
        )}
      </div>

      {confirmReset && (
        <Modal title="Reset Testing workspace" onClose={() => setConfirmReset(false)}>
          <CommandForm
            danger
            submit="Reset Testing"
            confirm="Replace all Testing changes. Live data stays as it is."
            onDone={() => setConfirmReset(false)}
            onSubmit={async () => {
              try {
                const s = await api(`${base}/reset`, { confirmed: true });
                finish(s, 'Testing workspace reset.');
                return { message: 'ok' };
              } catch (e) {
                lastError.current = (e as Error).message;
                return null;
              }
            }}
          />
        </Modal>
      )}
    </Panel>
  );
}
