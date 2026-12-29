import { useMemo, useState } from 'react';
import { formatDate, formatMonth, monthOf, parts, weekday, WEEKDAYS } from '../domain/dates';
import { dailyLog, fmt, signed, type LogEntry } from '../domain/scoring';
import { Icon, type IconName } from './icons';
import { Chips, Empty, Field, Modal, StatTiles, useApp, useSession, WorkspaceTag } from './ui';

type Kind = 'all' | 'perfect' | 'bonus' | 'spend' | 'adjust';
const KINDS: { value: Kind; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'perfect', label: 'Perfect days' },
  { value: 'bonus', label: 'Bonus tasks' },
  { value: 'spend', label: 'Rewards' },
  { value: 'adjust', label: 'Adjustments' },
];
const ICON: Record<string, IconName> = {
  perfect: 'star',
  task: 'task',
  debit: 'rewards',
  refund: 'refund',
  adjust: 'star',
};

function matches(e: LogEntry, kind: Kind, q: string) {
  if (kind === 'perfect' && e.kind !== 'perfect') return false;
  if (kind === 'bonus' && e.kind !== 'task') return false;
  if (kind === 'spend' && e.kind !== 'debit' && e.kind !== 'refund') return false;
  if (kind === 'adjust' && e.kind !== 'adjust') return false;
  const hay = `${e.label} ${e.detail ?? ''} ${e.why ?? ''} ${e.actor ?? ''}`.toLowerCase();
  return !q || hay.includes(q);
}

function daySummary(d: {
  day: { recorded: boolean; done: number; eligible: number; missed: number; perfect: boolean };
  spent: number;
  entries: LogEntry[];
}) {
  const bits: string[] = [];
  if (d.day.recorded) {
    bits.push(
      `${d.day.done} of ${d.day.eligible} habits done${d.day.missed ? `, ${d.day.missed} missed` : ''}`,
    );
  } else if (d.entries.some((e) => e.kind === 'adjust')) {
    bits.push('Point adjustment');
  } else if (d.entries.length) {
    bits.push(`${d.entries.length} ${d.entries.length === 1 ? 'entry' : 'entries'}`);
  } else {
    bits.push('No activity');
  }
  if (d.day.perfect) bits.push('Perfect day');
  if (d.spent !== 0) bits.push(`Rewards ${signed(-d.spent)}`);
  return bits.join(' · ');
}

