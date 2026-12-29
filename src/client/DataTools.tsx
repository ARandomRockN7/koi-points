import { useEffect, useState } from 'react';
import { formatDate } from '../domain/dates';
import { fmt } from '../domain/scoring';
import { api, download, request, type AppState } from './api';
import { CommandForm, Field, Modal, Panel, profileName, useApp } from './ui';

type Preview = { kind: 'restore'; stageId: string; preview: any };

const LABEL: Record<string, string> = {
  habits: 'Habits',
  rewards: 'Rewards',
  checkins: 'Check-ins',
  bonusTasks: 'Bonus tasks',
  purchases: 'Reward requests',
  legacySlots: 'Schedule slots',
};

const pts = (n: number | null) => (n == null ? 'On hold' : `${fmt(n)} pts`);

export function DataTools({ setup }: { setup?: boolean }) {
  const { profile, state, setState, notify, run, today, lastError, ledger, openDay } = useApp();
  const [qLimit, setQLimit] = useState(50);
  const base = `workspaces/${profile}`;
  const initialized = state.data.settings.initialized;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirm, setConfirm] = useState<
    { kind: 'reset' } | { kind: 'rollback'; id: number; name: string } | null
  >(null);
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
    }
  };

  const pickRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await attempt(async () => {
      if (file.size > 30 * 1024 * 1024) throw new Error('That file is too large.');
      const buf = await file.arrayBuffer();
      let json: unknown;
      try {
        json = JSON.parse(new TextDecoder().decode(buf));
      } catch {
        throw new Error('That file is not valid JSON.');
      }
      setPreview({ kind: 'restore', ...(await api<Omit<Preview, 'kind'>>(`${base}/restore/preview`, json)) });
    });
  };

  const get = (path: string, name: string, type: string) =>
    attempt(async () => download(`khoi-${profile}-${name}`, await request(`${base}/${path}`), type));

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
                onClick={() =>
                  attempt(async () => finish(await api(`${base}/setup`, {}), 'Workspace is ready.'))
                }
              >
                Load the starting data
              </button>
            )}
            <button
              className={`btn ${handoff ? '' : 'primary'}`}
              disabled={busy}
              onClick={() =>
                attempt(async () =>
                  finish(
                    await api(`${base}/start`, {}),
                    profile === 'practice' ? 'Testing is ready.' : 'Live is ready.',
                  ),
                )
              }
            >
              {startLabel}
            </button>
          </div>
        )}
        {initialized && (
          <div className="row">
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => get('export', `export-${today}.json`, 'application/json')}
            >
              Export workspace
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => get('export/checkins.csv', `checkins-${today}.csv`, 'text/csv')}
            >
              Export check-ins
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => get('export/purchases.csv', `rewards-${today}.csv`, 'text/csv')}
            >
              Export rewards
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => get('backup', `backup-${today}.json`, 'application/json')}
            >
              Download backup
            </button>
          </div>
        )}
        {initialized && (
          <Field label="Restore from a backup" hint="A backup file from this workspace.">
            <input type="file" accept=".json" disabled={busy} onChange={pickRestore} />
          </Field>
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

        {state.imports.length > 0 && (
          <details>
            <summary>Import history</summary>
            <ul className="plain divided small">
              {state.imports.map((i) => (
                <li key={i.id} className="lib-row">
                  <span>
                    <strong>{i.sourceName}</strong> · {i.kind} · {new Date(i.appliedAt).toLocaleString()}
                    {i.actor && ` · ${i.actor}`}
                    {i.summary?.applied != null && ` · ${fmt(i.summary.applied)} records`}
                    {i.rolledBackAt && ' · rolled back'}
                  </span>
                  {i.canRollback && (
                    <button
                      className="btn small"
                      onClick={() => setConfirm({ kind: 'rollback', id: i.id, name: i.sourceName })}
                    >
                      Roll back
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <p className="small muted">{fmt(state.legacyCount)} original schedule slots are preserved.</p>
          </details>
        )}

        {profile === 'practice' && initialized && (
          <div>
            <button className="btn danger" onClick={() => setConfirm({ kind: 'reset' })}>
              Reset Testing workspace
            </button>
          </div>
        )}
      </div>

      {preview && (
        <Modal wide title="Review backup" onClose={() => setPreview(null)}>
          <PreviewBody
            p={preview}
            base={base}
            onDone={(s, m) => {
              setPreview(null);
              finish(s, m);
            }}
          />
        </Modal>
      )}
      {confirm && (
        <Modal
          title={confirm.kind === 'reset' ? 'Reset Testing workspace' : `Roll back ${confirm.name}`}
          onClose={() => setConfirm(null)}
        >
          <CommandForm
            danger
            submit={confirm.kind === 'reset' ? 'Reset Testing' : 'Roll back'}
            confirm={
              confirm.kind === 'reset'
                ? 'Replace all Testing changes. Live data stays as it is.'
                : 'Undo this import and every change made after it.'
            }
            onDone={() => setConfirm(null)}
            onSubmit={async () => {
              try {
                const s =
                  confirm.kind === 'reset'
                    ? await api(`${base}/reset`, { confirmed: true })
                    : await api(`${base}/import/rollback`, { id: confirm.id, confirmed: true });
                finish(s, confirm.kind === 'reset' ? 'Testing workspace reset.' : 'Import rolled back.');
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

function PreviewBody({
  p,
  base,
  onDone,
}: {
  p: Preview;
  base: string;
  onDone: (s: AppState, msg: string) => void;
}) {
  const { lastError, profile } = useApp();
  const [saving, setSaving] = useState(false);
  const v = p.preview;
  return (
    <div className="stack-sm">
      <p>
        Backup from <strong>{new Date(v.exportedAt).toLocaleString()}</strong> for the {profileName(profile)}{' '}
        workspace.
      </p>
      <dl className="kv">
        {Object.entries(v.counts as Record<string, number>).map(([k, n]) => (
          <div key={k}>
            <dt>{LABEL[k] ?? k}</dt>
            <dd>{fmt(n)}</dd>
          </div>
        ))}
        <div>
          <dt>Dates</dt>
          <dd>{v.earliest ? `${formatDate(v.earliest)} – ${formatDate(v.latest)}` : 'No activity'}</dd>
        </div>
        <div>
          <dt>Balance now</dt>
          <dd>{pts(v.currentBalance)}</dd>
        </div>
        <div>
          <dt>Balance after restore</dt>
          <dd>{pts(v.balance)}</dd>
        </div>
      </dl>
      {v.invalidMarks > 0 && (
        <p className="alert error">{v.invalidMarks} check-ins in this backup are invalid.</p>
      )}
      <CommandForm
        submit={saving ? 'Applying…' : 'Restore backup'}
        danger
        confirm={`Replace all ${profileName(profile)} data with this backup.`}
        onSubmit={async () => {
          setSaving(true);
          try {
            onDone(
              await api(`${base}/restore/apply`, {
                stageId: p.stageId,
                confirmed: true,
                revision: v.revision,
              }),
              'Backup restored.',
            );
            return { message: 'ok' };
          } catch (e) {
            lastError.current = (e as Error).message;
            setSaving(false);
            return null;
          }
        }}
      />
    </div>
  );
}
