import { useEffect, useId, useRef, useState } from 'react';
import {
  addDays,
  asWeekStart,
  diffDays,
  formatDate,
  isIsoDate,
  parts,
  weekday,
  weekDates,
  WEEKDAYS,
} from '../domain/dates';
import { CategoryIcon, Icon } from './icons';
import { ItemLookButton } from './ItemLook';
import { fmt, funding, scheduleLabel, taskForLearner } from '../domain/scoring';
import { checkinVerified, pendingReview } from '../domain/credit';
import { habitProof, pendingProof, proofLabel, proofReady } from '../domain/proof';
import type { Habit } from '../domain/types';
import { PHOTO_ACCEPT, preparePhoto } from './photos';
import { DayTrack } from './DayTrack';
import { PageAdd, type QuickKind } from './Extras';
import { ArchiveHabitButton, DeleteHabitButton, HabitEditor } from './Habits';
import { catalogKind } from './kinds';
import { dayHint, goalView, type GoalView } from './presentation';
import { Bar, Empty, Modal, Panel, useApp, useNarrow } from './ui';

export const weekOf = (d: string, weekStart: number = 0) => weekDates(d, asWeekStart(weekStart));

export function Wallet({ compact, sheet }: { compact?: boolean; sheet?: boolean }) {
  const { ledger, openQueue, isReviewer } = useApp();
  const w = ledger.wallet;
  const detailsId = useId();
  const [open, setOpen] = useState(false);
  const showDetails = Boolean(sheet) || open;
  if (!w.usable)
    return (
      <div className="alert error" role="alert">
        <strong>The wallet is on hold.</strong> A reward record needs fixing:{' '}
        {w.blocked.map((p) => `${p.id ?? 'unknown'} (${ledger.assessments.get(p.key)!.blocking})`).join(', ')}
        .{' '}
        {isReviewer ? (
          <button className="link" onClick={() => openQueue()}>
            Fix it in Family
          </button>
        ) : (
          'A reviewer can fix it.'
        )}
      </div>
    );
  return (
    <div className={`wallet ${compact ? 'compact' : ''} ${showDetails ? 'is-open' : ''}`}>
      <div className="wallet-head">
        <div className="wallet-main">
          <span className="label">Available</span>
          <strong data-testid={sheet ? undefined : 'balance'}>{fmt(w.available)}</strong>
          <span className="unit">points</span>
        </div>
        {!sheet && (
          <button
            type="button"
            className="wallet-toggle"
            aria-expanded={open}
            aria-controls={detailsId}
            aria-label={open ? 'Hide lifetime details' : 'Show lifetime details'}
            onClick={() => setOpen((v) => !v)}
          >
            <Icon name="down" size={18} />
          </button>
        )}
      </div>
      {showDetails && (
        <div className="wallet-details" id={detailsId}>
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
            Earned from habits {fmt(w.habitPoints)}, perfect days {fmt(w.perfectBonus)}, tasks{' '}
            {fmt(w.taskPoints)} and gifts {fmt(w.giftPoints)}. Spent {fmt(w.debits)} on approved rewards
            {w.refunds ? `, minus ${fmt(w.refunds)} refunded` : ''}. Available is lifetime earned minus net
            spent.
          </p>
        </div>
      )}
    </div>
  );
}

export function OpenGoalFacts({ goal }: { goal: GoalView }) {
  const order = goal.orders.length === 1 ? goal.orders[0] : undefined;
  return (
    <dl className="kv">
      {order && (
        <div>
          <dt>{order.status === 'Approved' ? 'Spent' : 'Quoted'}</dt>
          <dd>{order.quotedPoints == null ? 'Needs review' : fmt(order.quotedPoints)}</dd>
        </div>
      )}
      <div>
        <dt>Available</dt>
        <dd>{fmt(goal.available)}</dd>
      </div>
      {order?.status === 'Approved' && (
        <div>
          <dt>Delivery</dt>
          <dd>Awaiting delivery</dd>
        </div>
      )}
    </dl>
  );
}