function AdjustPoints() {
  const { run, busy } = useApp();
  const [open, setOpen] = useState(false);
  const [direction, setDirection] = useState<'add' | 'subtract'>('add');
  const [amount, setAmount] = useState('10');
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const points = Number(amount);
  const close = () => {
    setOpen(false);
    setConfirming(false);
    setError('');
  };
  const submit = async (confirmed = false) => {
    if (!Number.isInteger(points) || points < 1) {
      setError('Enter a whole number of points.');
      return;
    }
    if (!reason.trim()) {
      setError('A reason is required.');
      return;
    }
    if (direction === 'subtract' && !confirmed) {
      setConfirming(true);
      setError('');
      return;
    }
    const result = await run('points.adjust', {
      direction,
      amount: points,
      reason: reason.trim(),
      confirmed: direction === 'subtract',
    });
    if (result) {
      setReason('');
      close();
    }
  };
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>
        Adjust points
      </button>
      {open && (
        <Modal title="Adjust points" onClose={close}>
          {confirming ? (
            <div className="stack-sm">
              <p>
                Subtract {points} points? {reason.trim()}
              </p>
              <p className="small muted">This change is recorded in the log with the reason and your name.</p>
              <div className="row">
                <button className="btn" onClick={() => setConfirming(false)}>
                  Back
                </button>
                <button className="btn danger" disabled={busy} onClick={() => submit(true)}>
                  Confirm subtraction
                </button>
              </div>
            </div>
          ) : (
            <form
              className="stack-sm"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <div className="seg" role="group" aria-label="Add or subtract">
                <button
                  type="button"
                  className={direction === 'add' ? 'on' : ''}
                  aria-pressed={direction === 'add'}
                  onClick={() => setDirection('add')}
                >
                  Add points
                </button>
                <button
                  type="button"
                  className={direction === 'subtract' ? 'on' : ''}
                  aria-pressed={direction === 'subtract'}
                  onClick={() => setDirection('subtract')}
                >
                  Subtract points
                </button>
              </div>
              <Field label="Points">
                <input
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  aria-label="Points"
                />
              </Field>
              <Field label="Reason">
                <input
                  value={reason}
                  maxLength={200}
                  onChange={(e) => setReason(e.target.value)}
                  aria-label="Reason"
                  placeholder="Missed expectation or extra help"
                />
              </Field>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <button className="btn primary" disabled={busy} aria-busy={busy || undefined} type="submit">
                {busy ? 'Saving…' : direction === 'add' ? 'Save points' : 'Review subtraction'}
              </button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}

export function DailyLog() {
  const { ledger, openDay, openReward, state, isReviewer, go } = useApp();
  const opening = state.data.settings.openingDate;
  const log = useMemo(
    () =>
      dailyLog(ledger)
        .filter((d) => !opening || d.date >= opening || d.entries.some((e) => e.kind === 'adjust'))
        .reverse(),
    [ledger, opening],
  );
  const months = [...new Set(log.map((d) => monthOf(d.date)))];
  const [saved, setMonth] = useSession('log-month', '');
  const month = months.includes(saved) ? saved : '';
  const [kind, setKind] = useSession<Kind>('log-kind', 'all');
  const [search, setSearch] = useSession('log-search', '');
  const [limit, setLimit] = useState(7);
  const q = search.trim().toLowerCase();
  const filtered = kind !== 'all' || !!q;
  const shown = log
    .filter((d) => !month || monthOf(d.date) === month)
    .map((d) => ({ d, entries: filtered ? d.entries.filter((e) => matches(e, kind, q)) : d.entries }))
    .filter((x) => !filtered || x.entries.length > 0);
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setLimit(7);
    };
  const totals = shown.reduce(
    (acc, { d }) => {
      acc.days += 1;
      acc.earned += d.earned;
      acc.spent += d.spent;
      acc.net += d.net;
      return acc;
    },
    { days: 0, earned: 0, spent: 0, net: 0 },
  );
  const adjustments = shown.reduce(
    (n, { d }) => n + d.entries.filter((e) => e.kind === 'adjust').reduce((s, e) => s + e.points, 0),
    0,
  );

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Daily log</h1>
          <p className="muted">Points, who acted, and why. Streaks and completion stay on Progress.</p>
          <WorkspaceTag />
        </div>
        {isReviewer && <AdjustPoints />}
      </div>
      {log.length > 0 && (
        <>
          <div className="toolbar log-toolbar">
            <Field label="Search the log">
              <input
                type="search"
                className="search"
                aria-label="Search the log"
                placeholder="Search the log"
                value={search}
                onChange={(e) => reset(setSearch)(e.target.value)}
              />
            </Field>
            <Field label="Month">
              <select aria-label="Month" value={month} onChange={(e) => reset(setMonth)(e.target.value)}>
                <option value="">All months</option>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {formatMonth(m)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="log-filters">
            <span className="log-filters-label" id="log-show-label">
              Show
            </span>
            <Chips label="Show" value={kind} options={KINDS} onChange={reset(setKind)} />
          </div>
        </>
      )}
      {shown.length > 0 && (
        <div className="stack-sm" data-testid="log-summary">
          <StatTiles
            items={[
              { label: 'Days listed', value: fmt(totals.days), testid: 'log-days' },
              { label: 'Points earned', value: fmt(totals.earned), testid: 'log-earned' },
              { label: 'Points spent', value: fmt(totals.spent), testid: 'log-spent' },
              { label: 'Net change', value: signed(totals.net), testid: 'log-net' },
            ]}
          />
          {filtered && <p className="small muted info-note">Totals use the full day for each listed date.</p>}
          {adjustments !== 0 && (
            <p className="small muted info-note">Observer adjustments in this list: {signed(adjustments)}.</p>
          )}
        </div>
      )}
      {shown.length === 0 ? (
        filtered || month ? (
          <Empty
            title="Nothing matches"
            action={
              <button
                className="btn"
                onClick={() => {
                  setMonth('');
                  setKind('all');
                  setSearch('');
                }}
              >
                Clear filters
              </button>
            }
          >
            Try another search or filter.
          </Empty>
        ) : (
          <Empty title="No activity yet">
            Marked habits, bonus tasks and rewards will be listed here day by day.
          </Empty>
        )
      ) : (
        <ol className="log" data-testid="daily-log">
          {shown.slice(0, limit).map(({ d, entries }, i) => {
            const m = monthOf(d.date);
            const newMonth = !month && (i === 0 || monthOf(shown[i - 1].d.date) !== m);
            return (
              <li key={d.date} className="log-item">
                {newMonth && (
                  <h2 className="log-month">
                    {formatMonth(m)} <small>{fmt(ledger.month(m).earned)} pts earned</small>
                  </h2>
                )}
                <details className="panel log-day" open={filtered || i === 0}>
                  <summary>
                    <span className="date-chip" aria-hidden>
                      <strong>{parts(d.date).d}</strong>
                      <small>{WEEKDAYS[weekday(d.date)].slice(0, 3)}</small>
                    </span>
                    <span className="log-date">
                      <strong>{formatDate(d.date)}</strong>
                      <small>{daySummary({ ...d, entries })}</small>
                    </span>
                    <span className="log-nums">
                      <strong className={d.net < 0 ? 'spend' : 'pos'}>{signed(d.net)}</strong>
                      {filtered && <small>Full-day total</small>}
                      <small>{ledger.wallet.usable ? `Balance ${fmt(d.balance)}` : 'Wallet on hold'}</small>
                    </span>
                  </summary>
                  <ul className="plain log-entries">
                    {entries.map((e, j) => (
                      <li key={j}>
                        <span className={`log-icon ${e.status?.toLowerCase() ?? e.kind}`} aria-hidden>
                          {e.kind === 'habit' ? (
                            e.status === 'Done' ? (
                              '✓'
                            ) : (
                              '—'
                            )
                          ) : (
                            <Icon name={ICON[e.kind]} size={14} />
                          )}
                        </span>
                        <span className="log-label">
                          {e.habitId ? (
                            <button className="link" onClick={() => openDay(d.date, e.habitId)}>
                              {e.label}
                            </button>
                          ) : e.purchaseKey ? (
                            <button className="link" onClick={() => openReward(e.purchaseKey!)}>
                              {e.label}
                            </button>
                          ) : (
                            e.label
                          )}
                          {e.status && <span className="sr-only"> {e.status}</span>}
                          {(e.why || e.detail) && <small>{e.why ?? e.detail}</small>}
                          {e.actor && <small className="log-who">{e.actor}</small>}
                        </span>
                        <span
                          className={`log-pts ${e.points < 0 ? 'spend' : e.points > 0 ? 'pos' : 'muted'}`}
                        >
                          {signed(e.points)}
                          <small>pts</small>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="small muted log-foot">
                    {filtered && 'Full day: '}Earned {fmt(d.earned)}
                    {d.day.heldPoints > 0 ? ` · ${fmt(d.day.heldPoints)} on hold` : ''} · Spent {fmt(d.spent)}{' '}
                    ·{' '}
                    <button className="link" onClick={() => openDay(d.date)}>
                      Open day
                    </button>
                    {' · '}
                    <button className="link" onClick={() => go('progress')}>
                      Progress
                    </button>
                  </p>
                </details>
              </li>
            );
          })}
        </ol>
      )}
      {shown.length > limit && (
        <button className="btn" onClick={() => setLimit(limit + 30)}>
          Show more days ({shown.length - limit} left)
        </button>
      )}
    </div>
  );
}
