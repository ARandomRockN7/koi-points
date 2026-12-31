import { useEffect, useId, useMemo, useState } from 'react';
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
  WEEKDAYS,
  asWeekStart,
  daysFromWeekStart,
  weekdayOrder,
} from '../domain/dates';
import { enterMeeting, exitMeeting, meetingAvailable, resolveReview, weekStart } from '../domain/review';
import { checkinStats } from '../domain/routines';
import { fmt, isValidHabit, percent, signed, type CellState, type PeriodSummary } from '../domain/scoring';
import type { Habit } from '../domain/types';
import { Icon } from './icons';
import { dayActivityLabel } from './presentation';
import { HabitRow, MarkKey } from './Today';
import { PageAdd } from './Extras';
import { CategoryFilter, Empty, Modal, Panel, TabPanel, Tabs, useApp, useNarrow, useSession } from './ui';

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
  const { review, setReview, today, ledger } = useApp();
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
  const periodId = useId();

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Progress</h1>
        <div className="row">
          <div className="lifetime-chip" title="Lifetime balance does not change with the period">
            <span>Lifetime available</span>
            <strong data-testid="lifetime">
              {ledger.wallet.usable ? fmt(ledger.wallet.available) : 'On hold'}
            </strong>
          </div>
          <PageAdd />
        </div>
      </div>

      <div className="toolbar">
        <Tabs
          id={periodId}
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
        {meetingAvailable(today) &&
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
            <input
              type="date"
              aria-label="Week of"
              value={r.week}
              onChange={(e) =>
                isIsoDate(e.target.value) && setReview({ ...review, week: weekStart(e.target.value) })
              }
            />
          ) : (
            <>
              {r.view === 'month' && (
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
              )}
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
            </>
          )}
        </div>
      )}
      {r.meeting && (
        <p className="alert info">
          December 2026 meeting view. Your previous period comes back when you exit.
        </p>
      )}

      <TabPanel id={periodId} value="week" selected={r.view === 'week'}>
        <WeekView week={r.week} />
      </TabPanel>
      <TabPanel id={periodId} value="month" selected={r.view === 'month'}>
        <MonthView month={r.month} />
      </TabPanel>
      <TabPanel id={periodId} value="year" selected={r.view === 'year'}>
        <YearView year={r.year} meeting={r.meeting} />
      </TabPanel>
    </div>
  );
}

function PracticeTotals() {
  const { ledger, today } = useApp();
  const t = useMemo(() => {
    let recent = 0;
    for (let i = 0; i < 7; i++) if (ledger.day(addDays(today, -i)).done > 0) recent++;
    const weeks = new Map<string, number>();
    for (const d of ledger.days.values())
      if (d.done) weeks.set(weekStart(d.date), (weeks.get(weekStart(d.date)) ?? 0) + d.done);
    return { recent, best: Math.max(0, ...weeks.values()) };
  }, [ledger, today]);
  if (!t.best) return null;
  return (
    <p className="practice-totals small">
      <span>Practiced {t.recent} of the last 7 days</span>
      <span>Best week: {fmt(t.best)} habits</span>
    </p>
  );
}