export function GoalCard() {
  const { ledger, state, requestReward, canMark, go, openReward, openRewardGroup, user } = useApp();
  const g = goalView({
    data: state.data,
    usable: ledger.wallet.usable,
    available: ledger.wallet.available,
    canMark,
    viewer: user.role === 'viewer',
  });
  const r = g.reward;
  if (g.kind === 'held')
    return (
      <Panel title="Reward goal">
        <p>Wallet on hold. Funding stays hidden until a reviewer repairs the record.</p>
      </Panel>
    );
  if (!r)
    return (
      <Panel title="Reward goal">
        <p>{g.guidance}.</p>
        <button className="btn" onClick={() => go('rewards')}>
          {user.role === 'viewer' ? 'Browse rewards' : 'Choose a reward'}
        </button>
      </Panel>
    );
  const f = funding(r.cost, ledger.wallet.available);
  return (
    <Panel title="Reward goal" className="goal">
      <p className="goal-name">
        <CategoryIcon category={r.category} icon={r.icon} photo={r.photo} /> {r.name}
      </p>
      <p className="small">{g.guidance}</p>
      {g.orders.length ? (
        <OpenGoalFacts goal={g} />
      ) : (
        r.availability === 'Available' && (
          <>
            <Bar value={f.ratio} label={`${r.name} funding`} />
            <dl className="kv">
              <div>
                <dt>Cost</dt>
                <dd>{fmt(r.cost)}</dd>
              </div>
              <div>
                <dt>Available</dt>
                <dd>{fmt(ledger.wallet.available)}</dd>
              </div>
              <div>
                <dt>Still needed</dt>
                <dd>{fmt(f.needed)}</dd>
              </div>
            </dl>
          </>
        )
      )}
      <div className="row">
        {g.action === 'request' && (
          <button className={`btn ${f.affordable ? 'gold' : ''}`} onClick={() => requestReward(r.id)}>
            {f.affordable ? 'Request this reward' : 'Ask early'}
          </button>
        )}
        {g.action === 'order' && (
          <button className="btn" onClick={() => openReward(g.orders[0].key)}>
            {g.guidance}
          </button>
        )}
        {g.action === 'orders' && (
          <button className="btn" onClick={() => openRewardGroup(r.id)}>
            {g.orders.length} open requests
          </button>
        )}
        <button className="link" onClick={() => go('rewards')}>
          All rewards
        </button>
      </div>
    </Panel>
  );
}

function GoalStrip() {
  const { ledger, state, canMark, go, openReward, openRewardGroup, requestReward, user } = useApp();
  const g = goalView({
    data: state.data,
    usable: ledger.wallet.usable,
    available: ledger.wallet.available,
    canMark,
    viewer: user.role === 'viewer',
  });
  if (g.kind === 'held')
    return (
      <p className="goal-strip static" role="status">
        Wallet on hold
      </p>
    );
  const label = g.reward ? g.reward.name : 'Reward goal';
  const detail = g.kind === 'short' ? `${fmt(g.needed)} pts to go` : g.guidance;
  return (
    <button
      className="goal-strip"
      onClick={() => {
        if (g.action === 'order') openReward(g.orders[0].key);
        else if (g.action === 'orders' && g.reward) openRewardGroup(g.reward.id);
        else if (g.action === 'request' && g.reward) requestReward(g.reward.id);
        else if (g.kind === 'short' || g.kind === 'funded')
          document.querySelector('.goal')?.scrollIntoView({ block: 'center' });
        else go('rewards');
      }}
    >
      <span>
        Goal: <strong>{label}</strong>
      </span>
      <span>{detail} ›</span>
    </button>
  );
}

