import { useMemo, useState } from 'react';
import { formatDate, formatMonth, monthOf, parts, weekday, WEEKDAYS } from '../domain/dates';
import { dailyLog, fmt, signed, type LogEntry } from '../domain/scoring';
import { Icon, type IconName } from './icons';
import { PageAdd } from './Extras';
import { Chips, Empty, useApp, useSession } from './ui';

type Kind = 'all' | 'perfect' | 'bonus' | 'spend';
const KINDS: { value: Kind; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'perfect', label: 'Perfect days' },
  { value: 'bonus', label: 'Tasks' },
  { value: 'spend', label: 'Rewards' },
];
const ICON: Record<string, IconName> = {
  perfect: 'star',
  task: 'task',
  gift: 'star',
  debit: 'rewards',
  refund: 'refund',
};

function matches(e: LogEntry, kind: Kind, q: string) {
  if (kind === 'perfect' && e.kind !== 'perfect') return false;
  if (kind === 'bonus' && e.kind !== 'task') return false;
  if (kind === 'spend' && e.kind !== 'debit' && e.kind !== 'refund') return false;
  return !q || e.label.toLowerCase().includes(q);
}

export function DailyLog() {
  const { ledger, openDay, openReward } = useApp();
  const log = useMemo(() => dailyLog(ledger).reverse(), [ledger]);
  const months = [...new Set(log.map((d) => monthOf(d.date)))];
  const [saved, setMonth] = useSession('log-month', '');
  const month = months.includes(saved) ? saved : '';
  const [kind, setKind] = useSession<Kind>('log-kind', 'all');
  const [search, setSearch] = useSession('log-search', '');
  const [limit, setLimit] = useSession('log-limit', 14);
  const [expanded, setExpanded] = useSession<string[]>('log-expanded', []);
  const q = search.trim().toLowerCase();
  const entryFilter = kind !== 'all' || !!q;
  const anyFilter = entryFilter || !!month;
  const shown = log
    .filter((d) => !month || monthOf(d.date) === month)
    .map((d) => ({ d, entries: entryFilter ? d.entries.filter((e) => matches(e, kind, q)) : d.entries }))
    .filter((x) => !entryFilter || x.entries.length > 0);
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setLimit(14);
    };
  const clear = () => {
    setMonth('');
    setKind('all');
    setSearch('');
    setLimit(14);
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Daily log</h1>
          <p className="muted">Everything that happened each day and how the balance changed.</p>
        </div>
        <PageAdd />
      </div>
      {anyFilter && shown.length > 0 && (
        <p className="row">
          <span className="small muted">
            {entryFilter
              ? 'Amounts below are filtered. Day totals stay complete.'
              : 'Showing one month. Day totals stay complete.'}
          </span>
          <button className="btn small" onClick={clear}>
            Clear filters
          </button>
        </p>
      )}
      <div className="toolbar">
        <input
          type="search"
          className="search"
          aria-label="Search the log"
          placeholder="Search habits, tasks or rewards"
          value={search}
          onChange={(e) => reset(setSearch)(e.target.value)}
        />
        <select aria-label="Month" value={month} onChange={(e) => reset(setMonth)(e.target.value)}>
          <option value="">All months</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {formatMonth(m)}
            </option>
          ))}
        </select>
        {anyFilter && (
          <button className="btn small" onClick={clear}>
            Clear filters
          </button>
        )}
      </div>
      <Chips label="Show" value={kind} options={KINDS} onChange={reset(setKind)} />
      {shown.length === 0 ? (
        anyFilter ? (
          <Empty
            title="Nothing matches"
            action={
              <button className="btn" onClick={clear}>
                Clear filters
              </button>
            }
          >
            Try another search or filter.
          </Empty>
        ) : (
          <Empty title="No activity yet">
            Marked habits, daily tasks, chores, tasks and rewards will be listed here day by day.
          </Empty>
        )
      ) : (
        <ol className="log" data-testid="daily-log">
          {shown.slice(0, limit).map(({ d, entries }, i) => {
            const m = monthOf(d.date);
            const newMonth = !month && (i === 0 || monthOf(shown[i - 1].d.date) !== m);
            const open = expanded.includes(d.date) || i === 0 || entryFilter;
            return (
              <li key={d.date} className="log-item">
                {newMonth && (
                  <h2 className="log-month">
                    {formatMonth(m)}{' '}
                    <small>
                      {entryFilter ? 'Full month earned' : `${fmt(ledger.month(m).earned)} pts earned`}
                      {entryFilter ? ` · ${fmt(ledger.month(m).earned)} pts` : ''}
                    </small>
                  </h2>
                )}
                <details
                  className="panel log-day"
                  open={open}
                  onToggle={(e) => {
                    const next = e.currentTarget.open;
                    setExpanded(
                      next ? [...new Set([...expanded, d.date])] : expanded.filter((x) => x !== d.date),
                    );
                  }}
                >
                  <summary>
                    <span className="date-chip" aria-hidden>
                      <strong>{parts(d.date).d}</strong>
                      <small>{WEEKDAYS[weekday(d.date)].slice(0, 3)}</small>
                    </span>
                    <span className="log-date">
                      <strong>{formatDate(d.date)}</strong>
                      <small>
                        {d.day.recorded
                          ? `${d.day.done} of ${d.day.eligible} habits done${d.day.missed ? `, ${d.day.missed} missed` : ''}`
                          : 'No habits marked'}
                        {d.day.perfect ? ' · ★ Perfect day' : ''}
                        {d.spent !== 0 ? ` · Rewards ${signed(-d.spent)}` : ''}
                      </small>
                    </span>
                    <span className="log-nums">
                      <strong className={d.net < 0 ? 'spend' : 'pos'}>{signed(d.net)}</strong>
                      {entryFilter && <small>Full-day total</small>}
                      <small>
                        {ledger.wallet.usable ? `Balance after day ${fmt(d.balance)}` : 'Wallet on hold'}
                      </small>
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
                          {e.detail && <small>{e.detail}</small>}
                        </span>
                        <span
                          className={`log-amount ${e.points < 0 ? 'spend' : e.points > 0 ? 'pos' : 'muted'}`}
                        >
                          {signed(e.points)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="small muted log-foot">
                    {entryFilter && 'Full day: '}Earned {fmt(d.earned)} · Spent {fmt(d.spent)} ·{' '}
                    <button className="link" onClick={() => openDay(d.date)}>
                      Open day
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