function Breakdown({ s }: { s: PeriodSummary }) {
  const partsOf = [
    { key: 'habits', label: 'Habits', value: s.habitPoints },
    { key: 'perfect', label: 'Perfect days', value: s.perfectBonus },
    { key: 'tasks', label: 'Bonus tasks', value: s.taskPoints },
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
            {p.label} <strong>{fmt(p.value)}</strong>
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

function Summary({
  s,
  label,
  compare,
  scope,
}: {
  s: PeriodSummary;
  label: string;
  compare?: string;
  scope?: string;
}) {
  return (
    <Panel title={label} className="period-panel">
      <div data-testid="period-stats" className="stack-sm">
        {scope && <p className="small muted">{scope}</p>}
        <p className="period-lead">
          {s.days
            ? `${fmt(s.done)} of ${fmt(s.eligible)} habits done across ${fmt(s.days)} marked ${s.days === 1 ? 'day' : 'days'}.`
            : 'No habits marked in this period yet.'}
        </p>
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
        {compare && <p className="small muted">{compare}</p>}
        <div className="stats">
          <Stat label="Days marked" value={fmt(s.days)} />
          <Stat label="Habits completed" value={fmt(s.done)} />
          <Stat label="Net spent" value={fmt(s.spent)} />
        </div>
      </div>
      <Breakdown s={s} />
      <p className="small muted">
        {s.completion === null
          ? 'No days have been marked in this period yet, so there is no completion rate.'
          : `Completion is ${fmt(s.done)} done out of ${fmt(s.eligible)} habits on days with at least one mark.`}{' '}
        {s.missed > 0 && `${fmt(s.missed)} missed. `}
        {s.untrackedDays > 0 &&
          `${s.untrackedDays} ${s.untrackedDays === 1 ? 'day has' : 'days have'} no marks.`}
      </p>
      <PracticeTotals />
    </Panel>
  );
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
  const { ledger, openDay, canMark } = useApp();
  return (
    <Modal title={formatDate(cell.date, 'long')} onClose={onClose}>
      {canMark && cell.date <= ledger.today && <MarkKey />}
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
  const { state, learnerId } = useApp();
  const [cat, setCat] = useSession('progress-cat', '');
  const all = state.data.habits.filter(
    (h) =>
      isValidHabit(h) &&
      h.startDate! <= days[days.length - 1] &&
      (!h.endDate || h.endDate >= days[0]) &&
      (!learnerId || !h.assignedTo?.length || h.assignedTo.includes(learnerId)),
  );
  const cats = [...new Set(all.map((h) => h.category || 'General'))].sort();
  const active = cats.includes(cat) ? cat : '';
  const habits = all.filter((h) => !active || (h.category || 'General') === active);
  return { habits, all, active, filter: <CategoryFilter cats={cats} value={active} onChange={setCat} /> };
}

function HabitName({ h, onOpen }: { h: Habit; onOpen: (id: string) => void }) {
  return (
    <button className="habit-link" onClick={() => onOpen(h.id)} aria-haspopup="dialog">
      {h.name}
    </button>
  );
}

function Calendar({ month, children }: { month: string; children: (d: string) => React.ReactNode }) {
  const { state } = useApp();
  const weekStart = asWeekStart(state.data.settings.weekStart);
  const days = monthDays(month);
  return (
    <div className="calendar">
      {weekdayOrder(weekStart).map((w) => (
        <span key={w} className="cal-head" aria-hidden>
          {w.slice(0, 2)}
        </span>
      ))}
      {Array.from({ length: daysFromWeekStart(days[0], weekStart) }, (_, i) => (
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
  const t = ledger.habitTotals(h, monthDays(month));
  const stats = checkinStats(
    monthDays(month).map((date) => ({ date, state: ledger.cell(h, date) })),
    ledger.today,
  );
  const marked = stats.done + stats.missed;
  return (
    <>
      <Modal title={h.name} onClose={onClose}>
        <p className="muted">{formatMonth(month)}</p>
        <p className="period-lead" data-testid="habit-scheduled">
          {stats.due
            ? `${stats.done} of ${stats.due} scheduled days done · ${percent(stats.completion ?? 0)}`
            : 'No scheduled days yet'}
        </p>
        <dl className="kv">
          <div>
            <dt>Done on scheduled days</dt>
            <dd>
              {stats.done} of {stats.due}
            </dd>
          </div>
          <div>
            <dt>Done on marked days</dt>
            <dd>{marked ? `${stats.done} of ${marked}` : 'No check-ins yet'}</dd>
          </div>
          <div>
            <dt>Check-ins</dt>
            <dd>{stats.checkins}</dd>
          </div>
          <div>
            <dt>Missed</dt>
            <dd>{stats.missed}</dd>
          </div>
          <div>
            <dt>Unmarked</dt>
            <dd>{stats.unmarked}</dd>
          </div>
          <div>
            <dt>Points earned</dt>
            <dd>{fmt(t.points)}</dd>
          </div>
        </dl>
        <ol className="plain small" aria-label="Day list">
          {monthDays(month).map((date) => (
            <li key={date}>
              {formatDate(date)} · {ledger.cell(h, date)}
            </li>
          ))}
        </ol>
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
  const { habits, all, active, filter } = useHabitsIn(days);
  const [cell, setCell] = useState<CellRef | null>(null);
  const [habit, setHabit] = useState<string | null>(null);
  return (
    <>
      <Summary
        s={s}
        label={`Week of ${formatDate(week)}`}
        scope={active ? `All habits. Showing ${habits.length} of ${all.length} habits.` : 'All habits'}
      />
      <Panel title="Habit by day">
        {filter}
        {active && (
          <p className="small muted">
            Showing {habits.length} of {all.length} habits. Day totals stay on the full ledger.
          </p>
        )}
        <Legend />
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
  const [mode, setMode] = useSession<'calendar' | 'grid' | 'list'>('progress-layout', () =>
    window.innerWidth < 700 ? 'calendar' : 'grid',
  );
  const layoutId = useId();
  const [cell, setCell] = useState<CellRef | null>(null);
  const [selDay, setSelDay] = useState<string | null>(null);
  const [habit, setHabit] = useState<string | null>(progressHabit);
  useEffect(() => {
    if (progressHabit) {
      setHabit(progressHabit);
      clearProgressHabit();
    }
  }, [progressHabit]);
  const { habits, all, active, filter } = useHabitsIn(days);
  const detailDay =
    selDay && monthOf(selDay) === month
      ? selDay
      : monthOf(date) === month
        ? date
        : ([...days].reverse().find((d) => {
            const x = ledger.day(d);
            return x.recorded || x.taskPoints;
          }) ?? days[0]);
  const dd = ledger.day(detailDay);
  const prevMonth = addMonths(month, -1);
  const prev = ledger.month(prevMonth);
  const diff = s.earned - prev.earned;
  const prevName = MONTHS[Number(prevMonth.slice(5)) - 1];
  const compare =
    prev.days > 0 && s.days > 0
      ? diff === 0
        ? `The same number of points as ${prevName}.`
        : `${fmt(Math.abs(diff))} ${diff > 0 ? 'more' : 'fewer'} points than ${prevName}.`
      : undefined;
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
      <Summary
        s={s}
        label={formatMonth(month)}
        compare={compare}
        scope={active ? `All habits. Showing ${habits.length} of ${all.length} habits.` : 'All habits'}
      />
      <Panel
        title="Habit by day"
        action={
          <Tabs
            id={layoutId}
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
        {active && (
          <p className="small muted">
            Showing {habits.length} of {all.length} habits. Day totals stay on the full ledger.
          </p>
        )}
        {habits.length === 0 && mode === 'grid' ? (
          <Empty title="No habits in this month">Habits appear here from their start date.</Empty>
        ) : habits.length === 0 && !days.some((d) => ledger.day(d).taskPoints) ? (
          <Empty title="No habits in this month">Habits appear here from their start date.</Empty>
        ) : (
          <>
            <TabPanel id={layoutId} value="calendar" selected={mode === 'calendar'}>
              <ul className="legend" aria-label="Legend">
                <li>
                  <span className="cal-key tracked" aria-hidden /> Habits done
                </li>
                <li>
                  <span aria-hidden>★</span> Perfect day
                </li>
                <li>
                  <span aria-hidden>+</span> Bonus task
                </li>
                <li>
                  <span className="cal-key untracked" aria-hidden /> Not tracked
                </li>
              </ul>
              <Calendar month={month}>
                {(d) => {
                  const x = ledger.day(d);
                  const kind =
                    x.eligible === 0 && !x.taskPoints
                      ? 'none'
                      : d > ledger.today
                        ? 'future'
                        : x.perfect
                          ? 'perfect'
                          : x.recorded || x.taskPoints
                            ? 'tracked'
                            : 'untracked';
                  const text = dayActivityLabel(x, d > ledger.today);
                  return (
                    <button
                      className={`cal-day ${kind} ${d === detailDay ? 'sel' : ''}`}
                      aria-label={`${formatDate(d)}: ${text}`}
                      aria-pressed={d === detailDay}
                      onClick={() => setSelDay(d)}
                    >
                      <small>{parts(d).d}</small>
                      <strong aria-hidden>
                        {kind === 'perfect'
                          ? '★'
                          : x.recorded
                            ? x.done
                            : x.taskPoints
                              ? '+'
                              : kind === 'future'
                                ? '·'
                                : ''}
                      </strong>
                    </button>
                  );
                }}
              </Calendar>
            </TabPanel>
            <TabPanel id={layoutId} value="grid" selected={mode === 'grid'}>
              {habits.length === 0 ? (
                <Empty title="No habits in this month">Habits appear here from their start date.</Empty>
              ) : (
                <>
                  <Legend />
                  <div
                    className="heat-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Habit grid, scrolls sideways"
                  >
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
                </>
              )}
            </TabPanel>
            <TabPanel id={layoutId} value="list" selected={mode === 'list'}>
              <Legend />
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
                              {dayActivityLabel(x, d > ledger.today)}
                              {x.recorded ? ` · +${fmt(x.earned)} pts` : ''}
                            </span>
                          </summary>
                          {dayList(d)}
                        </details>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </TabPanel>
          </>
        )}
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
              : dd.taskPoints
                ? `No habit marks · +${fmt(dd.taskPoints)} task points.`
                : dd.eligible
                  ? 'Nothing was marked on this day.'
                  : 'No habits were scheduled.'}
          {active ? ' Day totals include all habits.' : ''}
        </p>
        {mode === 'calendar' && dayList(detailDay)}
      </Panel>
      {mode === 'calendar' && habits.length > 0 && (
        <Panel title="Each habit">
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
        </Panel>
      )}
      {habit && <HabitSheet id={habit} month={month} onClose={() => setHabit(null)} />}
      {cell && <CellModal cell={cell} onClose={() => setCell(null)} />}
    </>
  );
}

function YearView({ year, meeting }: { year: number; meeting: boolean }) {
  const { ledger, review, setReview } = useApp();
  const narrow = useNarrow();
  const [picked, setPicked] = useState<string | null>(null);
  const y = ledger.year(year);
  const months = meeting ? y.months.filter((m) => m.month === '2026-12') : y.months;
  const total = meeting ? months[0] : y.total;
  const max = Math.max(1, ...months.map((m) => m.earned));
  const tick = niceMax(max);
  const open = (month: string) =>
    setReview({ ...review, view: 'month', month: meeting ? review.month : month });
  const sel = months.find((m) => m.month === picked) ?? [...months].reverse().find((m) => m.earned > 0);
  const name = (m: string) => MONTHS[Number(m.slice(5)) - 1];
  const change = (m: (typeof months)[number]) => {
    const before = ledger.month(addMonths(m.month, -1));
    return before.earned || m.earned ? signed(m.earned - before.earned) : '—';
  };

  return (
    <>
      <Summary s={total} label={meeting ? 'December 2026 total' : `${year} total`} />
      <Panel title="Points earned by month">
        {total.earned === 0 ? (
          <Empty title={`No points earned in ${year}`}>
            Earned points will show up here as habits are marked.
          </Empty>
        ) : (
          <>
            {narrow && sel && (
              <div className="chart-pick" aria-live="polite">
                <span>
                  <strong>{fmt(sel.earned)}</strong> points in {name(sel.month)}
                </span>
                <button className="btn small" onClick={() => open(sel.month)}>
                  Open month
                </button>
              </div>
            )}
            <figure className="chart" aria-label={`Points earned by month in ${year}`}>
              <div className="chart-axis" aria-hidden>
                <span>{fmt(tick)}</span>
                <span>{fmt(tick / 2)}</span>
                <span>0</span>
              </div>
              <div className="chart-bars">
                {months.map((m) => (
                  <button
                    key={m.month}
                    className={`chart-col ${narrow && sel?.month === m.month ? 'sel' : ''}`}
                    onClick={() => (narrow ? setPicked(m.month) : open(m.month))}
                    aria-pressed={narrow ? sel?.month === m.month : undefined}
                    aria-label={`${formatMonth(m.month)}: ${fmt(m.earned)} points`}
                  >
                    <span className="chart-val">{m.earned ? fmt(m.earned) : ''}</span>
                    <span className="chart-bar" style={{ height: `${(m.earned / tick) * 100}%` }} />
                    <span className="chart-label">{name(m.month).slice(0, narrow ? 1 : 3)}</span>
                  </button>
                ))}
              </div>
            </figure>
          </>
        )}
      </Panel>
      <Panel title="Month by month">
        {narrow ? (
          <ul className="plain month-cards">
            {months.map((m) => (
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
