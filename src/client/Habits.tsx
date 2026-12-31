import { useEffect, useState } from 'react';
import { addDays, formatDate } from '../domain/dates';
import {
  assignmentLabel,
  fmt,
  habitCatalogKind,
  habitIsShared,
  habitLifecycle,
  rateOn,
  scheduleLabel,
} from '../domain/scoring';
import { HABIT_TYPES, type CatalogKind, type Habit, type LearnerRef, type RepeatMode } from '../domain/types';
import { PageAdd } from './Extras';
import { ItemLookButton, LookFields } from './ItemLook';
import { CommandForm, Empty, Field, Modal, MoreOptions, num, Panel, Presets, useApp, useForm } from './ui';

export function catalogKind(h: Habit) {
  const kind = habitCatalogKind(h);
  return kind === 'chore' ? 'Chore' : kind === 'task' ? 'Task' : 'Habit';
}

function sectionKind(section: 'habits' | 'tasks' | 'chores'): CatalogKind {
  return section === 'chores' ? 'chore' : section === 'tasks' ? 'task' : 'habit';
}

const SUGGESTIONS = [
  { name: 'Reading', category: 'Reading', definition: 'Read for 20 focused minutes' },
  { name: 'Math practice', category: 'Math', definition: 'Finish a short set of problems' },
  { name: 'Movement', category: 'Health', definition: 'Move for 20 minutes' },
  { name: 'Help at home', category: 'Life Skills', definition: 'Do one helpful job at home' },
  { name: 'Music practice', category: 'Music', definition: 'Practice for 15 minutes' },
];

function LearnerChecklist({
  learners,
  shared,
  assignedTo,
  requirePerson,
  onChange,
}: {
  learners: LearnerRef[];
  shared: boolean;
  assignedTo: string[];
  requirePerson?: boolean;
  onChange: (next: { shared: boolean; assignedTo: string[] }) => void;
}) {
  const selected = shared ? learners.map((l) => l.id) : assignedTo;
  return (
    <fieldset className="role-cards">
      <legend>Who this is for</legend>
      {!requirePerson && (
        <label className={`role-card ${shared ? 'on' : ''}`}>
          <input
            type="checkbox"
            checked={shared}
            onChange={(e) =>
              onChange({
                shared: e.target.checked,
                assignedTo: e.target.checked ? [] : assignedTo,
              })
            }
          />
          <span>
            <strong>Shared with every learner</strong>
            <small>Everyone sees this and checks in on their own.</small>
          </span>
        </label>
      )}
      {learners.map((l) => {
        const on = selected.includes(l.id);
        return (
          <label key={l.id} className={`role-card ${on ? 'on' : ''}`}>
            <input
              type="checkbox"
              checked={on}
              onChange={(e) => {
                const next = e.target.checked ? [...selected, l.id] : selected.filter((id) => id !== l.id);
                onChange({ shared: false, assignedTo: next });
              }}
            />
            <span>
              <strong>{l.name}</strong>
              <small>
                {shared ? 'Included because this item is shared' : 'Unique to the learners you check'}
              </small>
            </span>
          </label>
        );
      })}
      {!learners.length && (
        <p className="small muted">
          {requirePerson
            ? 'Add a learner before saving this chore.'
            : 'Invite a learner to assign this. Until then it stays shared.'}
        </p>
      )}
      {requirePerson && learners.length > 0 && !assignedTo.length && (
        <p className="small">Choose who this chore is for, even when only one learner is listed.</p>
      )}
    </fieldset>
  );
}

const WEEKDAY_CHOICES = [
  [0, 'Sun'],
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
] as const;

