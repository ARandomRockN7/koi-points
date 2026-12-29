import { useEffect, useId, useRef, useState } from 'react';
import {
  addDays,
  diffDays,
  formatDate,
  isIsoDate,
  parts,
  weekday,
  WEEKDAYS,
  weekIndex,
} from '../domain/dates';
import { CategoryIcon, Icon } from './icons';
import { weekStart } from '../domain/review';
import { fmt, funding, goalReward, percent, pointsCompare } from '../domain/scoring';
import type { Habit } from '../domain/types';
import { Bar, Empty, Modal, Panel, StatTiles, useApp } from './ui';

export const weekOf = (d: string) => {
  const start = addDays(d, -weekIndex(d));
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
};

export function Wallet({ compact, sheet }: { compact?: boolean; sheet?: boolean }) {
  const { ledger, go, isReviewer } = useApp();
  const w = ledger.wallet;
  if (!w.usable)
    return (
      <div className="alert error" role="alert">
        <strong>The wallet is on hold.</strong> A reward record needs fixing:{' '}
        {w.blocked.map((p) => `${p.id ?? 'unknown'} (${ledger.assessments.get(p.key)!.blocking})`).join(', ')}
        .{' '}
        {isReviewer ? (
          <button className="link" onClick={() => go('family')}>
            Fix it in Review
          </button>
        ) : (
          'A family reviewer can fix it.'
        )}
      </div>
    );
  return (
    <details className={`wallet ${compact ? 'compact' : ''}`} open={sheet || undefined}>
      <summary>
        <span className="wallet-main">
          <span className="label">Available</span>
          <strong data-testid={sheet ? undefined : 'balance'}>{fmt(w.available)}</strong>
          <span className="unit">points</span>
        </span>
        <span className="wallet-more">Details</span>
      </summary>
      <dl className="wallet-grid">
        <div>
          <dt>Lifetime earned</dt>
          <dd>{fmt(w.earned)}</dd>
        </div>
        <div>
          <dt>Net spent</dt>
          <dd>{fmt(w.spent)}</dd>
        </div>
        <div>
          <dt>Days marked</dt>
          <dd>{fmt(w.daysMarked)}</dd>
        </div>
      </dl>
      <p className="small muted">
        Earned from habits {fmt(w.habitPoints)}, perfect days {fmt(w.perfectBonus)} and bonus tasks{' '}
        {fmt(w.taskPoints)}.
        {w.heldPoints > 0
          ? ` ${fmt(w.heldPoints)} points stay on hold until that day’s core tasks are done.`
          : ''}{' '}
        Spent {fmt(w.debits)} on approved rewards
        {w.refunds ? `, minus ${fmt(w.refunds)} refunded` : ''}. Available is lifetime earned minus net spent.
      </p>
    </details>
  );
}

