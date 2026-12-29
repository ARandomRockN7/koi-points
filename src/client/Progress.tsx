import { useEffect, useState } from 'react';
import {
  addDays,
  addMonths,
  formatDate,
  formatMonth,
  isIsoDate,
  MONTHS,
  monthDays,
  monthOf,
  parts,
  weekday,
  weekIndex,
  WEEK_FROM_MONDAY,
  WEEKDAYS,
} from '../domain/dates';
import { enterMeeting, exitMeeting, meetingAvailable, resolveReview, weekStart } from '../domain/review';
import {
  fmt,
  isValidHabit,
  percent,
  pointsCompare,
  signed,
  type CellState,
  type PeriodSummary,
  type TrendPoint,
} from '../domain/scoring';
import type { Habit } from '../domain/types';
import { Icon } from './icons';
import { HabitRow } from './Today';
import { CategoryFilter, Empty, Modal, Panel, StatTiles, Tabs, useApp, useNarrow, useSession } from './ui';

const CELL: Record<CellState, { sym: string; label: string }> = {
  done: { sym: '✓', label: 'Done' },
  missed: { sym: '—', label: 'Missed' },
  unmarked: { sym: '○', label: 'Not marked' },
  inactive: { sym: '', label: 'Not active' },
  future: { sym: '·', label: 'Upcoming' },
};

type CellRef = { date: string; habitId: string };
const weekLabel = (w: string) => `${formatDate(w, 'short')} – ${formatDate(addDays(w, 6), 'short')}`;