export function RepeatFields({
  mode,
  days,
  onMode,
  onDays,
  everyWeeks,
  intervalDays,
  exactDates,
  onEveryWeeks,
  onIntervalDays,
  onExactDates,
  compact,
}: {
  mode: RepeatMode;
  days: number[];
  onMode: (mode: RepeatMode) => void;
  onDays: (days: number[]) => void;
  everyWeeks?: number;
  intervalDays?: number;
  exactDates?: string[];
  onEveryWeeks?: (n: number) => void;
  onIntervalDays?: (n: number) => void;
  onExactDates?: (dates: string[]) => void;
  compact?: boolean;
}) {
  const choices = compact
    ? ([
        ['daily', 'Daily', 'Show this every day'],
        ['weekdays', 'Certain days', 'Choose days of the week, such as only Friday'],
        ['occasional', 'Occasional', 'Show it on Today without requiring it every day'],
      ] as const)
    : ([
        ['daily', 'Daily', 'Show this every day'],
        ['weekdays', 'Certain days', 'Choose days of the week, such as only Friday'],
        ['occasional', 'Occasional', 'Show it on Today without requiring it every day'],
        ['interval', 'Every few days', 'Repeat on a fixed interval from the start date'],
        ['dates', 'Exact dates', 'Show it only on the dates you pick'],
      ] as const);
  return (
    <fieldset className="role-cards">
      <legend>Repeat</legend>
      {choices.map(([key, label, hint]) => (
        <label key={key} className={`role-card ${mode === key ? 'on' : ''}`}>
          <input type="radio" name="habit-repeat" checked={mode === key} onChange={() => onMode(key)} />
          <span>
            <strong>{label}</strong>
            <small>{hint}</small>
          </span>
        </label>
      ))}
      {mode === 'weekdays' && (
        <>
          <div className="weekday-picks" role="group" aria-label="Days of the week">
            {WEEKDAY_CHOICES.map(([value, label]) => {
              const on = days.includes(value);
              return (
                <button
                  key={value}
                  type="button"
                  className={`filter-chip ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  onClick={() => onDays(on ? days.filter((d) => d !== value) : [...days, value].sort())}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {onEveryWeeks && (
            <label className="small">
              Repeat every
              <input
                type="number"
                min={1}
                max={52}
                value={everyWeeks ?? 1}
                onChange={(e) => onEveryWeeks(Number(e.target.value) || 1)}
              />
              weeks
            </label>
          )}
        </>
      )}
      {mode === 'interval' && onIntervalDays && (
        <label className="small">
          Every
          <input
            type="number"
            min={1}
            max={365}
            value={intervalDays ?? 3}
            onChange={(e) => onIntervalDays(Number(e.target.value) || 1)}
          />
          days from the start date
        </label>
      )}
      {mode === 'dates' && onExactDates && (
        <label className="small">
          Dates
          <input
            type="text"
            value={(exactDates ?? []).join(', ')}
            placeholder="2026-12-31, 2027-01-09"
            onChange={(e) =>
              onExactDates(
                e.target.value
                  .split(/[,\s]+/)
                  .map((d) => d.trim())
                  .filter(Boolean),
              )
            }
          />
        </label>
      )}
    </fieldset>
  );
}

function Categories() {
  const { state } = useApp();
  const cats = [...new Set(state.data.habits.map((h) => h.category).filter(Boolean))].sort();
  return (
    <datalist id="habit-categories">
      {cats.map((c) => (
        <option key={c} value={c} />
      ))}
    </datalist>
  );
}

export function LaterRate({
  rates,
  from,
}: {
  rates: { effectiveDate: string; points: number }[];
  from: string;
}) {
  const later = rates
    .filter((x) => from && x.effectiveDate > from)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))[0];
  if (!later) return null;
  return (
    <p className="alert warn small">
      A later change is already scheduled: {fmt(later.points)} pts from {formatDate(later.effectiveDate)}.
      This change only lasts until then.
    </p>
  );
}

export function HabitForm({
  onDone,
  habit,
  defaults,
}: {
  onDone: () => void;
  habit?: Habit;
  defaults?: { type?: Habit['type']; category?: string; start?: 'later'; kind?: CatalogKind };
}) {
  const { run, today, ledger, state } = useApp();
  const draftMode = habit?.draft;
  const { v, setV, bind } = useForm({
    name: habit?.name ?? '',
    points: habit?.rates[0] ? String(habit.rates[0].points) : '',
    startDate:
      habit?.startDate && habit.startDate >= today
        ? habit.startDate
        : defaults?.start === 'later'
          ? addDays(today, 2)
          : today,
    endDate: habit?.endDate ?? '',
    category: habit?.category ?? defaults?.category ?? '',
    habitType: habit?.type ?? defaults?.type ?? 'Habit',
    definition: habit?.definition ?? '',
    notes: habit?.notes ?? '',
  });
  const kind = habit?.kind || defaults?.kind || (defaults?.type === 'Daily Task' ? 'task' : 'habit');
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(habit?.repeatMode ?? 'daily');
  const [weekdays, setWeekdays] = useState<number[]>(habit?.weekdays ?? []);
  const [everyWeeks, setEveryWeeks] = useState(habit?.everyWeeks ?? 1);
  const [intervalDays, setIntervalDays] = useState(habit?.intervalDays ?? 3);
  const [exactDates, setExactDates] = useState<string[]>(habit?.exactDates ?? []);
  const [look, setLook] = useState({ icon: habit?.icon ?? null, photo: habit?.photo ?? null });
  const [shared, setShared] = useState(kind === 'chore' ? false : habit ? habitIsShared(habit) : true);
  const [assignedTo, setAssignedTo] = useState<string[]>(habit?.assignedTo ?? []);
  const [draft, setDraft] = useState(false);
  const [loseBonus, setLoseBonus] = useState(false);
  const day = ledger.day(today);
  const atRisk = !draft && v.startDate === today && day.perfect && day.perfectBonus > 0;
  const payload = () => ({
    ...(atRisk ? { acknowledgeBonusLoss: loseBonus } : {}),
    name: v.name,
    points: v.points === '' ? null : num(v.points),
    startDate: v.startDate || null,
    endDate: v.endDate || null,
    category: v.category,
    habitType: v.habitType,
    definition: v.definition,
    notes: v.notes,
    assignedTo: shared ? [] : assignedTo,
    shared,
    kind,
    repeatMode,
    weekdays,
    everyWeeks,
    intervalDays,
    exactDates,
    icon: look.icon,
    photo: look.photo,
  });
  return (
    <CommandForm
      className="habit-form"
      submit={
        draftMode
          ? 'Start this habit'
          : draft
            ? 'Save draft'
            : v.startDate > today
              ? 'Schedule habit'
              : 'Add habit'
      }
      onDone={onDone}
      onSubmit={() =>
        draftMode
          ? run('habit.update', { id: habit!.id, activate: true, ...payload() })
          : run('habit.create', { ...payload(), draft })
      }
    >
      <Categories />
      {!habit && (
        <div className="chips wrap" role="group" aria-label="Suggestions">
          {SUGGESTIONS.filter((s) => !state.data.habits.some((h) => h.name === s.name)).map((s) => (
            <button
              key={s.name}
              type="button"
              className="filter-chip"
              onClick={() => setV((x) => ({ ...x, ...s }))}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      <div className="habit-form-main">
        <LookFields category={v.category} icon={look.icon} photo={look.photo} onChange={setLook} />
        <Field label="Name">
          <input required maxLength={120} {...bind('name')} />
        </Field>
        <Field label="What counts">
          <input maxLength={300} placeholder="e.g. Practice for 15 minutes" {...bind('definition')} />
        </Field>
        <Field label="Points" hint="pts">
          <input type="number" min={1} max={100000} step={1} required={!draft} {...bind('points')} />
        </Field>
        <Presets
          values={[5, 10, 15, 20]}
          current={v.points}
          onPick={(points) => setV((x) => ({ ...x, points }))}
        />
        <Field label="Category" hint="Pick one or type a new one.">
          <input list="habit-categories" maxLength={60} {...bind('category')} />
        </Field>
      </div>
      <div className="habit-form-side">
        <fieldset className="role-cards">
          <legend>When it starts</legend>
          {(
            [
              ['today', 'Today', 'Show it on Today now'],
              ['tomorrow', 'Tomorrow', 'Schedule it for tomorrow'],
              ['later', 'Later', 'Pick the first day it is allowed'],
            ] as const
          ).map(([key, label, hint]) => {
            const tomorrow = addDays(today, 1);
            const on =
              key === 'today'
                ? v.startDate === today
                : key === 'tomorrow'
                  ? v.startDate === tomorrow
                  : Boolean(v.startDate && v.startDate !== today && v.startDate !== tomorrow);
            return (
              <label key={key} className={`role-card ${on ? 'on' : ''}`}>
                <input
                  type="radio"
                  name="habit-start"
                  checked={on}
                  onChange={() =>
                    setV((x) => ({
                      ...x,
                      startDate: key === 'today' ? today : key === 'tomorrow' ? tomorrow : addDays(today, 2),
                    }))
                  }
                />
                <span>
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </span>
              </label>
            );
          })}
        </fieldset>
        {v.startDate && v.startDate !== today && v.startDate !== addDays(today, 1) && (
          <Field label="First day">
            <input type="date" min={addDays(today, 2)} required={!draft} {...bind('startDate')} />
          </Field>
        )}
        <RepeatFields
          mode={repeatMode}
          days={weekdays}
          onMode={setRepeatMode}
          onDays={setWeekdays}
          everyWeeks={everyWeeks}
          intervalDays={intervalDays}
          exactDates={exactDates}
          onEveryWeeks={setEveryWeeks}
          onIntervalDays={setIntervalDays}
          onExactDates={setExactDates}
          compact={repeatMode !== 'interval' && repeatMode !== 'dates'}
        />
        <LearnerChecklist
          learners={state.data.learners ?? []}
          shared={shared}
          assignedTo={assignedTo}
          requirePerson={kind === 'chore'}
          onChange={(next) => {
            setShared(next.shared);
            setAssignedTo(next.assignedTo);
          }}
        />
      </div>
      <MoreOptions>
        <Field label="Type" hint="Habits and tasks use the repeat schedule above.">
          <select {...bind('habitType')}>
            {HABIT_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Last day (optional)">
          <input type="date" min={v.startDate || today} {...bind('endDate')} />
        </Field>
        <fieldset className="role-cards">
          <legend>Other schedules</legend>
          <label className={`role-card ${repeatMode === 'interval' ? 'on' : ''}`}>
            <input
              type="radio"
              name="habit-repeat-more"
              checked={repeatMode === 'interval'}
              onChange={() => setRepeatMode('interval')}
            />
            <span>
              <strong>Every few days</strong>
              <small>Repeat on a fixed interval from the start date</small>
            </span>
          </label>
          <label className={`role-card ${repeatMode === 'dates' ? 'on' : ''}`}>
            <input
              type="radio"
              name="habit-repeat-more"
              checked={repeatMode === 'dates'}
              onChange={() => setRepeatMode('dates')}
            />
            <span>
              <strong>Exact dates</strong>
              <small>Show it only on the dates you pick</small>
            </span>
          </label>
        </fieldset>
        <Field label="Notes (optional)">
          <textarea maxLength={1000} rows={2} {...bind('notes')} />
        </Field>
        {!draftMode && (
          <label className="check">
            <input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} />
            <span>Save as a draft. Drafts don’t count toward any day.</span>
          </label>
        )}
      </MoreOptions>
      {atRisk && (
        <label className="check alert warn">
          <input
            type="checkbox"
            required
            checked={loseBonus}
            onChange={(e) => setLoseBonus(e.target.checked)}
          />
          <span>
            Starting today removes today’s {fmt(day.perfectBonus)}-point perfect-day bonus until this habit is
            done. Continue, or choose tomorrow as the start date.
          </span>
        </label>
      )}
    </CommandForm>
  );
}

export function Habits() {
  const { state, today, isReviewer, go, learnerId } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const section = (
    location.hash.slice(1) === 'tasks' || location.hash.slice(1) === 'chores'
      ? location.hash.slice(1)
      : 'habits'
  ) as 'habits' | 'tasks' | 'chores';
  const [, setSectionTick] = useState(0);
  useEffect(() => {
    const sync = () => setSectionTick((n) => n + 1);
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const [detail, setDetail] = useState<string | null>(null);
  const inSection = (h: Habit) => habitCatalogKind(h) === sectionKind(section);
  const sectionLabel = section === 'habits' ? 'habit' : section === 'tasks' ? 'task' : 'chore';
  const [addingHere, setAddingHere] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const groups = (['active', 'upcoming', 'archived', 'draft'] as const).map((g) => ({
    g,
    items: state.data.habits.filter(
      (h) =>
        habitLifecycle(h, today) === g &&
        inSection(h) &&
        (isReviewer || !learnerId || habitIsShared(h) || h.assignedTo.includes(learnerId)),
    ),
  }));
  const open = state.data.habits.find((h) => h.id === detail);
  const labels = { active: 'Active', upcoming: 'Upcoming', archived: 'Archived', draft: 'Drafts' };
  const current = state.data.habits.find((h) => h.id === editing);
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <button className="link" onClick={() => go('today')}>
            ‹ Back to Today
          </button>
          <h1>{section === 'habits' ? 'Habits' : section === 'tasks' ? 'Tasks' : 'Chores'}</h1>
        </div>
        <div className="row">
          {isReviewer && (
            <>
              <button className="btn primary" onClick={() => setAddingHere(true)}>
                + Add {sectionLabel}
              </button>
              <button className="btn" onClick={() => setScheduling(true)}>
                Schedule {sectionLabel}
              </button>
            </>
          )}
          <PageAdd />
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Catalog sections">
        {(
          [
            ['tasks', 'Tasks'],
            ['chores', 'Chores'],
            ['habits', 'Habits'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => go(id)}>
            {label}
          </button>
        ))}
      </div>
      {groups.map(({ g, items }) =>
        g === 'draft' && !items.length ? null : (
          <Panel key={g} title={`${labels[g]} (${items.length})`}>
            {items.length === 0 ? (
              <Empty title={`No ${labels[g].toLowerCase()} ${section}`} />
            ) : (
              <ul className="plain divided">
                {items.map((h) => (
                  <li key={h.id} className="lib-row">
                    <div className="person">
                      <ItemLookButton
                        kind="habit"
                        id={h.id}
                        name={h.name}
                        category={h.category}
                        icon={h.icon}
                        photo={h.photo}
                      />
                      <div>
                        <button className="habit-link" onClick={() => setDetail(h.id)}>
                          {h.name}
                        </button>
                        <p className="small">{h.definition}</p>
                        <p className="meta">
                          <span className="chip">{h.category || 'General'}</span>
                          <span>{catalogKind(h)}</span>
                          <span>{scheduleLabel(h)}</span>
                          <span className="pts">{fmt(rateOn(h, today)?.points ?? 0)} pts</span>
                          {isReviewer && (
                            <span className="chip">{assignmentLabel(h, state.data.learners)}</span>
                          )}
                          <span>
                            {h.startDate ? `From ${formatDate(h.startDate)}` : 'No start date'}
                            {h.endDate ? ` through ${formatDate(h.endDate)}` : ''}
                          </span>
                        </p>
                      </div>
                    </div>
                    {isReviewer && (
                      <details className="manage-actions">
                        <summary aria-label={`Manage ${h.name}`}>Manage</summary>
                        <button
                          className="btn small"
                          onClick={() => setEditing(h.id)}
                          aria-label={`Edit ${h.name}`}
                        >
                          Edit
                        </button>
                        {g !== 'archived' && g !== 'draft' && <ArchiveHabitButton habit={h} />}
                        <div className="delete-zone">
                          <p className="small">Delete removes check-ins and recalculates points.</p>
                          <DeleteHabitButton habit={h} />
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        ),
      )}
      {open && (
        <Modal title={open.name} onClose={() => setDetail(null)}>
          <p>{open.definition || 'No details yet.'}</p>
          <p className="small muted">
            {open.category || 'General'} · {catalogKind(open)} · {fmt(rateOn(open, today)?.points ?? 0)} pts
            {isReviewer ? ` · ${assignmentLabel(open, state.data.learners)}` : ''}
          </p>
          <button className="btn" onClick={() => go('progress')}>
            Check-in statistics
          </button>
        </Modal>
      )}
      {addingHere && (
        <Modal title={`Add a ${sectionLabel}`} wide onClose={() => setAddingHere(false)}>
          <HabitForm
            defaults={
              section === 'chores'
                ? { type: 'Daily Task', category: 'Home', kind: 'chore' }
                : section === 'tasks'
                  ? { type: 'Daily Task', kind: 'task' }
                  : { type: 'Habit', kind: 'habit' }
            }
            onDone={() => setAddingHere(false)}
          />
        </Modal>
      )}
      {scheduling && (
        <Modal title={`Schedule a ${sectionLabel}`} wide onClose={() => setScheduling(false)}>
          <HabitForm
            defaults={
              section === 'chores'
                ? { type: 'Daily Task', category: 'Home', start: 'later', kind: 'chore' }
                : section === 'tasks'
                  ? { type: 'Daily Task', start: 'later', kind: 'task' }
                  : { type: 'Habit', start: 'later', kind: 'habit' }
            }
            onDone={() => setScheduling(false)}
          />
        </Modal>
      )}
      {current && (
        <Modal
          title={current.draft ? 'Finish draft' : `Edit ${current.name}`}
          onClose={() => setEditing(null)}
        >
          {current.draft ? (
            <HabitForm habit={current} onDone={() => setEditing(null)} />
          ) : (
            <HabitEditor habit={current} onDone={() => setEditing(null)} />
          )}
        </Modal>
      )}
    </div>
  );
}

export function HabitEditor({ habit, onDone }: { habit: Habit; onDone: () => void }) {
  const { run, today, ledger, state } = useApp();
  const [tab, setTab] = useState<'details' | 'rate' | 'end'>('details');
  const d = useForm({
    name: habit.name,
    category: habit.category,
    habitType: habit.type,
    definition: habit.definition,
    notes: habit.notes ?? '',
  });
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(habit.repeatMode ?? 'daily');
  const [weekdays, setWeekdays] = useState<number[]>(habit.weekdays ?? []);
  const [everyWeeks, setEveryWeeks] = useState(habit.everyWeeks ?? 1);
  const [intervalDays, setIntervalDays] = useState(habit.intervalDays ?? 3);
  const [exactDates, setExactDates] = useState<string[]>(habit.exactDates ?? []);
  const [look, setLook] = useState({ icon: habit.icon ?? null, photo: habit.photo ?? null });
  const [shared, setShared] = useState(habitIsShared(habit));
  const [assignedTo, setAssignedTo] = useState<string[]>(habit.assignedTo ?? []);
  const earliest = habit.startDate! > today ? habit.startDate! : today;
  const r = useForm({
    points: String(rateOn(habit, today).points),
    effectiveDate: ledger.entry(today, habit.id) ? addDays(today, 1) : earliest,
  });
  const e = useForm({ endDate: habit.endDate ?? earliest });
  const archived = habitLifecycle(habit, today) === 'archived';
  return (
    <div className="stack">
      <div className="tabs" role="tablist">
        {(['details', 'rate', 'end'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {{ details: 'Details', rate: 'Change points', end: 'End habit' }[t]}
          </button>
        ))}
      </div>
      {tab === 'details' && (
        <CommandForm
          submit="Save details"
          onDone={onDone}
          onSubmit={() =>
            run('habit.update', {
              id: habit.id,
              ...d.v,
              assignedTo: shared ? [] : assignedTo,
              shared,
              kind: habit.kind || habitCatalogKind(habit),
              repeatMode,
              weekdays,
              everyWeeks,
              intervalDays,
              exactDates,
              icon: look.icon,
              photo: look.photo,
            })
          }
        >
          <Categories />
          <LookFields category={d.v.category} icon={look.icon} photo={look.photo} onChange={setLook} />
          <Field label="Name">
            <input required maxLength={120} {...d.bind('name')} />
          </Field>
          <Field label="What counts">
            <input maxLength={300} {...d.bind('definition')} />
          </Field>
          <div className="grid2">
            <Field label="Category">
              <input list="habit-categories" maxLength={60} {...d.bind('category')} />
            </Field>
            <Field label="Type">
              <select {...d.bind('habitType')}>
                {HABIT_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Notes">
            <textarea rows={2} maxLength={1000} {...d.bind('notes')} />
          </Field>
          <RepeatFields
            mode={repeatMode}
            days={weekdays}
            onMode={setRepeatMode}
            onDays={setWeekdays}
            everyWeeks={everyWeeks}
            intervalDays={intervalDays}
            exactDates={exactDates}
            onEveryWeeks={setEveryWeeks}
            onIntervalDays={setIntervalDays}
            onExactDates={setExactDates}
          />
          <LearnerChecklist
            learners={state.data.learners ?? []}
            shared={shared}
            assignedTo={assignedTo}
            requirePerson={habitCatalogKind(habit) === 'chore'}
            onChange={(next) => {
              setShared(next.shared);
              setAssignedTo(next.assignedTo);
            }}
          />
        </CommandForm>
      )}
      {tab === 'rate' && (
        <>
          <ul className="plain small">
            {habit.rates.map((x) => (
              <li key={x.effectiveDate}>
                {fmt(x.points)} pts from {formatDate(x.effectiveDate)}
              </li>
            ))}
          </ul>
          {archived ? (
            <p className="muted">This habit has ended.</p>
          ) : (
            <CommandForm
              submit="Change points"
              onDone={onDone}
              confirm="I understand this only affects new check-ins from that date."
              onSubmit={() =>
                run('habit.rate', {
                  id: habit.id,
                  points: num(r.v.points),
                  effectiveDate: r.v.effectiveDate,
                  confirmed: true,
                })
              }
            >
              <p className="small muted">
                This changes the value of future check-ins. To fix a recorded day, change the mark on Today.
              </p>
              <div className="grid2">
                <Field label="New points">
                  <input type="number" min={1} max={100000} required {...r.bind('points')} />
                </Field>
                <Field label="Starting">
                  <input type="date" min={earliest} required {...r.bind('effectiveDate')} />
                </Field>
              </div>
              <LaterRate rates={habit.rates} from={r.v.effectiveDate} />
            </CommandForm>
          )}
        </>
      )}
      {tab === 'end' &&
        (archived ? (
          <p className="muted">Ended on {formatDate(habit.endDate!)}. Add a new habit to start again.</p>
        ) : (
          <>
            <ArchiveHabitButton habit={habit} onDone={onDone} />
            <CommandForm
              submit="End habit"
              danger
              onDone={onDone}
              confirm="End this habit after the chosen day."
              onSubmit={() => run('habit.end', { id: habit.id, endDate: e.v.endDate, confirmed: true })}
            >
              <Field label="Last active day" hint="This day still counts. History is kept.">
                <input type="date" min={earliest} required {...e.bind('endDate')} />
              </Field>
            </CommandForm>
            <DeleteHabitButton habit={habit} onDone={onDone} />
          </>
        ))}
    </div>
  );
}

export function ArchiveHabitButton({ habit, onDone }: { habit: Habit; onDone?: () => void }) {
  const { run } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn small" onClick={() => setOpen(true)} aria-label={`Archive ${habit.name}`}>
        Archive
      </button>
      {open && (
        <Modal title={`Archive ${habit.name}`} onClose={() => setOpen(false)}>
          <CommandForm
            submit="Archive habit"
            confirm="Archive this habit and keep its history."
            onDone={() => {
              setOpen(false);
              onDone?.();
            }}
            onSubmit={() => run('habit.archive', { id: habit.id, confirmed: true })}
          >
            <p>
              Archive hides {habit.name} from the active Today list when that does not change today’s marks.
              Past check-ins, points, logs, and progress stay as they are.
            </p>
          </CommandForm>
        </Modal>
      )}
    </>
  );
}

export function DeleteHabitButton({ habit, onDone }: { habit: Habit; onDone?: () => void }) {
  const { run } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn small danger" onClick={() => setOpen(true)} aria-label={`Delete ${habit.name}`}>
        Delete
      </button>
      {open && (
        <Modal title={`Delete ${habit.name}`} onClose={() => setOpen(false)}>
          <CommandForm
            submit="Delete habit"
            danger
            confirm="Delete this habit and recalculate points from the remaining habits."
            onDone={() => {
              setOpen(false);
              onDone?.();
            }}
            onSubmit={() => run('habit.delete', { id: habit.id, confirmed: true })}
          >
            <p>
              Delete removes {habit.name} and its check-ins. Available points, the daily log, and progress are
              recalculated from the habits that remain. This cannot be undone.
            </p>
          </CommandForm>
        </Modal>
      )}
    </>
  );
}