function DateHead() {
  const { ledger, date, setDate, today, state } = useApp();
  const weekStart = asWeekStart(state.data.settings.weekStart);
  const picker = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(760);
  const week = weekOf(date, weekStart);
  const days = narrow ? Array.from({ length: 21 }, (_, i) => addDays(week[0]!, i - 7)) : week;
  useEffect(() => {
    if (!narrow) return;
    strip.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [date, narrow]);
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
      <div className="week-strip" role="group" aria-label="This week" ref={strip}>
        {days.map((d) => {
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
                {x.perfect ? '★' : ''}
              </span>
            </button>
          );
        })}
      </div>
      {(!narrow || date !== today) && (
        <div className="date-nav">
          {date !== today && (
            <button className="btn small return-today" onClick={() => setDate(today)}>
              Back to today
            </button>
          )}
          {!narrow && (
            <div className="date-actions">
              <button
                className="strip-arrow"
                aria-label="Previous day"
                onClick={() => setDate(addDays(date, -1))}
              >
                <Icon name="left" size={18} />
              </button>
              <button className="strip-arrow" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>
                <Icon name="right" size={18} />
              </button>
            </div>
          )}
        </div>
      )}
      <LearnerPick />
      <div className="date-head">
        <div className="date-title">
          <div className="date-pick">
            <h1>
              {heading}
              <Icon name="down" size={16} />
            </h1>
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
          <p className="date-sub" data-testid="selected-date">
            <Icon name="calendar" size={16} />
            {formatDate(date, 'long')}
            {offset < 0 && <span className="pill">Past day</span>}
            {offset > 0 && <span className="pill">Planning</span>}
          </p>
        </div>
        <div className="date-actions">
          <PageAdd />
        </div>
      </div>
    </div>
  );
}