export function Progress() {
  const { review, setReview, today, ledger, state } = useApp();
  const opening = state.data.settings.openingDate;
  const trackingStarted = !opening || today >= opening;
  const hasAdjustments = (state.data.adjustments ?? []).some((a) => a.date <= today);
  const r = resolveReview(review, today);
  const [picking, setPicking] = useState(false);
  const step = (n: number) =>
    r.view === 'week'
      ? setReview({ ...review, week: addDays(r.week, n * 7) })
      : setReview({ ...review, month: addMonths(r.month, r.view === 'year' ? n * 12 : n) });
  const pick = (month: string) => setReview({ ...review, month });
  const views = (r.meeting ? (['month', 'year'] as const) : (['week', 'month', 'year'] as const)).map(
    (v) => ({
      value: v,
      label: { week: 'Week', month: 'Month', year: 'Year' }[v],
    }),
  );
  const label =
    r.view === 'week' ? weekLabel(r.week) : r.view === 'month' ? formatMonth(r.month) : String(r.year);

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Progress</h1>
      </div>

      {(trackingStarted || hasAdjustments) && (
        <>
          <div className="toolbar">
            <Tabs
              label="Review period"
              value={r.view}
              options={views}
              onChange={(v) => {
                setPicking(false);
                setReview({ ...review, view: v });
              }}
            />
            {!r.meeting && (
              <div className="period">
                <button className="btn icon" aria-label={`Previous ${r.view}`} onClick={() => step(-1)}>
                  <Icon name="left" size={18} />
                </button>
                <button
                  className="btn period-label"
                  aria-expanded={picking}
                  aria-controls="period-picker"
                  onClick={() => setPicking(!picking)}
                >
                  {label}
                  <Icon name="down" size={14} />
                </button>
                <button className="btn icon" aria-label={`Next ${r.view}`} onClick={() => step(1)}>
                  <Icon name="right" size={18} />
                </button>
                {!r.following && (
                  <button
                    className="btn"
                    onClick={() =>
                      setReview(r.view === 'week' ? { ...review, week: null } : { ...review, month: null })
                    }
                  >
                    Current {r.view}
                  </button>
                )}
              </div>
            )}
            {trackingStarted &&
              meetingAvailable(today) &&
              (r.meeting ? (
                <button className="btn gold" onClick={() => setReview(exitMeeting(review))}>
                  Exit December meeting
                </button>
              ) : (
                <button className="btn" onClick={() => setReview(enterMeeting(review, today))}>
                  December meeting
                </button>
              ))}
          </div>
          {picking && !r.meeting && (
            <div className="period-picker row" id="period-picker">
              {r.view === 'week' ? (
                <label className="field">
                  <span>Week of</span>
                  <input
                    type="date"
                    aria-label="Week of"
                    value={r.week}
                    onChange={(e) =>
                      isIsoDate(e.target.value) && setReview({ ...review, week: weekStart(e.target.value) })
                    }
                  />
                </label>
              ) : (
                <>
                  {r.view === 'month' && (
                    <label className="field">
                      <span>Month</span>
                      <select
                        aria-label="Month"
                        value={Number(r.month.slice(5))}
                        onChange={(e) => pick(`${r.month.slice(0, 4)}-${e.target.value.padStart(2, '0')}`)}
                      >
                        {MONTHS.map((m, i) => (
                          <option key={m} value={i + 1}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="field">
                    <span>Year</span>
                    <input
                      type="number"
                      aria-label="Year"
                      className="year-input"
                      min={2000}
                      max={2200}
                      key={r.year}
                      defaultValue={r.year}
                      onBlur={(e) => {
                        const y = Number(e.target.value);
                        if (Number.isInteger(y) && y >= 2000 && y <= 2200 && y !== r.year)
                          pick(`${y}${r.month.slice(4)}`);
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    />
                  </label>
                </>
              )}
            </div>
          )}
          {r.meeting && (
            <p className="alert info">
              December 2026 meeting view. Your previous period comes back when you exit.
            </p>
          )}

          {r.view === 'week' ? (
            <WeekView week={r.week} />
          ) : r.view === 'month' ? (
            <MonthView month={r.month} />
          ) : (
            <YearView year={r.year} meeting={r.meeting} />
          )}
        </>
      )}
      {!trackingStarted && !hasAdjustments && (
        <Empty title={`Tracking starts ${formatDate(opening!, 'long')}`}>
          Days before that are not part of the record. The calendar and each day’s marks will show up here
          once tracking begins.
        </Empty>
      )}
    </div>
  );
}

function PracticeTotals() {
  const { ledger } = useApp();
  const streak = ledger.streaks();
  if (!streak.best) return null;
  return (
    <p className="practice-totals small">
      <span>
        Best streak: {fmt(streak.best)} {streak.best === 1 ? 'day' : 'days'}
      </span>
      <span>Practiced {ledger.practicedInLast(7)} of the last 7 days</span>
    </p>
  );
}

function Breakdown({ s }: { s: PeriodSummary }) {
  const partsOf = [
    { key: 'habits', label: 'Habits', value: s.habitPoints },
    { key: 'perfect', label: 'Perfect days', value: s.perfectBonus },
    { key: 'tasks', label: 'Bonus tasks', value: s.taskPoints },
    { key: 'adjust', label: 'Adjustments', value: s.adjustments },
  ];
  return (
    <div className="breakdown">
      {s.earned > 0 && (
        <div className="stack-bar" aria-hidden>
          {partsOf
            .filter((p) => p.value > 0)
            .map((p) => (
              <span key={p.key} className={`seg-${p.key}`} style={{ flexGrow: p.value }} />
            ))}
        </div>
      )}
      <ul className="legend" aria-label="Where points came from">
        {partsOf.map((p) => (
          <li key={p.key}>
            <span className={`swatch seg-${p.key}`} aria-hidden />
            {p.label} <strong>{p.key === 'adjust' ? signed(p.value) : fmt(p.value)}</strong>
          </li>
        ))}
        {s.refunds > 0 && (
          <li>
            Refunds <strong>{fmt(s.refunds)}</strong>
          </li>
        )}
      </ul>
    </div>
  );
}

function trendLabel(p: TrendPoint, grain: 'day' | 'month') {
  return grain === 'month' ? formatMonth(p.key) : formatDate(p.date);
}

function trendReadout(p: TrendPoint, series: 'points' | 'completion', grain: 'day' | 'month') {
  const when = trendLabel(p, grain);
  if (p.kind === 'future') return `${when}: upcoming`;
  if (series === 'completion') {
    if (p.kind === 'before') return `${when}: before tracking started`;
    if (p.completion === null) return `${when}: not marked`;
    return `${when}: ${percent(p.completion)} of habits done`;
  }
  if (p.kind === 'before' && p.points === 0) return `${when}: before tracking started`;
  if (p.kind === 'empty' && p.points === 0) return `${when}: no points yet`;
  const extra = p.adjustments ? ` including ${signed(p.adjustments)} adjusted` : '';
  return `${when}: ${signed(p.points)} points${extra}`;
}

function TrendChart({
  title,
  series,
  points,
  grain,
  narrow,
}: {
  title: string;
  series: 'points' | 'completion';
  points: TrendPoint[];
  grain: 'day' | 'month';
  narrow: boolean;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const values = points.map((p) => (series === 'points' ? p.points : (p.completion ?? 0)));
  const max = series === 'completion' ? 1 : Math.max(1, ...values.map((n) => Math.abs(n)));
  const tick = series === 'completion' ? 1 : niceMax(max);
  const fallback =
    [...points].reverse().find((p) => (series === 'points' ? p.points !== 0 : p.completion !== null)) ??
    points.find((p) => p.kind !== 'future') ??
    points[0];
  const sel = points.find((p) => p.key === picked) ?? fallback;
  const selectedIndex = Math.max(
    0,
    points.findIndex((p) => p.key === sel?.key),
  );
  const pickIndex = (next: number, root: HTMLElement) => {
    const i = Math.min(points.length - 1, Math.max(0, next));
    setPicked(points[i].key);
    root.querySelectorAll<HTMLButtonElement>('.trend-col')[i]?.focus();
  };
  const showTick = (i: number) => {
    if (points.length <= 12) return true;
    if (!narrow) return i === 0 || i === points.length - 1 || ((i + 1) % 5 === 0 && i < points.length - 2);
    return i === 0 || i === points.length - 1 || ((i + 1) % 10 === 0 && i < points.length - 2);
  };
  const tickText = (p: TrendPoint, i: number) => {
    if (grain === 'month') return MONTHS[Number(p.key.slice(5)) - 1].slice(0, 1);
    if (points.length <= 7) return WEEKDAYS[weekday(p.date)].slice(0, narrow ? 1 : 2);
    return showTick(i) ? String(parts(p.date).d) : '';
  };

  return (
    <div className="trend-card">
      <div className="trend-head">
        <h3>{title}</h3>
        {sel && (
          <p className="trend-readout" aria-live="polite">
            {trendReadout(sel, series, grain)}
          </p>
        )}
      </div>
      <figure className="trend-chart" aria-label={title}>
        <div className="trend-axis" aria-hidden>
          <span>{series === 'completion' ? '100%' : fmt(tick)}</span>
          <span>{series === 'completion' ? '50%' : fmt(tick / 2)}</span>
          <span>0</span>
        </div>
        <div
          className="trend-bars"
          role="group"
          aria-label={`${title} bars`}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
              e.preventDefault();
              pickIndex(selectedIndex + 1, e.currentTarget);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
              e.preventDefault();
              pickIndex(selectedIndex - 1, e.currentTarget);
            } else if (e.key === 'Home') {
              e.preventDefault();
              pickIndex(0, e.currentTarget);
            } else if (e.key === 'End') {
              e.preventDefault();
              pickIndex(points.length - 1, e.currentTarget);
            }
          }}
        >
          {points.map((p, i) => {
            const raw = series === 'points' ? p.points : p.completion;
            const missing =
              p.kind === 'future' ||
              raw === null ||
              (series === 'points' && raw === 0) ||
              (p.kind === 'before' && series === 'completion');
            const height = missing ? 0 : Math.max(raw === 0 ? 4 : 0, (Math.abs(raw) / tick) * 100);
            return (
              <button
                key={p.key}
                type="button"
                className={`trend-col ${p.kind} ${sel?.key === p.key ? 'sel' : ''} ${raw !== null && raw < 0 ? 'neg' : ''} ${missing ? 'empty' : ''}`}
                aria-pressed={sel?.key === p.key}
                aria-label={trendReadout(p, series, grain)}
                tabIndex={i === selectedIndex ? 0 : -1}
                onClick={() => setPicked(p.key)}
              >
                <span className="trend-bar" style={{ height: `${height}%` }} />
              </button>
            );
          })}
        </div>
        <div className="trend-ticks" aria-hidden>
          {points.map((p, i) => (
            <span key={p.key} className={sel?.key === p.key ? 'sel' : ''}>
              {tickText(p, i)}
            </span>
          ))}
        </div>
      </figure>
      <label className="field trend-pick">
        <span>{grain === 'month' ? 'Month' : 'Day'}</span>
        <select
          aria-label={`${title} ${grain === 'month' ? 'month' : 'day'}`}
          value={sel?.key ?? ''}
          onChange={(e) => setPicked(e.target.value)}
        >
          {points.map((p) => (
            <option key={p.key} value={p.key}>
              {trendReadout(p, series, grain)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function TrendCharts({ from, to, grain }: { from: string; to: string; grain: 'day' | 'month' }) {
  const { ledger } = useApp();
  const narrow = useNarrow();
  const points = grain === 'month' ? ledger.monthTrend(Number(from.slice(0, 4))) : ledger.trend(from, to);
  const visible =
    grain === 'month'
      ? points.filter((p) => p.date.slice(0, 7) >= from.slice(0, 7) && p.date.slice(0, 7) <= to.slice(0, 7))
      : points;
  return (
    <Panel title="Over time" className="trend-panel">
      <p className="small muted">
        Points and habit completion for this period. Days before tracking stay empty, and unmarked days are
        not counted as misses.
      </p>
      <div className="trend-pair" data-testid="progress-charts">
        <TrendChart title="Points" series="points" points={visible} grain={grain} narrow={narrow} />
        <TrendChart
          title="Habit completion"
          series="completion"
          points={visible}
          grain={grain}
          narrow={narrow}
        />
      </div>
    </Panel>
  );
}

function HabitHistory({ from, to, grain }: { from: string; to: string; grain: 'day' | 'month' }) {
  const { ledger } = useApp();
  const days: string[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) days.push(date);
  const { habits, filter } = useHabitsIn(days);
  const [habit, setHabit] = useState<string | null>(null);
  const [cell, setCell] = useState<CellRef | null>(null);
  const year = Number(from.slice(0, 4));
  return (
    <Panel title="Habit history" className="habit-history-panel">
      <p className="small muted">
        Current streak, completion on marked days, and a simple history for each habit. Days before tracking
        stay empty, and unmarked days are not counted as misses.
      </p>
      {filter}
      {habits.length === 0 ? (
        <Empty title="No habits in this period">Habits appear here from their start date.</Empty>
      ) : (
        <ul className="habit-history" data-testid="habit-history">
          {habits.map((h) => {
            const hist = ledger.habitHistory(h, from, to);
            const months = grain === 'month' ? ledger.habitMonthHistory(h, year) : [];
            return (
              <li key={h.id} className="habit-history-card">
                <div className="habit-history-head">
                  <HabitName h={h} onOpen={setHabit} />
                  <span className="habit-history-streak">{fmt(hist.streak.current)} day streak</span>
                </div>
                <p className="small habit-history-meta">
                  Completion {hist.completion === null ? '—' : percent(hist.completion)}
                  {hist.marked > 0 ? ` · ${fmt(hist.done)} of ${fmt(hist.marked)} marked` : ' · no marks yet'}
                  {` · best ${fmt(hist.streak.best)}`}
                </p>
                {grain === 'month' ? (
                  <div className="habit-history-months" aria-label={`${h.name} by month`}>
                    {months.map((m) => {
                      const label = `${MONTHS[Number(m.month.slice(5)) - 1]}: ${
                        m.completion === null ? 'no marks' : percent(m.completion)
                      }`;
                      return (
                        <span
                          key={m.month}
                          className={`habit-month ${m.completion === null ? 'empty' : m.completion === 1 ? 'full' : 'partial'}`}
                          title={label}
                          aria-label={label}
                        >
                          <span aria-hidden>
                            {MONTHS[Number(m.month.slice(5)) - 1].slice(0, 1)}
                            {m.completion === null ? ' —' : m.completion === 1 ? ' ✓' : ' ~'}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className={`habit-history-days ${days.length > 7 ? 'month' : 'week'}`}
                    role="group"
                    aria-label={`${h.name} history`}
                    onKeyDown={(e) => {
                      const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
                      if (!keys.includes(e.key)) return;
                      const cells = [
                        ...e.currentTarget.querySelectorAll<HTMLElement>('button.cell, span.cell'),
                      ];
                      const i = cells.indexOf(document.activeElement as HTMLElement);
                      if (i < 0) return;
                      e.preventDefault();
                      const next =
                        e.key === 'Home'
                          ? 0
                          : e.key === 'End'
                            ? cells.length - 1
                            : e.key === 'ArrowRight'
                              ? i + 1
                              : e.key === 'ArrowLeft'
                                ? i - 1
                                : e.key === 'ArrowDown'
                                  ? i + 7
                                  : i - 7;
                      cells[Math.min(cells.length - 1, Math.max(0, next))]?.focus();
                    }}
                  >
                    <div className="habit-history-heads" aria-hidden>
                      {WEEK_FROM_MONDAY.map((w) => (
                        <span key={w}>{w.slice(0, 1)}</span>
                      ))}
                    </div>
                    {days.length > 7 &&
                      Array.from({ length: weekIndex(days[0]) }, (_, i) => <span key={`pad${i}`} />)}
                    {hist.days.map((d) =>
                      d.state === 'inactive' || d.state === 'future' ? (
                        <span
                          key={d.date}
                          className={`cell ${d.state}`}
                          aria-label={`${h.name}, ${formatDate(d.date)}: ${CELL[d.state].label}`}
                          role="img"
                          tabIndex={-1}
                        />
                      ) : (
                        <button
                          key={d.date}
                          className={`cell ${d.state}`}
                          aria-label={`${h.name}, ${formatDate(d.date)}: ${CELL[d.state].label}`}
                          onClick={() => setCell({ date: d.date, habitId: h.id })}
                        >
                          {CELL[d.state].sym}
                        </button>
                      ),
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {habit && (
        <HabitSheet
          id={habit}
          month={monthOf(days[Math.min(3, days.length - 1)])}
          onClose={() => setHabit(null)}
        />
      )}
      {cell && <CellModal cell={cell} onClose={() => setCell(null)} />}
    </Panel>
  );
}

function Summary({
  s,
  label,
  compare,
  from,
  to,
}: {
  s: PeriodSummary;
  label: string;
  compare?: string;
  from: string;
  to: string;
}) {
  const { ledger } = useApp();
  const streak = ledger.streaks();
  const mix = ledger.dayMix(from, to);
  return (
    <Panel title={label} className="period-panel">
      <div data-testid="period-stats" className="stack-sm">
        <div className="headline">
          <div className="headline-main">
            <strong data-testid="period-earned">{fmt(s.earned)}</strong>
            <span>points earned</span>
          </div>
          <div className="headline-side">
            <strong data-testid="period-completion">
              {s.completion === null ? '—' : percent(s.completion)}
            </strong>
            <span>completion</span>
          </div>
        </div>
        <dl className="tiles glance-stats" data-testid="progress-glance">
          <div>
            <dt>Current streak</dt>
            <dd data-testid="day-streak">{fmt(streak.current)}</dd>
          </div>
          <div>
            <dt>Best streak</dt>
            <dd data-testid="best-streak">{fmt(streak.best)}</dd>
          </div>
          <div>
            <dt>Completion rate</dt>
            <dd data-testid="completion-rate">{s.completion === null ? '—' : percent(s.completion)}</dd>
          </div>
        </dl>
        {compare && <p className="small muted">{compare}</p>}
        <PeriodFacts s={s} from={from} to={to} />
      </div>
      <details className="quiet-note">
        <summary>More numbers</summary>
        <div className="stats">
          <Stat label="Habits completed" value={fmt(s.done)} />
          <Stat label="Perfect days" value={fmt(s.perfectDays)} testid="perfect-days" />
          <Stat label="Days marked" value={fmt(s.days)} testid="days-marked" />
          <Stat label="Net spent" value={fmt(s.spent)} />
        </div>
        {(mix.perfect > 0 || mix.partial > 0 || mix.none > 0) && (
          <p className="small muted" data-testid="day-mix">
            This period: {fmt(mix.perfect)} perfect, {fmt(mix.partial)} partial, {fmt(mix.none)} with no
            habits done.
          </p>
        )}
        <Breakdown s={s} />
        {(s.missed > 0 || s.untrackedDays > 0 || s.completion !== null) && (
          <p className="small muted">
            {s.completion === null
              ? 'No days have been marked in this period yet, so there is no completion rate.'
              : `Completion is ${fmt(s.done)} done out of ${fmt(s.eligible)} habits on days with at least one mark.`}{' '}
            {s.missed > 0 && `${fmt(s.missed)} missed. `}
            {s.untrackedDays > 0 &&
              `${s.untrackedDays} ${s.untrackedDays === 1 ? 'day has' : 'days have'} no marks.`}
          </p>
        )}
        <PracticeTotals />
      </details>
    </Panel>
  );
}

function PeriodFacts({ s, from, to }: { s: PeriodSummary; from: string; to: string }) {
  const { ledger } = useApp();
  const core = ledger.corePeriod(from, to);
  const best = ledger.bestDay(from, to);
  const items = [
    { label: 'Points spent', value: fmt(s.spent), testid: 'period-spent' },
    { label: 'Points on hold', value: fmt(s.heldPoints), testid: 'period-held' },
    ...(core.due > 0
      ? [{ label: 'Core tasks done', value: `${fmt(core.done)} of ${fmt(core.due)}`, testid: 'period-core' }]
      : []),
    ...(best
      ? [
          {
            label: 'Best day',
            value: `${formatDate(best.date, 'short')} · ${fmt(best.earned)}`,
            testid: 'best-day',
          },
        ]
      : []),
  ];
  return <StatTiles testid="period-facts" items={items} />;
}

export function Stat({ label, value, testid }: { label: string; value: string; testid?: string }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong data-testid={testid}>{value}</strong>
    </div>
  );
}

function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      {(Object.keys(CELL) as CellState[]).map((k) => (
        <li key={k}>
          <span className={`cell ${k}`} aria-hidden>
            {CELL[k].sym}
          </span>
          {CELL[k].label}
        </li>
      ))}
    </ul>
  );
}

function Cell({ h, d, onPick }: { h: Habit; d: string; onPick: (c: CellRef) => void }) {
  const { ledger } = useApp();
  const c = ledger.cell(h, d);
  if (c === 'inactive')
    return (
      <span className="cell inactive" aria-label={`${h.name}, ${formatDate(d)}: not active`} role="img" />
    );
  return (
    <button
      className={`cell ${c}`}
      aria-label={`${h.name}, ${formatDate(d)}: ${CELL[c].label}`}
      onClick={() => onPick({ date: d, habitId: h.id })}
    >
      {CELL[c].sym}
    </button>
  );
}

function CellModal({ cell, onClose }: { cell: CellRef; onClose: () => void }) {
  const { ledger, openDay } = useApp();
  return (
    <Modal title={formatDate(cell.date, 'long')} onClose={onClose}>
      <ul className="habit-list">
        <HabitRow
          habit={ledger.habits.get(cell.habitId)!}
          date={cell.date}
          future={cell.date > ledger.today}
          inDialog
        />
      </ul>
      <button
        className="link"
        onClick={() => {
          openDay(cell.date, cell.habitId);
          onClose();
        }}
      >
        Open the whole day
      </button>
    </Modal>
  );
}

function useHabitsIn(days: string[]) {
  const { state } = useApp();
  const [cat, setCat] = useSession('progress-cat', '');
  const all = state.data.habits.filter(
    (h) => isValidHabit(h) && h.startDate! <= days[days.length - 1] && (!h.endDate || h.endDate >= days[0]),
  );
  const cats = [...new Set(all.map((h) => h.category || 'General'))].sort();
  const active = cats.includes(cat) ? cat : '';
  const habits = all.filter((h) => !active || (h.category || 'General') === active);
  return { habits, filter: <CategoryFilter cats={cats} value={active} onChange={setCat} /> };
}

function HabitName({ h, onOpen }: { h: Habit; onOpen: (id: string) => void }) {
  return (
    <button className="habit-link" onClick={() => onOpen(h.id)} aria-haspopup="dialog">
      {h.name}
    </button>
  );
}

function HabitStats({
  days,
  habits,
  onOpen,
}: {
  days: string[];
  habits: Habit[];
  onOpen: (id: string) => void;
}) {
  const { ledger } = useApp();
  if (!habits.length) return null;
  return (
    <Panel title="Each habit">
      <p className="small muted">Completion uses marked days only. Unmarked days are not misses.</p>
      <ul className="plain divided" data-testid="habit-stats">
        {habits.map((h) => {
          const t = ledger.habitPeriod(h, days);
          return (
            <li key={h.id}>
              <button
                className="habit-stat"
                onClick={() => onOpen(h.id)}
                aria-haspopup="dialog"
                aria-label={`${h.name} stats`}
              >
                <span>
                  <strong>{h.name}</strong>
                  <small>
                    ✓ {t.done} · — {t.missed} · ○ {t.unmarked}
                    {t.completion === null ? '' : ` · ${percent(t.completion)}`}
                  </small>
                </span>
                <span className="small">
                  {fmt(t.streak.current)}-day streak · {fmt(t.points)} pts
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Calendar({ month, children }: { month: string; children: (d: string) => React.ReactNode }) {
  const days = monthDays(month);
  return (
    <div className="calendar">
      {WEEK_FROM_MONDAY.map((w) => (
        <span key={w} className="cal-head" aria-hidden>
          {w.slice(0, 2)}
        </span>
      ))}
      {Array.from({ length: weekIndex(days[0]) }, (_, i) => (
        <span key={`pad${i}`} />
      ))}
      {days.map((d) => (
        <div key={d} className="cal-slot">
          {children(d)}
        </div>
      ))}
    </div>
  );
}

function HabitSheet({ id, month, onClose }: { id: string; month: string; onClose: () => void }) {
  const { ledger } = useApp();
  const [cell, setCell] = useState<CellRef | null>(null);
  const h = ledger.habits.get(id);
  if (!h) return null;
  const t = ledger.habitPeriod(h, monthDays(month));
  return (
    <>
      <Modal title={h.name} onClose={onClose}>
        <p className="muted">{formatMonth(month)}</p>
        <dl className="kv">
          <div>
            <dt>Times done</dt>
            <dd>
              {t.done} of {t.done + t.missed} marked
            </dd>
          </div>
          <div>
            <dt>Current streak</dt>
            <dd>{ledger.habitStreak(h).current}</dd>
          </div>
          <div>
            <dt>Best streak</dt>
            <dd>{ledger.habitStreak(h).best}</dd>
          </div>
          <div>
            <dt>Points earned</dt>
            <dd>{fmt(t.points)}</dd>
          </div>
          <div>
            <dt>Not marked</dt>
            <dd>{t.unmarked}</dd>
          </div>
        </dl>
        <Calendar month={month}>
          {(d) => (
            <div className="cal-habit">
              <small>{parts(d).d}</small>
              <Cell h={h} d={d} onPick={setCell} />
            </div>
          )}
        </Calendar>
        <Legend />
      </Modal>
      {cell && <CellModal cell={cell} onClose={() => setCell(null)} />}
    </>
  );
}

function WeekView({ week }: { week: string }) {
  const { ledger, openDay } = useApp();
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const s = ledger.period(days[0], days[6]);
  const { habits, filter } = useHabitsIn(days);
  const [cell, setCell] = useState<CellRef | null>(null);
  const [habit, setHabit] = useState<string | null>(null);
  return (
    <>
      <Summary
        s={s}
        label={`Week of ${formatDate(week)}`}
        compare={pointsCompare(s, ledger.week(addDays(week, -7)), 'the week before')}
        from={days[0]}
        to={days[6]}
      />
      <TrendCharts from={days[0]} to={days[6]} grain="day" />
      <HabitHistory from={days[0]} to={days[6]} grain="day" />
      <HabitStats days={days} habits={habits} onOpen={setHabit} />
      <Panel title="Habit by day">
        {filter}
        <details className="quiet-note">
          <summary>What the marks mean</summary>
          <Legend />
        </details>
        {habits.length === 0 ? (
          <Empty title="No habits in this week">Habits appear here from their start date.</Empty>
        ) : (
          <div className="week-grid">
            <div className="week-row week-days">
              <span className="week-name" />
              {days.map((d) => (
                <button
                  key={d}
                  className="day-btn"
                  onClick={() => openDay(d)}
                  aria-label={`Open ${formatDate(d)}`}
                >
                  {parts(d).d}
                  <small>{WEEKDAYS[weekday(d)].slice(0, 2)}</small>
                </button>
              ))}
            </div>
            {habits.map((h) => (
              <div key={h.id} className="week-row">
                <span className="week-name">
                  <HabitName h={h} onOpen={setHabit} />
                </span>
                {days.map((d) => (
                  <Cell key={d} h={h} d={d} onPick={setCell} />
                ))}
              </div>
            ))}
          </div>
        )}
      </Panel>
      {habit && <HabitSheet id={habit} month={monthOf(days[3])} onClose={() => setHabit(null)} />}
      {cell && <CellModal cell={cell} onClose={() => setCell(null)} />}
    </>
  );
}

function MonthView({ month }: { month: string }) {
  const { ledger, date, openDay, progressHabit, clearProgressHabit } = useApp();
  const days = monthDays(month);
  const s = ledger.month(month);
  const [mode, setMode] = useSession<'calendar' | 'grid' | 'list'>('progress-layout', 'calendar');
  const [cell, setCell] = useState<CellRef | null>(null);
  const [selDay, setSelDay] = useState<string | null>(null);
  const [habit, setHabit] = useState<string | null>(progressHabit);
  useEffect(() => {
    if (progressHabit) {
      setHabit(progressHabit);
      clearProgressHabit();
    }
  }, [progressHabit]);
  const { habits, filter } = useHabitsIn(days);
  const detailDay =
    selDay && monthOf(selDay) === month
      ? selDay
      : monthOf(date) === month
        ? date
        : ([...days].reverse().find((d) => ledger.day(d).recorded) ?? days[0]);
  const dd = ledger.day(detailDay);
  const prevMonth = addMonths(month, -1);
  const prev = ledger.month(prevMonth);
  const prevName = MONTHS[Number(prevMonth.slice(5)) - 1];
  const compare = pointsCompare(s, prev, prevName);
  const dayList = (d: string) => (
    <ul className="plain">
      {habits.map((h) => {
        const c = ledger.cell(h, d);
        return (
          <li key={h.id}>
            <button
              className="list-cell"
              disabled={c === 'inactive'}
              onClick={() => setCell({ date: d, habitId: h.id })}
            >
              <span className={`cell ${c}`} aria-hidden>
                {CELL[c].sym}
              </span>
              <span>{h.name}</span>
              <small>{CELL[c].label}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <Summary s={s} label={formatMonth(month)} compare={compare} from={days[0]} to={days[days.length - 1]} />
      <TrendCharts from={days[0]} to={days[days.length - 1]} grain="day" />
      <HabitHistory from={days[0]} to={days[days.length - 1]} grain="day" />
      <HabitStats days={days} habits={habits} onOpen={setHabit} />
      <Panel
        title="Habit by day"
        action={
          <Tabs
            small
            label="Layout"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'calendar', label: 'Calendar' },
              { value: 'grid', label: 'Grid' },
              { value: 'list', label: 'List' },
            ]}
          />
        }
      >
        {filter}
        {habits.length === 0 ? (
          <Empty title="No habits in this month">Habits appear here from their start date.</Empty>
        ) : mode === 'calendar' ? (
          <Calendar month={month}>
            {(d) => {
              const x = ledger.day(d);
              const kind =
                x.eligible === 0
                  ? 'none'
                  : d > ledger.today
                    ? 'future'
                    : x.perfect
                      ? 'perfect'
                      : x.recorded
                        ? 'tracked'
                        : 'untracked';
              const text =
                kind === 'none'
                  ? 'no habits'
                  : kind === 'future'
                    ? 'upcoming'
                    : kind === 'untracked'
                      ? 'not tracked'
                      : `${x.done} of ${x.eligible} done${x.perfect ? ', perfect day' : ''}`;
              return (
                <button
                  className={`cal-day ${kind} ${d === detailDay ? 'sel' : ''}`}
                  aria-label={`${formatDate(d)}: ${text}`}
                  aria-pressed={d === detailDay}
                  onClick={() => setSelDay(d)}
                >
                  <small>{parts(d).d}</small>
                  <strong aria-hidden>
                    {kind === 'perfect' ? (
                      <Icon name="star" size={12} />
                    ) : kind === 'tracked' ? (
                      x.done
                    ) : kind === 'future' ? (
                      '·'
                    ) : (
                      ''
                    )}
                  </strong>
                </button>
              );
            }}
          </Calendar>
        ) : mode === 'grid' ? (
          <div className="heat-scroll" tabIndex={0} role="region" aria-label="Habit grid, scrolls sideways">
            <table className="heat">
              <thead>
                <tr>
                  <th scope="col" className="heat-name">
                    Habit
                  </th>
                  {days.map((d) => (
                    <th key={d} scope="col">
                      <button
                        className={`day-btn ${d === detailDay ? 'sel' : ''}`}
                        onClick={() => setSelDay(d)}
                        aria-label={`Show ${formatDate(d)}`}
                      >
                        {parts(d).d}
                        <small>{WEEKDAYS[weekday(d)].slice(0, 2)}</small>
                      </button>
                    </th>
                  ))}
                  <th scope="col">Done</th>
                </tr>
              </thead>
              <tbody>
                {habits.map((h) => (
                  <tr key={h.id}>
                    <th scope="row" className="heat-name">
                      <HabitName h={h} onOpen={setHabit} />
                    </th>
                    {days.map((d) => (
                      <td key={d}>
                        <Cell
                          h={h}
                          d={d}
                          onPick={(c) => {
                            setSelDay(d);
                            setCell(c);
                          }}
                        />
                      </td>
                    ))}
                    <td className="total">{ledger.habitTotals(h, days).done}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="stack">
            <ul className="plain divided">
              {habits.map((h) => {
                const t = ledger.habitTotals(h, days);
                return (
                  <li key={h.id} className="lib-row">
                    <HabitName h={h} onOpen={setHabit} />
                    <span className="small">
                      ✓ {t.done} · — {t.missed} · ○ {t.eligible - t.done - t.missed} · {fmt(t.points)} pts
                    </span>
                  </li>
                );
              })}
            </ul>
            <details className="quiet-note">
              <summary>Each day this month</summary>
              <ol className="day-list">
                {days.map((d) => {
                  const x = ledger.day(d);
                  return (
                    <li key={d}>
                      <details>
                        <summary>
                          <span>
                            {WEEKDAYS[weekday(d)].slice(0, 3)} {parts(d).d}
                          </span>
                          <span className="small">
                            {x.eligible === 0
                              ? 'No habits'
                              : d > ledger.today
                                ? 'Upcoming'
                                : x.recorded
                                  ? `${x.done}/${x.eligible} done · +${fmt(x.earned)}`
                                  : 'Not tracked'}
                          </span>
                        </summary>
                        {dayList(d)}
                      </details>
                    </li>
                  );
                })}
              </ol>
            </details>
          </div>
        )}
        {habits.length > 0 &&
          (mode === 'calendar' ? (
            <details className="quiet-note">
              <summary>What the calendar colors mean</summary>
              <ul className="legend" aria-label="Legend">
                <li>
                  <span className="cal-key tracked" aria-hidden /> Habits done
                </li>
                <li>
                  <Icon name="star" size={14} /> Perfect day
                </li>
                <li>
                  <span className="cal-key untracked" aria-hidden /> Not tracked
                </li>
              </ul>
            </details>
          ) : (
            <details className="quiet-note">
              <summary>What the marks mean</summary>
              <Legend />
            </details>
          ))}
      </Panel>
      <Panel
        title={formatDate(detailDay, 'long')}
        action={
          <button className="btn small" onClick={() => openDay(detailDay)}>
            Open day
          </button>
        }
      >
        <p>
          {dd.recorded
            ? `${dd.done} done, ${dd.missed} missed, ${dd.eligible - dd.done - dd.missed} not marked. Earned ${fmt(dd.earned)} points${dd.perfect ? ' including the perfect-day bonus' : ''}.`
            : detailDay > ledger.today
              ? `${dd.eligible} habits planned.`
              : dd.eligible
                ? 'Nothing was marked on this day.'
                : 'No habits were scheduled.'}
        </p>
        {mode === 'calendar' && habits.length > 0 && (
          <details className="quiet-note">
            <summary>Habits that day</summary>
            {dayList(detailDay)}
          </details>
        )}
      </Panel>
      {mode === 'calendar' && habits.length > 0 && (
        <details className="panel quiet-list">
          <summary>Each habit this month</summary>
          <ul className="plain divided">
            {habits.map((h) => {
              const t = ledger.habitTotals(h, days);
              return (
                <li key={h.id} className="lib-row">
                  <HabitName h={h} onOpen={setHabit} />
                  <span className="small">
                    ✓ {t.done} of {t.eligible} · {fmt(t.points)} pts
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      {habit && <HabitSheet id={habit} month={month} onClose={() => setHabit(null)} />}
      {cell && <CellModal cell={cell} onClose={() => setCell(null)} />}
    </>
  );
}

function YearMonths({
  months,
  name,
  change,
  open,
}: {
  months: {
    month: string;
    earned: number;
    days: number;
    done: number;
    habitPoints: number;
    perfectBonus: number;
    taskPoints: number;
    spent: number;
    completion: number | null;
    untrackedDays: number;
  }[];
  name: (month: string) => string;
  change: (month: { month: string; earned: number }) => string;
  open: (month: string) => void;
}) {
  const active = months.filter((m) => m.days > 0 || m.earned > 0 || m.spent > 0);
  const quiet = months.filter((m) => !active.includes(m));
  const list = (items: typeof months) => (
    <ul className="plain month-cards">
      {items.map((m) => (
        <li key={m.month}>
          <details>
            <summary>
              <strong>{name(m.month)}</strong>
              <span>{fmt(m.earned)} pts</span>
            </summary>
            <dl className="kv">
              {(
                [
                  ['Days', m.days],
                  ['Done', fmt(m.done)],
                  ['Habits', fmt(m.habitPoints)],
                  ['Perfect', fmt(m.perfectBonus)],
                  ['Bonus', fmt(m.taskPoints)],
                  ['Change', change(m)],
                  ['Spent', fmt(m.spent)],
                  ['Completion', m.completion === null ? 'No data' : percent(m.completion)],
                  ['Untracked', m.untrackedDays],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <button className="btn small" onClick={() => open(m.month)}>
              Open {name(m.month)}
            </button>
          </details>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="stack-sm">
      {active.length > 0 ? list(active) : <p className="small muted">No month has marks yet.</p>}
      {quiet.length > 0 && (
        <details>
          <summary>
            {quiet.length} {quiet.length === 1 ? 'month' : 'months'} with no marks
          </summary>
          {list(quiet)}
        </details>
      )}
    </div>
  );
}

function YearView({ year, meeting }: { year: number; meeting: boolean }) {
  const { ledger, review, setReview } = useApp();
  const narrow = useNarrow(1100);
  const y = ledger.year(year);
  const months = meeting ? y.months.filter((m) => m.month === '2026-12') : y.months;
  const total = meeting ? months[0] : y.total;
  const open = (month: string) =>
    setReview({ ...review, view: 'month', month: meeting ? review.month : month });
  const sel = [...months].reverse().find((m) => m.earned > 0);
  const name = (m: string) => MONTHS[Number(m.slice(5)) - 1];
  const change = (m: { month: string; earned: number }) => {
    const before = ledger.month(addMonths(m.month, -1));
    return before.earned || m.earned ? signed(m.earned - before.earned) : '—';
  };

  return (
    <>
      <Summary
        s={total}
        label={meeting ? 'December 2026 total' : `${year} total`}
        compare={meeting ? undefined : pointsCompare(total, ledger.year(year - 1).total, String(year - 1))}
        from={meeting ? '2026-12-01' : `${year}-01-01`}
        to={meeting ? '2026-12-31' : `${year}-12-31`}
      />
      <TrendCharts
        from={meeting ? '2026-12-01' : `${year}-01-01`}
        to={meeting ? '2026-12-31' : `${year}-12-31`}
        grain={meeting ? 'day' : 'month'}
      />
      <HabitHistory
        from={meeting ? '2026-12-01' : `${year}-01-01`}
        to={meeting ? '2026-12-31' : `${year}-12-31`}
        grain={meeting ? 'day' : 'month'}
      />
      {narrow && sel && total.earned !== 0 && (
        <div className="chart-pick" aria-live="polite">
          <span>
            <strong>{fmt(sel.earned)}</strong> points in {name(sel.month)}
          </span>
          <button className="btn small" onClick={() => open(sel.month)}>
            Open month
          </button>
        </div>
      )}
      <Panel title="Month by month">
        {narrow ? (
          <YearMonths months={months} name={name} change={change} open={open} />
        ) : (
          <div className="table-scroll">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col">Days</th>
                  <th scope="col">Done</th>
                  <th scope="col">Habits</th>
                  <th scope="col">Perfect</th>
                  <th scope="col">Bonus</th>
                  <th scope="col">Earned</th>
                  <th scope="col">Change</th>
                  <th scope="col">Spent</th>
                  <th scope="col">Completion</th>
                  <th scope="col">Untracked</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => (
                  <tr key={m.month}>
                    <th scope="row">
                      <button className="link" onClick={() => open(m.month)}>
                        {name(m.month)}
                      </button>
                    </th>
                    <td>{m.days}</td>
                    <td>{fmt(m.done)}</td>
                    <td>{fmt(m.habitPoints)}</td>
                    <td>{fmt(m.perfectBonus)}</td>
                    <td>{fmt(m.taskPoints)}</td>
                    <td>
                      <strong>{fmt(m.earned)}</strong>
                    </td>
                    <td>{change(m)}</td>
                    <td>{fmt(m.spent)}</td>
                    <td>{m.completion === null ? 'No data' : percent(m.completion)}</td>
                    <td>{m.untrackedDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}

function niceMax(n: number) {
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= n) return m * p;
  return 10 * p;
}
