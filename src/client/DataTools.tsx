import { useEffect, useRef, useState } from 'react';
import { formatDate } from '../domain/dates';
import { fmt } from '../domain/scoring';
import { api, download, request, type AppState } from './api';
import { CommandForm, Field, Modal, Panel, profileName, useApp } from './ui';

type Preview = { kind: 'import' | 'restore'; stageId: string; preview: any };

const LABEL: Record<string, string> = {
  habits: 'Habits',
  rewards: 'Rewards',
  checkins: 'Check-ins',
  bonusTasks: 'Bonus tasks',
  purchases: 'Reward requests',
  legacySlots: 'Schedule slots',
};

const pts = (n: number | null) => (n == null ? 'On hold' : `${fmt(n)} pts`);

async function sha256(buf: ArrayBuffer) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function DataTools() {
  const { profile, state, setState, notify, run, today, lastError, ledger, openDay } = useApp();
  const [qLimit, setQLimit] = useState(50);
  const [invalidLimit, setInvalidLimit] = useState(100);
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

  const pick = (kind: 'import' | 'restore') => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await attempt(async () => {
      if (file.size > 30 * 1024 * 1024) throw new Error('That file is too large.');
      const buf = await file.arrayBuffer();
      const json = () => {
        try {
          return JSON.parse(new TextDecoder().decode(buf));
        } catch {
          throw new Error('That file is not valid JSON.');
        }
      };
      if (kind === 'restore') {
        setPreview({ kind, ...(await api<Omit<Preview, 'kind'>>(`${base}/restore/preview`, json())) });
        return;
      }
      const sourceHash = await sha256(buf);
      let payload: any;
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        const { readV6Workbook } = await import('../shared/xlsx');
        const x = readV6Workbook(new Uint8Array(buf), file.name);
        payload = {
          kind: 'xlsx',
          name: file.name,
          sourceHash,
          snapshot: x.snapshot,
          legacy: x.legacy,
          rejected: x.rejected,
        };
      } else payload = { kind: 'json', name: file.name, sourceHash, snapshot: json() };
      setPreview({ kind, ...(await api<Omit<Preview, 'kind'>>(`${base}/import/preview`, payload)) });
    });
  };

  const get = (path: string, name: string, type: string) =>
    attempt(async () => download(`khoi-${profile}-${name}`, await request(`${base}/${path}`), type));

  const finish = (s: AppState, msg: string) => {
    setState(s);
    notify(msg);
  };

  return (
    <Panel title="Data and backups">
      <div className="stack-sm">
        {!initialized && handoff && (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => attempt(async () => finish(await api(`${base}/setup`, {}), 'Workspace is ready.'))}
          >
            Load the starting data
          </button>
        )}
        {initialized && (
          <div className="row">
            <button
              className="btn"
              disabled={busy}
              onClick={() => get('backup', `backup-${today}.json`, 'application/json')}
            >
              Download backup
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => get('export/checkins.csv', `checkins-${today}.csv`, 'text/csv')}
            >
              Export check-ins (CSV)
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => get('export/purchases.csv', `rewards-${today}.csv`, 'text/csv')}
            >
              Export rewards (CSV)
            </button>
          </div>
        )}
        <div className="grid2">
          <Field label="Import a V6 workbook or snapshot" hint=".xlsx or .json. You’ll see a preview first.">
            <input type="file" accept=".xlsx,.json" disabled={busy} onChange={pick('import')} />
          </Field>
          <Field label="Restore from a backup" hint="A backup file from this workspace.">
            <input type="file" accept=".json" disabled={busy} onChange={pick('restore')} />
          </Field>
        </div>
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
              {ledger.invalidMarks.slice(0, invalidLimit).map((c) => (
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
            {ledger.invalidMarks.length > invalidLimit && (
              <>
                <p className="small muted">
                  Showing {invalidLimit} of {ledger.invalidMarks.length}
                </p>
                <button className="btn small" onClick={() => setInvalidLimit(invalidLimit + 100)}>
                  Show more
                </button>
              </>
            )}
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

        {profile === 'practice' && initialized && handoff && (
          <div>
            <button className="btn danger" onClick={() => setConfirm({ kind: 'reset' })}>
              Reset practice workspace
            </button>
          </div>
        )}
      </div>

      {preview && (
        <Modal
          wide
          title={preview.kind === 'import' ? 'Review import' : 'Review backup'}
          onClose={() => setPreview(null)}
        >
          <PreviewBody
            key={JSON.stringify([base, preview.stageId, preview.preview.revision])}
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
          title={confirm.kind === 'reset' ? 'Reset practice workspace' : `Roll back ${confirm.name}`}
          onClose={() => setConfirm(null)}
        >
          <CommandForm
            danger
            submit={confirm.kind === 'reset' ? 'Reset practice' : 'Roll back'}
            confirm={
              confirm.kind === 'reset'
                ? 'Replace all practice changes with the original sample data.'
                : 'Undo this import and every change made after it.'
            }
            onDone={() => setConfirm(null)}
            onSubmit={async () => {
              try {
                const s =
                  confirm.kind === 'reset'
                    ? await api(`${base}/reset`, { confirmed: true })
                    : await api(`${base}/import/rollback`, { id: confirm.id, confirmed: true });
                finish(s, confirm.kind === 'reset' ? 'Practice workspace reset.' : 'Import rolled back.');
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

function describe(v: any) {
  if (!v) return '';
  if ('habitId' in v) return `${v.status ?? 'Blank'} · ${v.capturedPoints ?? v.points ?? ''} pts`;
  return [
    v.name ?? v.quotedName,
    v.status,
    v.cost != null
      ? `${v.cost} pts`
      : v.points != null
        ? `${v.points} pts`
        : v.quotedPoints != null
          ? `${v.quotedPoints} pts`
          : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const show = (x: any) =>
  x == null || x === '' ? 'blank' : typeof x === 'object' ? JSON.stringify(x) : String(x);
function diff(a: any, b: any) {
  const keys = [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])];
  return keys
    .filter((k) => k !== 'key' && JSON.stringify(a?.[k] ?? null) !== JSON.stringify(b?.[k] ?? null))
    .map((k) => ({
      field: k.replace(/([A-Z])/g, ' $1').toLowerCase(),
      from: show(a?.[k]),
      to: show(b?.[k]),
    }));
}

function RejectedList({ items }: { items: { kind: string; ref: string; reason: string }[] }) {
  const [limit, setLimit] = useState(100);
  return (
    <details>
      <summary>{items.length} records will be skipped</summary>
      {items.length > 100 && (
        <p className="small muted">
          Showing {Math.min(limit, items.length)} of {items.length}
        </p>
      )}
      <ul className="small">
        {items.slice(0, limit).map((r, i) => (
          <li key={i}>
            {r.kind} {r.ref}: {r.reason}
          </li>
        ))}
      </ul>
      {items.length > limit && (
        <button type="button" className="btn small" onClick={() => setLimit(limit + 100)}>
          Show more
        </button>
      )}
    </details>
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
  const [replace, setReplace] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const applying = useRef(false);
  const v = p.preview;
  const imp = p.kind === 'import';
  // Scope the result to this immutable selection, including repeated A → B → A changes.
  type Projection = { stage: string; choices: Set<string>; retry: number } & (
    { ok: true; value: number | null } | { ok: false }
  );
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Projection | null>(null);
  const needsPreview = imp && replace.size > 0;
  const current =
    result && result.choices === replace && result.stage === p.stageId && result.retry === attempt
      ? result
      : null;
  const error = needsPreview && current?.ok === false;
  const ready = !needsPreview || current?.ok === true;
  const projected = needsPreview && current?.ok ? current.value : v.projectedBalance;
  useEffect(() => {
    if (!needsPreview) return;
    let live = true;
    const tag = { choices: replace, stage: p.stageId, retry: attempt };
    api<{ projectedBalance: number | null }>(`${base}/import/project`, {
      stageId: p.stageId,
      replace: [...replace],
    }).then(
      ({ projectedBalance: value }) => {
        if (!live) return;
        setResult(
          value === null || Number.isFinite(value) ? { ...tag, ok: true, value } : { ...tag, ok: false },
        );
      },
      () => {
        if (live) setResult({ ...tag, ok: false });
      },
    );
    return () => {
      live = false;
    };
  }, [needsPreview, replace, base, p.stageId, attempt]);
  return (
    <div className="stack-sm">
      <p>
        {imp ? (
          <strong>{v.sourceName}</strong>
        ) : (
          <>
            Backup from <strong>{new Date(v.exportedAt).toLocaleString()}</strong>
          </>
        )}{' '}
        for the {profileName(profile)} workspace.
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
          <dt>{imp ? 'Balance after import' : 'Balance after restore'}</dt>
          <dd aria-live="polite">
            {!imp ? pts(v.balance) : error ? 'Unavailable' : ready ? pts(projected) : 'Updating balance…'}
          </dd>
        </div>
      </dl>
      {imp && (
        <>
          {v.noop ? (
            <p className="alert info">Everything in this file is already here. Nothing will change.</p>
          ) : (
            <p>
              {fmt(v.additions)} new records, {fmt(v.unchanged)} unchanged, {fmt(v.conflicts.length)}{' '}
              conflicts.
            </p>
          )}
          {[...v.blockedPurchases, ...v.purchaseWarnings].map((b: any) => (
            <p key={b.key} className="alert error small">
              Purchase {b.key}: {b.reason}
            </p>
          ))}
          {v.rejected.length > 0 && <RejectedList items={v.rejected} />}
          {v.conflicts.length > 0 && (
            <fieldset className="conflicts" disabled={saving}>
              <legend>Conflicts are kept as they are unless you choose to replace them</legend>
              {v.conflicts.map((c: any) => (
                <label key={c.id} className="check">
                  <input
                    type="checkbox"
                    checked={replace.has(c.id)}
                    onChange={(e) => {
                      const n = new Set(replace);
                      if (e.target.checked) n.add(c.id);
                      else n.delete(c.id);
                      setReplace(n);
                    }}
                  />
                  <span>
                    <strong>
                      {c.entity} {c.key}
                    </strong>
                    {describe(c.current) && ` · ${describe(c.current)}`}
                    <span className="diff">
                      {diff(c.current, c.incoming).map((d) => (
                        <span key={d.field}>
                          {d.field}: {d.from} → <strong>{d.to}</strong>
                        </span>
                      ))}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
        </>
      )}
      {!imp && v.invalidMarks > 0 && (
        <p className="alert error">{v.invalidMarks} check-ins in this backup are invalid.</p>
      )}
      {error && (
        <div className="alert error" role="alert">
          Couldn’t update the balance. Your data has not changed.
          <button type="button" className="btn small" onClick={() => setAttempt((n) => n + 1)}>
            Retry preview
          </button>
        </div>
      )}
      {ready && !(imp && v.noop) && (
        <CommandForm
          key={JSON.stringify([p.stageId, [...replace].sort(), attempt])}
          submit={saving ? 'Applying…' : imp ? 'Apply import' : 'Restore backup'}
          locked={saving}
          danger={!imp}
          confirm={
            imp
              ? /\.xlsx$/i.test(v.sourceName)
                ? `This workbook belongs in the ${profileName(profile)} workspace. Apply the import.`
                : `Apply this import to the ${profileName(profile)} workspace.`
              : `Replace all ${profileName(profile)} data with this backup.`
          }
          onSubmit={async () => {
            if (!ready || applying.current) return null;
            applying.current = true;
            setSaving(true);
            try {
              if (imp) {
                const r = await api(`${base}/import/apply`, {
                  stageId: p.stageId,
                  confirmed: true,
                  revision: v.revision,
                  replace: [...replace],
                });
                onDone(r.state, r.noop ? 'Nothing changed.' : `Imported ${fmt(r.applied)} records.`);
              } else {
                onDone(
                  await api(`${base}/restore/apply`, {
                    stageId: p.stageId,
                    confirmed: true,
                    revision: v.revision,
                  }),
                  'Backup restored.',
                );
              }
              return { message: 'ok' };
            } catch (e) {
              lastError.current = (e as Error).message;
              applying.current = false;
              setSaving(false);
              return null;
            }
          }}
        />
      )}
    </div>
  );
}