function LearnerPick() {
  const { state, learnerId, setLearnerId, user } = useApp();
  const [open, setOpen] = useState(false);
  const learners = state.data.learners ?? [];
  if (user.role === 'learner' || learners.length < 2) return null;
  const current = learners.find((l) => l.id === learnerId) ?? learners[0]!;
  return (
    <>
      <button
        type="button"
        className="learner-pick"
        aria-haspopup="dialog"
        aria-label={`Learner ${current.name}`}
        onClick={() => setOpen(true)}
      >
        <span>{current.name}</span>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <Modal title="Choose a learner" onClose={() => setOpen(false)}>
          <div className="menu-list">
            {learners.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={learnerId === l.id}
                onClick={() => {
                  setLearnerId(l.id);
                  setOpen(false);
                }}
              >
                {l.name}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

function CheckinSection({
  title,
  items,
  date,
  future,
  hideDone,
  focusHabit,
  addLabel,
  addKind,
  empty,
}: {
  title: string;
  items: Habit[];
  date: string;
  future: boolean;
  hideDone: boolean;
  focusHabit: string | null;
  addLabel: string;
  addKind: QuickKind;
  empty: string;
}) {
  const { ledger, canMark, isReviewer, pickQuick } = useApp();
  const shown = hideDone ? items.filter((h) => ledger.mark(date, h.id)?.status !== 'Done') : items;
  if (!items.length && !isReviewer) return null;
  return (
    <section className="today-kind" aria-labelledby={`today-${addKind}`}>
      <div className="list-head">
        <h2 id={`today-${addKind}`}>{title}</h2>
        {isReviewer && (
          <button className="btn primary" onClick={() => pickQuick(addKind)}>
            {addLabel}
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <Empty title={empty} />
      ) : (
        <>
          <div className="mark-block">
            {canMark && !future && shown.length > 0 && <MarkKey />}
            <ul className="habit-list" aria-label={title}>
              {shown.map((h) => (
                <HabitRow
                  key={`${date}-${h.id}`}
                  habit={h}
                  date={date}
                  future={future}
                  focused={focusHabit === h.id}
                />
              ))}
            </ul>
          </div>
          {hideDone && shown.length === 0 && <Empty title={`Every ${title.toLowerCase()} item is done`} />}
        </>
      )}
    </section>
  );
}

export function Today() {
  const { ledger, date, today, canMark, isReviewer, pickQuick, go, focusHabit, state, learnerId } = useApp();
  const day = ledger.day(date);
  const scheduled = ledger.eligibleHabits(date);
  const habits = scheduled.filter((h) => catalogKind(h) === 'Habit');
  const chores = scheduled.filter((h) => catalogKind(h) === 'Chore');
  const future = date > today;
  const first = useRef(true);
  const [hideDone, setHideDone] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [breakdown, setBreakdown] = useState(false);
  const was = useRef({ date, perfect: day.perfect });
  const filterRef = useRef<HTMLInputElement>(null);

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
    setHideDone(false);
    setBreakdown(false);
  }, [date]);

  useEffect(() => {
    if (!focusHabit) return;
    const hidden = hideDone && ledger.mark(date, focusHabit)?.status === 'Done';
    if (hidden) setHideDone(false);
    const el = document.getElementById(`habit-${focusHabit}`);
    el?.scrollIntoView({ block: 'center' });
    el?.querySelector<HTMLElement>('.mark.done:not(:disabled), .habit-name')?.focus({
      preventScroll: true,
    });
    first.current = false;
  }, [date, focusHabit]);

  useEffect(() => {
    if (focusHabit) return;
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
  }, [date]);

  const tasks = state.data.bonusTasks.filter(
    (t) =>
      (t.status === 'Not started' || t.status === 'In progress' || t.status === 'Done') &&
      (!learnerId || taskForLearner(t, learnerId)),
  );
  const emptyDay = !day.eligible && !day.earned;

  return (
    <div className="today-layout">
      <div className="today-main">
        <DateHead />

        {emptyDay || future ? (
          <div className={`day-summary kp-day${day.perfect ? ' is-perfect' : ''}`} data-testid="day-summary">
            <div className="kp-inner">
              <div className="day-line">
                <strong>
                  {day.eligible
                    ? `${day.done} of ${day.eligible} done`
                    : day.taskPoints
                      ? `+${fmt(day.taskPoints)} task points`
                      : 'No habits scheduled'}
                </strong>
                <button type="button" aria-haspopup="dialog" onClick={() => setBreakdown(true)}>
                  <span data-testid="day-earned">+{fmt(day.earned)} pts</span>
                  <span className="sr-only"> · Show day breakdown</span>
                  <Icon name="right" size={16} />
                </button>
              </div>
              <p>
                {future
                  ? dayHint(day, true)
                  : !day.eligible && day.taskPoints
                    ? `No habit marks · +${fmt(day.taskPoints)} task points`
                    : day.earned
                      ? dayHint(day, false)
                      : 'Nothing scheduled for this day.'}
              </p>
            </div>
            {day.eligible > 0 && !future ? <DayTrack done={day.done} eligible={day.eligible} /> : null}
          </div>
        ) : (
          <div
            className={`day-summary kp-day${day.perfect ? ' is-perfect' : ''} ${celebrate ? 'celebrate' : ''}`}
            data-testid="day-summary"
          >
            <div className="kp-inner">
              <div className="day-line">
                <strong>
                  {day.eligible
                    ? `${day.done} of ${day.eligible} done`
                    : day.taskPoints
                      ? `+${fmt(day.taskPoints)} task points`
                      : 'No habits scheduled'}
                </strong>
                <button type="button" aria-haspopup="dialog" onClick={() => setBreakdown(true)}>
                  <span data-testid="day-earned">+{fmt(day.earned)} pts</span>
                  <span className="sr-only"> · Show day breakdown</span>
                  <Icon name="right" size={16} />
                </button>
              </div>
              <p>
                {!day.recorded && day.taskPoints
                  ? `No habit marks · +${fmt(day.taskPoints)} task points`
                  : dayHint(day, false)}
              </p>
            </div>
            <DayTrack done={day.done} eligible={day.eligible} />
          </div>
        )}
        <GoalStrip />

        {ledger.wallet.daysMarked === 0 && canMark && !future && scheduled.length > 0 && (
          <p className="alert info">Use the check on the right for Done. The X on the left records Missed.</p>
        )}

        <div className="list-head">
          <p className="small muted">Habits, chores, and tasks stay in separate lists.</p>
          <div className="row">
            {day.done > 0 && (
              <label className="check small">
                <input
                  ref={filterRef}
                  type="checkbox"
                  checked={hideDone}
                  onChange={(e) => {
                    const next = e.target.checked;
                    const active = document.activeElement as HTMLElement | null;
                    const row = active?.closest('.habit');
                    setHideDone(next);
                    if (next && row && ledger.mark(date, row.id.replace('habit-', ''))?.status === 'Done') {
                      requestAnimationFrame(() => {
                        const rows = [...document.querySelectorAll<HTMLElement>('.habit')];
                        const idx = rows.findIndex((el) => el === row);
                        const target =
                          rows[idx + 1] ?? rows[idx - 1] ?? filterRef.current ?? document.querySelector('h2');
                        target?.querySelector<HTMLElement>('.habit-name, .mark.done')?.focus();
                        if (target === filterRef.current) filterRef.current?.focus();
                      });
                    }
                  }}
                />
                <span>Hide completed</span>
              </label>
            )}
            <button className="link small" onClick={() => go('habits')}>
              Catalog
            </button>
          </div>
        </div>

        {scheduled.length === 0 && tasks.length === 0 ? (
          <Empty
            title="Nothing scheduled"
            action={
              isReviewer && (
                <button className="btn primary" onClick={() => pickQuick('habit')}>
                  + Add habit
                </button>
              )
            }
          >
            {isReviewer
              ? 'Add a habit, chore, or task to start tracking.'
              : 'Habits, chores, and tasks will show up here once a reviewer adds them.'}
          </Empty>
        ) : (
          <>
            <CheckinSection
              title="Habits"
              items={habits}
              date={date}
              future={future}
              hideDone={hideDone}
              focusHabit={focusHabit}
              addLabel="+ Add habit"
              addKind="habit"
              empty="No habits scheduled"
            />
            <CheckinSection
              title="Chores"
              items={chores}
              date={date}
              future={future}
              hideDone={hideDone}
              focusHabit={focusHabit}
              addLabel="+ Add chore"
              addKind="chore"
              empty="No chores scheduled"
            />
            {(tasks.length > 0 || isReviewer) && (
              <section className="today-kind" aria-labelledby="today-task">
                <div className="list-head">
                  <h2 id="today-task">Tasks</h2>
                  {isReviewer && (
                    <button className="btn primary" onClick={() => pickQuick('task')}>
                      + Add task
                    </button>
                  )}
                </div>
                {tasks.length === 0 ? (
                  <Empty title="No open tasks">
                    One-time tasks earn points after they are accepted, unless review is turned off.
                  </Empty>
                ) : (
                  <ul className="plain task-section">
                    {tasks.map((t) => (
                      <li key={t.id} className="task-mini">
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
                )}
              </section>
            )}
          </>
        )}
      </div>
      <aside className="today-side">
        <GoalCard />
      </aside>
      {breakdown && (
        <Modal title={formatDate(date, 'long')} onClose={() => setBreakdown(false)}>
          <p className="small muted">
            These figures are earnings for the selected day. They are not the wallet’s current available
            balance.
          </p>
          <dl className="kv">
            <div>
              <dt>Habit points</dt>
              <dd>{fmt(day.habitPoints)}</dd>
            </div>
            <div>
              <dt>Perfect-day bonus</dt>
              <dd>{fmt(day.perfectBonus)}</dd>
            </div>
            <div>
              <dt>Approved tasks</dt>
              <dd>{fmt(day.taskPoints)}</dd>
            </div>
            <div>
              <dt>Gifts</dt>
              <dd>{fmt(day.giftPoints)}</dd>
            </div>
            <div>
              <dt>Total earned</dt>
              <dd data-testid="day-breakdown-total">{fmt(day.earned)}</dd>
            </div>
          </dl>
          {day.perfect && day.perfectBonus > 0 && (
            <p className="small">A perfect day adds the bonus on top of habit points.</p>
          )}
          <button className="btn" onClick={() => go('log')}>
            Open daily log
          </button>
        </Modal>
      )}
    </div>
  );
}

function TaskDone({ id, done }: { id: string; done: boolean }) {
  const { run } = useApp();
  const [saving, setSaving] = useState(false);
  return (
    <button
      className="btn small"
      disabled={saving}
      onClick={async () => {
        setSaving(true);
        await run('task.progress', { id, status: done ? 'In progress' : 'Done' });
        setSaving(false);
      }}
    >
      {done ? 'Not done yet' : 'I did it'}
    </button>
  );
}

export function MarkKey() {
  return (
    <div className="mark-key" data-testid="mark-key" aria-hidden="true">
      <span>Missed</span>
      <span>Done</span>
    </div>
  );
}

export function HabitRow({
  habit,
  date,
  future,
  focused,
  inDialog,
}: {
  habit: Habit;
  date: string;
  future: boolean;
  focused?: boolean;
  inDialog?: boolean;
}) {
  const { ledger, run, busy, canMark, isReviewer, state, learnerId } = useApp();
  const mark = ledger.mark(date, habit.id);
  const entry = ledger.entry(date, habit.id);
  const status = mark?.status ?? null;
  const note = entry
    ? entry.notes
    : (state.data.legacyNotes.find((n) => n.date === date && n.habitId === habit.id)?.notes ?? null);
  const proofPhoto = entry?.proofPhoto ?? null;
  const need = habitProof(habit);
  const waiting = pendingProof(habit, {
    status,
    notes: note,
    proofPhoto,
    capturedPoints: mark?.capturedPoints ?? entry?.capturedPoints ?? null,
  });
  const unverified = pendingReview(habit, mark ?? entry);
  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<'menu' | 'progress' | 'edit' | 'manage' | 'proof' | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [gain, setGain] = useState(0);
  const descId = useId();
  const points = ledger.pointsFor(habit, date);
  const stateLabel = waiting
    ? 'Needs proof'
    : unverified
      ? 'Unverified'
      : (status ?? (future ? 'Upcoming' : 'Not marked'));

  useEffect(() => {
    setEditing(false);
    setPanel(null);
    setDraft('');
    setGain(0);
    setFailed(false);
  }, [date, habit.id]);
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
    const r = await run('checkin.set', { date, habitId: habit.id, status: s, learnerId });
    setSaving(false);
    if (!r) setFailed(true);
    else if (s === 'Done' && (r.delta ?? 0) > 0) setGain(r.delta!);
    else if (s === 'Done' && need !== 'none' && (r.delta ?? 0) === 0) setPanel('proof');
  };
  const editNote = () => {
    setPanel(null);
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
      <ItemLookButton
        kind="habit"
        id={habit.id}
        name={habit.name}
        category={habit.category}
        icon={habit.icon}
        photo={habit.photo}
      />
      <div className="habit-text">
        <h3>
          {canMark && !inDialog && !future ? (
            <button className="habit-name" onClick={() => setPanel('menu')} aria-haspopup="dialog">
              {habit.name}
              <span className="habit-chevron" aria-hidden>
                ›
              </span>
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
          <span>{habit.category || 'General'}</span>
          <span>{scheduleLabel(habit)}</span>
          {need !== 'none' && <span className="chip">{proofLabel(need)}</span>}
          {unverified && <span className="chip gold">Unverified</span>}
          <span className="pts">{fmt(points)} pts</span>
          <span id={descId} className="status-text">
            {stateLabel}
          </span>
          {saving && <span className="saving-text">Saving…</span>}
        </p>
        {note && !editing && <p className="note">“{note}”</p>}
        {proofPhoto && (
          <p className="proof-thumb">
            <img src={proofPhoto} alt={`Proof photo for ${habit.name}`} />
          </p>
        )}
        {failed && <p className="row-error small">Not saved. Try again.</p>}
      </div>
      {isReviewer && unverified && !future && (
        <button
          className="btn small primary"
          disabled={saving}
          onClick={() => run('checkin.accept', { date, habitId: habit.id, learnerId })}
        >
          Accept
        </button>
      )}
      {canMark && (
        <div className="habit-actions" role="group" aria-label={`${habit.name} check-in`}>
          {gain > 0 && (
            <span className="gain" aria-hidden>
              +{fmt(gain)}
            </span>
          )}
          {future ? (
            <span className="opens">Opens on {formatDate(date, 'short')}</span>
          ) : (
            <>
              {!inDialog && (
                <button
                  className="more-btn"
                  aria-label={`More for ${habit.name}`}
                  aria-haspopup="dialog"
                  onClick={() => setPanel('menu')}
                >
                  <Icon name="more" size={18} />
                </button>
              )}
              <button
                className="mark missed"
                aria-pressed={status === 'Missed'}
                aria-label={`Mark ${habit.name} Missed`}
                aria-describedby={descId}
                onClick={() => status !== 'Missed' && set('Missed')}
              >
                <Icon name="x" size={24} />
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
      {panel && (
        <Modal
          title={
            panel === 'edit'
              ? `Edit ${habit.name}`
              : panel === 'progress'
                ? `${habit.name} progress`
                : panel === 'manage'
                  ? `Manage ${habit.name}`
                  : panel === 'proof'
                    ? `Proof for ${habit.name}`
                    : habit.name
          }
          onClose={() => setPanel(null)}
        >
          <div className="habit-panel-nav" role="tablist" aria-label={`${habit.name} panels`}>
            {(
              [
                ['menu', 'Habit'],
                ['progress', 'See progress'],
                ...(need !== 'none' || waiting ? [['proof', 'Proof'] as const] : []),
                ...(isReviewer
                  ? ([
                      ['edit', 'Edit habit'],
                      ['manage', 'Manage habit'],
                    ] as const)
                  : []),
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={panel === id}
                className={panel === id ? 'on' : ''}
                onClick={() => setPanel(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {panel === 'menu' && (
            <>
              <p className="small muted">
                {formatDate(date, 'long')} · {stateLabel}
              </p>
              {need !== 'none' && (
                <p className="small">{proofLabel(need)}. A plain check does not award points.</p>
              )}
              <div className="menu-list">
                <button
                  aria-label={`Clear ${habit.name}`}
                  disabled={!status || saving}
                  onClick={() => {
                    setPanel(null);
                    set(null);
                  }}
                >
                  Clear mark
                </button>
                <button aria-label={noteName} onClick={editNote}>
                  {note ? 'Edit note' : 'Add note'}
                </button>
                <button onClick={() => setPanel('progress')}>See progress for this habit</button>
                {need !== 'none' && <button onClick={() => setPanel('proof')}>Add or see proof</button>}
                {isReviewer && (
                  <>
                    <button onClick={() => setPanel('edit')}>Edit habit</button>
                    <button onClick={() => setPanel('manage')}>Manage habit</button>
                  </>
                )}
              </div>
            </>
          )}
          {panel === 'progress' && <HabitProgressPanel habit={habit} date={date} />}
          {panel === 'proof' && (
            <ProofPanel
              habit={habit}
              date={date}
              note={note}
              photo={proofPhoto}
              canMark={canMark && !future}
              waiting={waiting}
            />
          )}
          {panel === 'edit' && isReviewer && <HabitEditor habit={habit} onDone={() => setPanel('menu')} />}
          {panel === 'manage' && isReviewer && (
            <div className="stack">
              <p className="small muted">Archive keeps past marks and points.</p>
              <ArchiveHabitButton habit={habit} onDone={() => setPanel(null)} />
              <div className="delete-zone">
                <p className="small">Delete removes check-ins and recalculates points.</p>
                <DeleteHabitButton habit={habit} onDone={() => setPanel(null)} />
              </div>
            </div>
          )}
        </Modal>
      )}
      {editing && (
        <form
          className="note-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run('checkin.set', { date, habitId: habit.id, status, notes: draft, learnerId }))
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

function HabitProgressPanel({ habit, date }: { habit: Habit; date: string }) {
  const { ledger, openHabitProgress } = useApp();
  const days = Array.from({ length: 14 }, (_, i) => addDays(date, i - 13));
  return (
    <div className="stack">
      <p className="small muted">
        Last 14 days for this habit. Switch panels above without going back to the list.
      </p>
      <ul className="plain divided habit-progress-list">
        {days.map((d) => {
          const mark = ledger.mark(d, habit.id);
          const label = mark?.status ?? (d > ledger.today ? 'Upcoming' : 'Not marked');
          return (
            <li key={d}>
              <strong>{formatDate(d)}</strong> · {label}
              {mark?.status === 'Done' && mark.capturedPoints == null
                ? checkinVerified(mark)
                  ? ' · Needs proof'
                  : ' · Unverified'
                : mark && !checkinVerified(mark)
                  ? ' · Unverified'
                  : ''}
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn" onClick={() => openHabitProgress(habit.id, date)}>
        Open full progress
      </button>
    </div>
  );
}

function ProofPanel({
  habit,
  date,
  note,
  photo,
  canMark,
  waiting,
}: {
  habit: Habit;
  date: string;
  note: string | null;
  photo: string | null;
  canMark: boolean;
  waiting: boolean;
}) {
  const { run, learnerId, isReviewer } = useApp();
  const need = habitProof(habit);
  const [draft, setDraft] = useState(note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (next: { notes?: string | null; proofPhoto?: string | null }) => {
    setBusy(true);
    setError('');
    const ok = await run('checkin.set', {
      date,
      habitId: habit.id,
      status: 'Done',
      learnerId,
      notes: next.notes === undefined ? draft : next.notes,
      proofPhoto: next.proofPhoto === undefined ? photo : next.proofPhoto,
    });
    setBusy(false);
    if (!ok) setError('Proof was not saved.');
  };
  return (
    <div className="stack">
      <p className="small">
        {proofLabel(need) || 'Proof'}.{' '}
        {waiting
          ? 'This mark earns no points until the required proof is attached.'
          : 'Proof is on this mark.'}
      </p>
      {(need === 'note' || need === 'both') && (
        <label className="stack">
          <span>Note</span>
          {canMark ? (
            <textarea maxLength={280} rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} />
          ) : (
            <p>{note || 'No note yet.'}</p>
          )}
        </label>
      )}
      {(need === 'photo' || need === 'both') && (
        <div className="stack">
          <span>Photo</span>
          {photo ? (
            <img className="proof-photo" src={photo} alt={`Proof photo for ${habit.name}`} />
          ) : (
            <p>No photo yet.</p>
          )}
          {canMark && (
            <input
              type="file"
              accept={PHOTO_ACCEPT}
              aria-label={`Proof photo for ${habit.name}`}
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  await save({ proofPhoto: await preparePhoto(file, 960) });
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            />
          )}
        </div>
      )}
      {canMark && (need === 'note' || need === 'both') && (
        <button type="button" className="btn primary" disabled={busy} onClick={() => save({ notes: draft })}>
          Save proof
        </button>
      )}
      {isReviewer && photo && <p className="small muted">Reviewers can see the attached proof here.</p>}
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {!proofReady(need, draft, photo) && waiting && (
        <p className="small muted">A plain check is not enough while proof is required.</p>
      )}
    </div>
  );
}