function FamilyGoals() {
  const { state, go, isReviewer } = useApp();
  const goals = state.data.goals.filter((g) => g.status !== 'Done');
  return (
    <Panel
      title="Goals"
      action={
        <button className="link" onClick={() => go('plans')}>
          All goals
        </button>
      }
    >
      {goals.length === 0 ? (
        <p className="small muted">
          {isReviewer
            ? 'No family goals yet. Add one from Add, or open Goals.'
            : 'Family goals will show up here.'}
        </p>
      ) : (
        <ul className="plain plan-list">
          {goals.slice(0, 3).map((g) => (
            <li key={g.id}>
              <strong>{g.name}</strong>
              {g.detail && <small className="muted">{g.detail}</small>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function GoalCard() {
  const { ledger, state, requestReward, canMark, go } = useApp();
  const r = goalReward(state.data);
  if (!r)
    return (
      <Panel title="Reward goal">
        <p>No goal reward chosen yet.</p>
        <button className="btn" onClick={() => go('rewards')}>
          Choose a reward
        </button>
      </Panel>
    );
  const f = funding(r.cost, ledger.wallet.available);
  return (
    <Panel title="Reward goal" className="goal">
      <p className="goal-name">
        <CategoryIcon category={r.category} name={r.name} picture={r.picture} /> {r.name}
      </p>
      {!ledger.wallet.usable ? (
        <p className="small muted">Costs {fmt(r.cost)} pts. Funding is hidden while the wallet is on hold.</p>
      ) : (
        <>
          <Bar value={f.ratio} label={`${r.name} funding`} />
          <dl className="kv">
            <div>
              <dt>Cost</dt>
              <dd>{fmt(r.cost)}</dd>
            </div>
            <div>
              <dt>Still needed</dt>
              <dd>{fmt(f.needed)}</dd>
            </div>
            <div>
              <dt>Funded</dt>
              <dd>{percent(f.ratio)}</dd>
            </div>
          </dl>
        </>
      )}
      <div className="row">
        {canMark && r.availability === 'Available' && ledger.wallet.usable && (
          <button className={`btn ${f.affordable ? 'gold' : ''}`} onClick={() => requestReward(r.id)}>
            Request this reward
          </button>
        )}
        <button className="link" onClick={() => go('rewards')}>
          All rewards
        </button>
      </div>
    </Panel>
  );
}

function DateHead() {
  const { ledger, date, setDate, today } = useApp();
  const picker = useRef<HTMLInputElement>(null);
  const offset = diffDays(today, date);
  const heading =
    offset === 0
      ? 'Today'
      : offset === -1
        ? 'Yesterday'
        : offset === 1
          ? 'Tomorrow'
          : formatDate(date, 'short');
  return (
    <div className="date-block">
      <div className="date-head">
        <div className="date-title">
          <h1>{heading}</h1>
          <p className="date-sub" data-testid="selected-date">
            <Icon name="calendar" size={16} />
            {formatDate(date, 'long')}
            {offset < 0 && <span className="pill">Past day</span>}
            {offset > 0 && <span className="pill">Planning</span>}
          </p>
          <input
            ref={picker}
            className="date-overlay"
            type="date"
            aria-label="Choose a date"
            value={date}
            onClick={() => {
              try {
                picker.current?.showPicker();
              } catch {}
            }}
            onChange={(e) => isIsoDate(e.target.value) && setDate(e.target.value)}
          />
        </div>
        {date !== today && (
          <button className="btn small" onClick={() => setDate(today)}>
            Back to today
          </button>
        )}
      </div>
      <div className="week-strip" role="group" aria-label="This week">
        <button className="strip-arrow" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
          <Icon name="left" size={18} />
        </button>
        {weekOf(date).map((d) => {
          const x = ledger.day(d);
          return (
            <button
              key={d}
              className={`strip-day ${d === today ? 'is-today' : ''}`}
              aria-pressed={d === date}
              aria-label={`${formatDate(d, 'long')}${x.perfect ? ', perfect day' : x.recorded ? ', has marks' : ''}`}
              onClick={() => setDate(d)}
            >
              <small>{WEEKDAYS[weekday(d)][0]}</small>
              <strong>{parts(d).d}</strong>
              <span className={`strip-dot ${x.perfect ? 'perfect' : x.recorded ? 'on' : ''}`} aria-hidden>
                {x.perfect ? <Icon name="star" size={10} /> : null}
              </span>
            </button>
          );
        })}
        <button className="strip-arrow" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>
          <Icon name="right" size={18} />
        </button>
      </div>
    </div>
  );
}

export function Today() {
  const { ledger, date, today, canMark, isReviewer, go, focusHabit, state } = useApp();
  const day = ledger.day(date);
  const habits = ledger.eligibleHabits(date);
  const opening = state.data.settings.openingDate;
  const beforeStart = !!opening && date < opening;
  const future = date > today || beforeStart;
  const first = useRef(true);
  const [pointsOpen, setPointsOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const was = useRef({ date, perfect: day.perfect });

  useEffect(() => {
    const prev = was.current;
    was.current = { date, perfect: day.perfect };
    if (prev.date !== date || prev.perfect || !day.perfect) {
      setCelebrate(false);
      return;
    }
    setCelebrate(true);
    const t = setTimeout(() => setCelebrate(false), 2400);
    return () => clearTimeout(t);
  }, [date, day.perfect]);

  useEffect(() => {
    if (focusHabit) {
      const el = document.getElementById(`habit-${focusHabit}`);
      el?.scrollIntoView({ block: 'center' });
      el?.querySelector<HTMLElement>('.mark.done:not(:disabled)')?.focus({ preventScroll: true });
      first.current = false;
      return;
    }
    if (first.current) {
      first.current = false;
      return;
    }
    if (window.scrollY > 0) window.scrollTo({ top: 0 });
  }, [date, focusHabit]);

  const left = day.eligible - day.done - day.missed;
  const streak = ledger.streaks();
  const tasks = state.data.bonusTasks.filter(
    (t) => t.status === 'Not started' || t.status === 'In progress' || t.status === 'Done',
  );
  const openHabits = habits.filter((h) => ledger.mark(date, h.id)?.status !== 'Done');
  const doneHabits = habits.filter((h) => ledger.mark(date, h.id)?.status === 'Done');
  return (
    <div className="today-layout">
      <div className="today-main">
        <DateHead />

        {opening && (beforeStart || today < opening) && (
          <p className="alert info start-note">
            Khoi’s tracking starts {formatDate(opening, 'long')}. Days before that are not part of the record.
          </p>
        )}

        <div className="points-glance">
          <p>
            <strong>Perfect day +{fmt(day.perfectRate)}</strong>
            <span>
              {habits.length
                ? 'Each habit shows its points. Finish them all for the bonus.'
                : 'Habit points stay in one list until you want them.'}
            </span>
          </p>
          <button className="btn small" onClick={() => setPointsOpen(true)}>
            Point values
          </button>
        </div>
        {pointsOpen && <PointValues date={date} onClose={() => setPointsOpen(false)} />}

        <div
          className={`day-summary ${day.perfect ? 'perfect' : ''} ${celebrate ? 'celebrate' : ''}`}
          data-testid="day-summary"
        >
          <div className="day-line">
            <strong>
              {day.done} of {day.eligible} done
            </strong>
            <span className="earned" data-testid="day-earned">
              +{fmt(day.earned)} pts
            </span>
          </div>
          <Bar value={day.eligible ? day.done / day.eligible : 0} label="Habits done" />
          {streak.current > 0 && !beforeStart && (
            <p className="small streak-line" data-testid="today-streak">
              {streak.current}-day streak
            </p>
          )}
          {day.perfect && !future ? (
            <>
              <p className="small perfect-note">
                Perfect day. {fmt(day.perfectBonus)} bonus points included.
              </p>
              <dl className="tiles">
                <div>
                  <dt>Habits done</dt>
                  <dd>{day.done}</dd>
                </div>
                <div>
                  <dt>Habit points</dt>
                  <dd>{fmt(day.habitPoints)}</dd>
                </div>
                <div>
                  <dt>Perfect bonus</dt>
                  <dd>+{fmt(day.perfectBonus)}</dd>
                </div>
              </dl>
              {day.taskPoints > 0 && (
                <p className="small">Includes {fmt(day.taskPoints)} from bonus tasks.</p>
              )}
              {day.heldPoints > 0 && (
                <p className="small">
                  {fmt(day.heldPoints)} points stay on hold until every core task for this day is done.
                </p>
              )}
            </>
          ) : (
            <p className="small">
              {beforeStart && opening
                ? 'Check-ins stay closed until then.'
                : future
                  ? 'This day hasn’t happened yet. Check-ins open on the day itself.'
                  : day.eligible === 0
                    ? 'No habits are scheduled for this day.'
                    : left > 0
                      ? `${left} still to mark. Finish all ${day.eligible} for a ${fmt(day.perfectRate)}-point perfect-day bonus.`
                      : `All marked. You did ${day.done} ${date === today ? 'today' : 'that day'}.`}
              {day.taskPoints > 0 && ` Includes ${fmt(day.taskPoints)} from bonus tasks.`}
              {day.heldPoints > 0 &&
                ` ${fmt(day.heldPoints)} points stay on hold until every core task for this day is done.`}
            </p>
          )}
        </div>

        <WeekGlance date={date} beforeStart={beforeStart} opening={opening} />

        <CoreTasks date={date} future={future} beforeStart={beforeStart} />

        <div className="list-head">
          <h2>
            Habits
            {habits.length > 0 && left > 0 && !future ? ` · ${left} left` : ''}
          </h2>
          <button className="link small habits-jump" onClick={() => go('habits')}>
            Habit library
          </button>
        </div>

        {habits.length === 0 ? (
          <Empty title="Nothing scheduled">
            {beforeStart && opening
              ? 'Habits show up here when tracking starts.'
              : isReviewer
                ? 'Add a habit to start tracking.'
                : 'Habits will show up here once a family reviewer adds them.'}
          </Empty>
        ) : (
          <>
            {openHabits.length > 0 && (
              <ul className="habit-list" aria-label="Habits">
                {openHabits.map((h) => (
                  <HabitRow
                    key={h.id}
                    habit={h}
                    date={date}
                    future={future}
                    beforeStart={beforeStart}
                    opening={opening}
                    focused={focusHabit === h.id}
                  />
                ))}
              </ul>
            )}
            {doneHabits.length > 0 && (
              <div className="done-group">
                <p className="done-label">Done · {doneHabits.length}</p>
                <ul className="habit-list" aria-label="Completed habits">
                  {doneHabits.map((h) => (
                    <HabitRow
                      key={h.id}
                      habit={h}
                      date={date}
                      future={future}
                      beforeStart={beforeStart}
                      opening={opening}
                      focused={focusHabit === h.id}
                    />
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {tasks.length > 0 && (
          <details className="bonus-row">
            <summary>
              <Icon name="task" size={18} />
              <span>Bonus tasks · {tasks.length} open</span>
            </summary>
            <ul className="plain">
              {tasks.map((t) => (
                <li key={t.id} className="task-mini">
                  <CategoryIcon category={t.category} name={t.name} picture={t.picture} />
                  <div>
                    <strong>{t.name}</strong>
                    <small>
                      {fmt(t.points)} pts · {t.status === 'Done' ? 'Waiting for approval' : t.status}
                    </small>
                  </div>
                  {canMark && <TaskDone id={t.id} done={t.status === 'Done'} />}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <aside className="today-side">
        <Wallet />
        <FamilyGoals />
        <GoalCard />
      </aside>
    </div>
  );
}

function PointValues({ date, onClose }: { date: string; onClose: () => void }) {
  const { ledger, state, isReviewer, go } = useApp();
  const opening = state.data.settings.openingDate;
  const on = opening && date < opening ? opening : date;
  const habits = state.data.habits.filter((h) => !h.draft);
  const laterPerfect = state.data.perfectRates
    .filter((r) => r.startDate > on)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return (
    <Modal title="Point values" onClose={onClose}>
      <p className="small muted">
        A perfect day adds {fmt(ledger.day(date).perfectRate)} points when every scheduled habit is done.
        {laterPerfect
          ? ` That bonus changes to ${fmt(laterPerfect.points)} on ${formatDate(laterPerfect.startDate)}.`
          : ''}
      </p>
      <ul className="point-list">
        {habits.map((h) => {
          const later = h.rates
            .filter((r) => r.effectiveDate > on)
            .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))[0];
          return (
            <li key={h.id}>
              <CategoryIcon category={h.category} name={h.name} picture={h.picture} />
              <span>
                <strong>{h.name}</strong>
                {later && (
                  <small>
                    Changes to {fmt(later.points)} on {formatDate(later.effectiveDate)}
                  </small>
                )}
              </span>
              <b>{fmt(ledger.scheduledPoints(h, on))}</b>
            </li>
          );
        })}
      </ul>
      {isReviewer && (
        <button
          className="btn primary"
          onClick={() => {
            onClose();
            go('habits');
          }}
        >
          Change point values
        </button>
      )}
    </Modal>
  );
}

function WeekGlance({
  date,
  beforeStart,
  opening,
}: {
  date: string;
  beforeStart: boolean;
  opening: string | null;
}) {
  const { ledger, today, go, isReviewer } = useApp();
  const start = weekStart(date);
  const prevStart = addDays(start, -7);
  const current = ledger.week(start);
  const previous = ledger.week(prevStart);
  const compare = pointsCompare(current, previous, 'last week');
  const core = ledger.corePeriod(date, date);
  const plans = ledger.planCounts(today);
  const review = ledger.reviewCounts();
  const waiting = review.requests + review.bonusWaiting + review.projectsWaiting + review.repairs;
  const closed = beforeStart || (!!opening && today < opening);
  return (
    <Panel title="This week" className="week-glance">
      {closed ? (
        <p className="small muted info-note" data-testid="week-glance-closed">
          Tracking starts {opening ? formatDate(opening, 'long') : 'soon'}. This week’s numbers stay at zero
          until then. Unmarked days are not misses.
        </p>
      ) : (
        <>
          <StatTiles
            testid="week-glance"
            items={[
              { label: 'Days marked', value: fmt(current.days), testid: 'week-days-marked' },
              { label: 'Points earned', value: fmt(current.earned), testid: 'week-earned' },
              {
                label: 'Completion',
                value: current.completion === null ? '—' : percent(current.completion),
                testid: 'week-completion',
              },
              { label: 'Perfect days', value: fmt(current.perfectDays), testid: 'week-perfect' },
            ]}
          />
          {compare && (
            <p className="small muted info-note" data-testid="week-compare">
              {compare}
            </p>
          )}
          <p className="small muted info-note">
            Practiced {ledger.practicedInLast(7, date <= today ? date : today)} of the last 7 days. Unmarked
            days are not misses.
          </p>
        </>
      )}
      {(core.due > 0 || plans.goalsOpen > 0 || plans.projectsOpen > 0 || (isReviewer && waiting > 0)) && (
        <StatTiles
          testid="today-plans"
          items={[
            ...(core.due > 0
              ? [
                  {
                    label: 'Core tasks today',
                    value: `${fmt(core.done)} of ${fmt(core.due)}`,
                    testid: 'core-today',
                  },
                ]
              : []),
            ...(plans.goalsOpen > 0
              ? [{ label: 'Open goals', value: fmt(plans.goalsOpen), testid: 'open-goals' }]
              : []),
            ...(plans.projectsOpen + plans.projectsWaiting > 0
              ? [
                  {
                    label: 'Open projects',
                    value: fmt(plans.projectsOpen + plans.projectsWaiting),
                    testid: 'open-projects',
                  },
                ]
              : []),
            ...(isReviewer && waiting > 0
              ? [{ label: 'Waiting for review', value: fmt(waiting), testid: 'waiting-review' }]
              : []),
          ]}
        />
      )}
      <div className="row">
        <button className="link" onClick={() => go('progress')}>
          See progress
        </button>
        {(plans.goalsOpen > 0 || plans.projectsOpen > 0 || core.due > 0) && (
          <button className="link" onClick={() => go('plans')}>
            Open plans
          </button>
        )}
        {isReviewer && waiting > 0 && (
          <button className="link" onClick={() => go('family')}>
            Open review
          </button>
        )}
      </div>
    </Panel>
  );
}

function CoreTasks({ date, future, beforeStart }: { date: string; future: boolean; beforeStart: boolean }) {
  const { state, ledger, canMark, run, busy, go } = useApp();
  const tasks = state.data.coreTasks.filter(
    (t) => t.startDate <= date && (t.endDate === null || date <= t.endDate),
  );
  if (!tasks.length) return null;
  const open = ledger.coreOpen(date);
  return (
    <section className="core-block" aria-labelledby="core-heading">
      <div className="list-head">
        <h2 id="core-heading">Core tasks</h2>
        <button className="link small" onClick={() => go('plans')}>
          Goals
        </button>
      </div>
      <p className="small muted">
        These are required for the day. Points stay on hold until each one is done.
      </p>
      <ul className="habit-list" aria-label="Core tasks">
        {tasks.map((t) => {
          const done = state.data.coreMarks.some((m) => m.date === date && m.coreId === t.id);
          return (
            <li key={t.id} className="habit">
              <CategoryIcon category={null} name={t.name} picture={t.picture} />
              <div className="habit-main">
                <strong>{t.name}</strong>
                {t.definition && <small>{t.definition}</small>}
              </div>
              <button
                type="button"
                className="mark done"
                aria-pressed={done}
                aria-label={done ? `${t.name} done` : `Mark ${t.name} done`}
                disabled={!canMark || busy || future || beforeStart}
                onClick={() => run('core.mark', { id: t.id, date, status: done ? null : 'Done' })}
              >
                {done ? <Icon name="check" size={18} /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {open.length > 0 && !future && !beforeStart && (
        <p className="small">Still open: {open.map((t) => t.name).join(', ')}.</p>
      )}
    </section>
  );
}

function TaskDone({ id, done }: { id: string; done: boolean }) {
  const { run, busy } = useApp();
  return (
    <button
      className="btn small"
      disabled={busy}
      onClick={() => run('task.progress', { id, status: done ? 'In progress' : 'Done' })}
    >
      {done ? 'Not done yet' : 'I did it'}
    </button>
  );
}

export function HabitRow({
  habit,
  date,
  future,
  focused,
  inDialog,
  beforeStart,
  opening,
}: {
  habit: Habit;
  date: string;
  future: boolean;
  focused?: boolean;
  inDialog?: boolean;
  beforeStart?: boolean;
  opening?: string | null;
}) {
  const { ledger, run, busy, canMark, state, openHabitProgress } = useApp();
  const mark = ledger.mark(date, habit.id);
  const entry = ledger.entry(date, habit.id);
  const status = mark?.status ?? null;
  const note = entry
    ? entry.notes
    : (state.data.legacyNotes.find((n) => n.date === date && n.habitId === habit.id)?.notes ?? null);
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [gain, setGain] = useState(0);
  const descId = useId();
  const points = ledger.pointsFor(habit, date);
  const stateLabel = status ?? (future ? 'Upcoming' : 'Not marked');

  useEffect(() => {
    if (!gain) return;
    const t = setTimeout(() => setGain(0), 1400);
    return () => clearTimeout(t);
  }, [gain]);
  useEffect(() => setFailed(false), [date, status]);
  const noteRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) noteRef.current?.focus();
  }, [editing]);

  const set = async (s: 'Done' | 'Missed' | null) => {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    const r = await run('checkin.set', { date, habitId: habit.id, status: s });
    setSaving(false);
    if (!r) setFailed(true);
    else if (s === 'Done' && (r.delta ?? 0) > 0) setGain(r.delta!);
  };
  const editNote = () => {
    setMenu(false);
    setDraft(note ?? '');
    setEditing(true);
  };
  const noteName = `${note ? 'Edit' : 'Add'} note for ${habit.name}`;

  return (
    <li
      id={`habit-${habit.id}`}
      className={`habit ${status ? status.toLowerCase() : 'unmarked'} ${focused ? 'focused' : ''} ${saving ? 'saving' : ''}`}
      aria-busy={saving || undefined}
    >
      <CategoryIcon category={habit.category} name={habit.name} picture={habit.picture} />
      <div className="habit-text">
        <h3>
          {canMark && !inDialog && !future ? (
            <button className="habit-name" onClick={() => setMenu(true)} aria-haspopup="dialog">
              {habit.name}
            </button>
          ) : (
            habit.name
          )}
          {note && (
            <span className="note-flag" title="Has a note">
              <Icon name="note" size={14} />
            </span>
          )}
        </h3>
        {habit.definition && <p>{habit.definition}</p>}
        <p className="meta">
          {habit.type === 'Daily Task' && <span className="chip alt">Daily task</span>}
          <span className="pts">{fmt(points)} pts</span>
          <span
            id={descId}
            className={`status-text ${canMark && !future && (status === 'Done' || !status) ? 'sr-only' : ''}`}
          >
            {stateLabel}
          </span>
          {saving && <span className="saving-text">Saving…</span>}
        </p>
        {note && !editing && <p className="note">“{note}”</p>}
        {failed && <p className="row-error small">Not saved. Try again.</p>}
      </div>
      {canMark && (
        <div className="habit-actions" role="group" aria-label={`${habit.name} check-in`}>
          {gain > 0 && (
            <span className="gain" aria-hidden>
              +{fmt(gain)}
            </span>
          )}
          {future ? (
            <span className="opens">
              {beforeStart && opening
                ? `Starts ${formatDate(opening, 'short')}`
                : `Opens on ${formatDate(date, 'short')}`}
            </span>
          ) : (
            <>
              {!inDialog && (
                <button
                  className="more-btn"
                  aria-label={`More for ${habit.name}`}
                  aria-haspopup="dialog"
                  onClick={() => setMenu(true)}
                >
                  <Icon name="more" size={18} />
                </button>
              )}
              <button
                className="mark missed"
                aria-pressed={status === 'Missed'}
                aria-label={`Mark ${habit.name} Missed`}
                aria-describedby={descId}
                disabled={future}
                onClick={() => status !== 'Missed' && set('Missed')}
              >
                <span aria-hidden>—</span>
              </button>
            </>
          )}
          <button
            className="mark done"
            aria-pressed={status === 'Done'}
            aria-label={`Mark ${habit.name} Done`}
            aria-describedby={descId}
            disabled={future}
            title={future ? 'Check-ins open on the day itself' : undefined}
            onClick={() => status !== 'Done' && set('Done')}
          >
            <Icon name="check" size={24} />
          </button>
        </div>
      )}
      {inDialog && canMark && !future && (
        <div className="row habit-extra">
          <button
            className="btn small"
            aria-label={`Clear ${habit.name}`}
            disabled={!status || saving}
            onClick={() => set(null)}
          >
            Clear mark
          </button>
          <button className="btn small" aria-label={noteName} onClick={editNote}>
            {note ? 'Edit note' : 'Add note'}
          </button>
        </div>
      )}
      {menu && (
        <Modal title={habit.name} onClose={() => setMenu(false)}>
          <p className="small muted">
            {formatDate(date, 'long')} · {stateLabel}
          </p>
          <div className="menu-list">
            <button
              aria-label={`Clear ${habit.name}`}
              disabled={!status || saving}
              onClick={() => {
                setMenu(false);
                set(null);
              }}
            >
              Clear mark
            </button>
            <button aria-label={noteName} onClick={editNote}>
              {note ? 'Edit note' : 'Add note'}
            </button>
            <button
              onClick={() => {
                setMenu(false);
                openHabitProgress(habit.id, date);
              }}
            >
              See progress for this habit
            </button>
          </div>
        </Modal>
      )}
      {editing && (
        <form
          className="note-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run('checkin.set', { date, habitId: habit.id, status, notes: draft }))
              setEditing(false);
          }}
        >
          <input
            aria-label={`Note for ${habit.name}`}
            maxLength={280}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            ref={noteRef}
          />
          <button className="btn small primary" disabled={busy}>
            Save
          </button>
          <button type="button" className="btn small" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      )}
    </li>
  );
}
