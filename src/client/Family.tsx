import { useEffect, useId, useState } from 'react';
import { addDays, asWeekStart, formatDate, isIsoDate, WEEK_STARTS } from '../domain/dates';
import {
  assignmentLabel,
  defaultLearnerId,
  fmt,
  Ledger,
  perfectRateOn,
  signed,
  taskForLearner,
  UNREADABLE_DATE,
} from '../domain/scoring';
import { checkinVerified, habitNeedsReview, taskNeedsReview } from '../domain/credit';
import { PURCHASE_STATUSES, type BonusTask, type Habit, type Purchase } from '../domain/types';
import { catalogLabel, LearnerChecklist } from './Habits';
import { Accounts, MyAccount } from './Accounts';
import { api } from './api';
import { DataTools } from './DataTools';
import { PageAdd } from './Extras';
import { ItemLookButton, LookFields } from './ItemLook';
import { LaterRate, ReviewFields } from './Habits';
import { reviewQueue } from './presentation';
import { PurchaseItem } from './Rewards';
import { TICKTICK_API, tickTickIssues, TickTickPanel } from './TickTick';
import {
  CommandForm,
  Empty,
  Field,
  Modal,
  IncludeMedia,
  MoreOptions,
  num,
  Panel,
  Presets,
  Steps,
  TabPanel,
  Tabs,
  useApp,
  useForm,
  useSession,
} from './ui';

type Section = 'queue' | 'tasks' | 'people' | 'settings';

export function Family({
  onSignOut,
  setupOnly,
  inbox,
}: {
  onSignOut: () => void;
  setupOnly?: boolean;
  inbox?: boolean;
}) {
  const { isReviewer, ticktick, queueIntent, clearQueueIntent } = useApp();
  const [section, setSection] = useSession<Section>('family-tab', 'queue');
  const tabsId = useId();
  useEffect(() => {
    if (!queueIntent) return;
    setSection('queue');
    const t = window.setTimeout(() => {
      const repair = document.querySelector<HTMLElement>('.repair-row .btn');
      const heading = document.querySelector<HTMLElement>('.needs-you h2, .needs-you');
      if (heading) heading.tabIndex = -1;
      (repair ?? heading)?.focus();
      clearQueueIntent();
    }, 0);
    return () => window.clearTimeout(t);
  }, [queueIntent, clearQueueIntent, setSection]);
  if (setupOnly)
    return (
      <div className="stack">
        <h1>Set up this workspace</h1>
        {isReviewer ? (
          <DataTools />
        ) : (
          <Empty title="Not set up yet">Ask a reviewer to set up this workspace.</Empty>
        )}
        <div>
          <button className="btn ghost" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </div>
    );
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{inbox ? 'Inbox' : 'Family'}</h1>
          <p className="muted">
            {isReviewer
              ? 'See the account, review requests, and look after the data.'
              : 'See what’s waiting and manage your account.'}
          </p>
        </div>
        <PageAdd />
      </div>
      {isReviewer ? (
        <>
          <Tabs
            id={tabsId}
            label="Family sections"
            value={section}
            onChange={setSection}
            options={[
              { value: 'queue', label: 'Queue' },
              { value: 'tasks', label: 'Tasks' },
              { value: 'people', label: 'People' },
              { value: 'settings', label: 'Settings' },
            ]}
          />
          <TabPanel id={tabsId} value="queue" selected={section === 'queue'}>
            <NeedsYou onSettings={() => setSection('settings')} />
            <Queue />
          </TabPanel>
          <TabPanel id={tabsId} value="tasks" selected={section === 'tasks'}>
            <Tasks />
          </TabPanel>
          <TabPanel id={tabsId} value="people" selected={section === 'people'}>
            <Accounts />
            <MyAccount onSignOut={onSignOut} />
          </TabPanel>
          <TabPanel id={tabsId} value="settings" selected={section === 'settings'}>
            <GiftPanel />
            <ReviewRules />
            <Settings />
            {ticktick && <TickTickPanel />}
            <DataTools />
            <Activity />
          </TabPanel>
        </>
      ) : (
        <>
          <Queue />
          <Tasks />
          {ticktick && <TickTickPanel />}
          <MyAccount onSignOut={onSignOut} />
          <Activity />
        </>
      )}
    </div>
  );
}

type PurchaseKind = 'approve' | 'fulfill' | 'refund';
const PURCHASE_TITLE: Record<PurchaseKind, string> = {
  approve: 'Review request',
  fulfill: 'Record delivery',
  refund: 'Refund reward',
};

function learnerDisplayName(
  learners: { id: string; name: string }[] | undefined,
  learnerId: string,
  fallback: string,
) {
  const list = learners ?? [];
  const id = learnerId || defaultLearnerId(list, fallback);
  return list.find((l) => l.id === id)?.name ?? fallback;
}

function NeedsYou({ onSettings }: { onSettings: () => void }) {
  const { state, ledger, tickTickStatus, setState, notify, run, busy } = useApp();
  const deliveries = state.data.purchases.filter((p) => p.status === 'Approved').length;
  const proposals = (state.data.rewardProposals ?? []).filter((p) => p.status === 'Open');
  const [review, setReview] = useState<Purchase | null>(null);
  const [task, setTask] = useState<BonusTask | null>(null);
  const [fixing, setFixing] = useState<Purchase | null>(null);
  const {
    requests,
    repairs: flagged,
    tasks,
    issues,
    count,
  } = reviewQueue(state.data, ledger.assessments, tickTickIssues(tickTickStatus));
  const unverified = state.data.checkins.filter((c) => c.status && !checkinVerified(c));
  const dismiss = async (id: string) => {
    try {
      const r = await api(`${TICKTICK_API}/dismiss`, { id });
      if (r.state) setState(r.state);
      notify(r.result.message);
      window.dispatchEvent(new Event('khoi:ticktick'));
    } catch (e) {
      notify((e as Error).message, 'error');
    }
  };
  const bal = ledger.wallet.available;
  const usable = ledger.wallet.usable;
  const closeReview = () => {
    setReview(null);
    requestAnimationFrame(() => {
      const next = document.querySelector<HTMLElement>('.needs-you .btn.primary');
      (next ?? document.querySelector<HTMLElement>('.needs-you h2'))?.focus();
    });
  };
  const focusDelivery = () => {
    const target = document.querySelector<HTMLElement>('#approved-rewards h2');
    if (!target) return;
    target.tabIndex = -1;
    target.scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
  };
  return (
    <Panel
      title={`Needs you${count + proposals.length + unverified.length ? ` (${count + proposals.length + unverified.length})` : ''}`}
      className="needs-you"
      action={
        deliveries > 0 ? (
          <button type="button" className="btn small" onClick={focusDelivery}>
            {deliveries} to deliver
          </button>
        ) : undefined
      }
    >
      {proposals.length > 0 && (
        <ul className="plain divided">
          {proposals.map((p) => (
            <li key={p.id} className="lib-row">
              <span>
                <strong>{p.name}</strong>
                <br />
                <span className="small muted">
                  {p.requestedBy} asked for this reward. Set a price to add it.
                </span>
              </span>
              <a className="btn small primary" href="#rewards">
                Set price
              </a>
            </li>
          ))}
        </ul>
      )}
      {unverified.length > 0 && (
        <ul className="plain divided">
          {unverified.map((c) => {
            const habit = state.data.habits.find((h) => h.id === c.habitId);
            const learner = learnerDisplayName(
              state.data.learners,
              c.learnerId,
              state.data.settings.learnerName,
            );
            return (
              <li key={`${c.date}|${c.habitId}|${c.learnerId}`} className="lib-row">
                <span>
                  <span className="chip gold">Unverified</span> <strong>{habit?.name ?? c.habitId}</strong>
                  <br />
                  <span className="small muted">
                    {learner} marked {c.status} on {formatDate(c.date)}. Points wait until this check is
                    accepted.
                  </span>
                </span>
                <button
                  className="btn small primary"
                  disabled={busy}
                  onClick={() =>
                    run('checkin.accept', {
                      date: c.date,
                      habitId: c.habitId,
                      learnerId: c.learnerId || undefined,
                    })
                  }
                >
                  Accept
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {count === 0 && proposals.length === 0 && unverified.length === 0 ? (
        <Empty title="No decisions pending">
          {deliveries
            ? `${deliveries} approved ${deliveries === 1 ? 'order waits' : 'orders wait'} for delivery.`
            : 'New reward requests, finished tasks, and unverified checks will show up here.'}
        </Empty>
      ) : (
        <ul className="plain divided">
          {flagged.map((p) => {
            const a = ledger.assessments.get(p.key)!;
            return (
              <li key={`fix-${p.key}`} className="lib-row repair-row">
                <span>
                  <span className="chip kind-fixed">Needs repair</span>{' '}
                  <strong>{p.id ?? 'Unknown purchase'}</strong> {p.quotedName}: {a.blocking ?? a.warning}
                  {p.quotedPoints != null && usable && <> · Quoted {fmt(p.quotedPoints)} pts</>}
                </span>
                <span className="row">
                  <button className="btn small primary" onClick={() => setFixing(p)}>
                    Repair
                  </button>
                  {p.status === 'Requested' && <CancelButton p={p} />}
                </span>
                <details>
                  <summary className="small">History</summary>
                  <p className="small muted">Request ID {p.id ?? 'unknown'}</p>
                </details>
              </li>
            );
          })}
          {issues.map((i) => (
            <li key={`tt-${i.id}`} className="lib-row">
              <span>
                <span className="chip gold">TickTick</span> {i.text}
              </span>
              {i.flag ? (
                <button className="btn small" onClick={() => dismiss(i.flag!)}>
                  Dismiss
                </button>
              ) : (
                <button className="btn small primary" onClick={onSettings}>
                  Open TickTick settings
                </button>
              )}
            </li>
          ))}
          {requests.map((p) => (
            <PurchaseItem
              key={p.key}
              p={p}
              extra={
                <p className="small muted">
                  Requested by {p.requestedBy ?? 'someone'}
                  {p.quotedPoints != null && ` · Quoted ${fmt(p.quotedPoints)} pts`}
                </p>
              }
              actions={
                <>
                  <button
                    className="btn small primary"
                    onClick={() => setReview(p)}
                    aria-label={`Review ${p.quotedName}`}
                  >
                    Review
                  </button>
                  <CancelButton p={p} />
                </>
              }
            />
          ))}
          {tasks.map((t) => (
            <li key={t.id} className="purchase">
              <div className="purchase-head">
                <div>
                  <ItemLookButton
                    kind="task"
                    id={t.id}
                    name={t.name}
                    category={t.category}
                    icon={t.icon}
                    photo={t.photo}
                  />
                  <strong>{t.name}</strong>
                  <small className="muted">
                    {' '}
                    Task · {fmt(t.points)} pts · {formatDate(t.date)}
                  </small>
                </div>
                <span className="status s-Done">Waiting for approval</span>
              </div>
              {t.definition && <p className="small">{t.definition}</p>}
              {usable && <p className="small muted">Balance after approval: {fmt(bal + t.points)}</p>}
              <div className="row">
                <button
                  className="btn small primary"
                  onClick={() => setTask(t)}
                  aria-label={`Approve ${t.name}`}
                >
                  Approve
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {review && (
        <Modal title={PURCHASE_TITLE.approve} onClose={closeReview}>
          <PurchaseAction p={review} kind="approve" onDone={closeReview} />
        </Modal>
      )}
      {task && (
        <TaskAction
          t={task}
          kind="approve"
          onClose={() => {
            setTask(null);
            requestAnimationFrame(() => {
              const next = document.querySelector<HTMLElement>('.needs-you .btn.primary');
              (next ?? document.querySelector<HTMLElement>('.needs-you h2'))?.focus();
            });
          }}
        />
      )}
      {fixing && (
        <Modal
          title={`Repair ${fixing.id ?? 'purchase'}`}
          onClose={() => {
            setFixing(null);
            requestAnimationFrame(() => {
              const next = document.querySelector<HTMLElement>('.repair-row .btn, .needs-you .btn.primary');
              (next ?? document.querySelector<HTMLElement>('.needs-you h2'))?.focus();
            });
          }}
        >
          <RepairForm
            p={fixing}
            onDone={() => {
              setFixing(null);
            }}
          />
        </Modal>
      )}
    </Panel>
  );
}

function Queue() {
  const { state, isReviewer } = useApp();
  const [action, setAction] = useState<{ p: Purchase; kind: PurchaseKind } | null>(null);
  const ps = state.data.purchases;
  const groups = [
    ...(isReviewer
      ? []
      : [{ title: 'Waiting for approval', items: ps.filter((p) => p.status === 'Requested') }]),
    { title: 'Promised, not yet delivered', items: ps.filter((p) => p.status === 'Approved') },
  ];
  const done = ps.filter((p) => p.status === 'Fulfilled');
  const refunded = ps.filter((p) => p.status === 'Refunded');
  const btn = (p: Purchase, kind: PurchaseKind, label: string, cls = '') => (
    <button
      className={`btn small ${cls}`}
      onClick={() => setAction({ p, kind })}
      aria-label={`${label} ${p.quotedName}`}
    >
      {label}
    </button>
  );
  return (
    <Panel title={isReviewer ? 'Approved rewards' : 'My requests'} id="approved-rewards">
      {groups.map((g) => (
        <div key={g.title} className="queue-group">
          <h3>
            {g.title} ({g.items.length})
          </h3>
          {g.items.length === 0 ? (
            <p className="small muted">Nothing here.</p>
          ) : (
            <ul className="plain divided">
              {g.items.map((p) => (
                <PurchaseItem
                  key={p.key}
                  p={p}
                  actions={
                    isReviewer ? (
                      <>
                        {btn(p, 'fulfill', 'Mark delivered', 'primary')}
                        {btn(p, 'refund', 'Refund')}
                      </>
                    ) : undefined
                  }
                />
              ))}
            </ul>
          )}
        </div>
      ))}
      <details>
        <summary>
          Delivered ({done.length}) and refunded ({refunded.length})
        </summary>
        <ul className="plain divided">
          {[...done, ...refunded].map((p) => (
            <PurchaseItem
              key={p.key}
              p={p}
              actions={isReviewer && p.status === 'Fulfilled' ? btn(p, 'refund', 'Refund') : undefined}
            />
          ))}
        </ul>
      </details>
      {action && (
        <Modal title={PURCHASE_TITLE[action.kind]} onClose={() => setAction(null)}>
          <PurchaseAction {...action} onDone={() => setAction(null)} />
        </Modal>
      )}
    </Panel>
  );
}

function CancelButton({ p }: { p: Purchase }) {
  const { run } = useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [media, setMedia] = useState<string[]>([]);
  return (
    <>
      <button
        className="btn small danger"
        onClick={() => setOpen(true)}
        aria-label={`Decline ${p.quotedName}`}
      >
        Decline
      </button>
      {open && (
        <Modal title="Decline request" onClose={() => setOpen(false)}>
          <CommandForm
            submit="Decline"
            danger
            onDone={() => setOpen(false)}
            onSubmit={() => run('purchase.decline', { key: p.key, reason, media })}
          >
            <p>Decline {p.quotedName}. No points are spent. A new request can be made later.</p>
            <Field label="Why this is not allowed" hint="A short reason is required.">
              <textarea
                required
                maxLength={300}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            <IncludeMedia photos={media} onChange={setMedia} />
          </CommandForm>
        </Modal>
      )}
    </>
  );
}

function PurchaseAction({
  p,
  kind,
  onDone,
}: {
  p: Purchase;
  kind: 'approve' | 'fulfill' | 'refund';
  onDone: () => void;
}) {
  const { ledger, run, today } = useApp();
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState('');
  const [ack, setAck] = useState(false);
  const cost = p.quotedPoints ?? 0;
  const bal = ledger.wallet.available;
  const projected = bal - cost;
  const current = p.rewardId ? ledger.rewards.get(p.rewardId) : undefined;
  const from = kind === 'approve' ? p.requestDate : p.approvalDate;
  const min = isIsoDate(from) ? from : undefined;
  const a = ledger.assessments.get(p.key)!;
  const problem = a.blocking ?? (kind === 'approve' ? a.warning : null);
  if (problem)
    return (
      <p className="alert error" role="alert">
        Repair this record before continuing: {problem}.
      </p>
    );
  return (
    <CommandForm
      submit={{ approve: 'Approve', fulfill: 'Mark delivered', refund: 'Refund' }[kind]}
      danger={kind === 'refund'}
      onDone={onDone}
      confirm={
        kind === 'approve'
          ? `Approve ${p.quotedName} and spend ${fmt(cost)} points.`
          : kind === 'fulfill'
            ? `${p.quotedName} was delivered.`
            : `Return ${fmt(cost)} points for ${p.quotedName}.`
      }
      onSubmit={async () =>
        run(`purchase.${kind}`, { key: p.key, date, reason, confirmed: true, acknowledgeOverdraft: ack })
      }
    >
      <dl className="kv">
        <div>
          <dt>Quoted price</dt>
          <dd>{fmt(cost)}</dd>
        </div>
        <div>
          <dt>Current balance</dt>
          <dd>{fmt(bal)}</dd>
        </div>
        {kind !== 'fulfill' && (
          <div>
            <dt>{kind === 'approve' ? 'Balance after approval' : 'Balance after refund'}</dt>
            <dd data-testid="projected">{fmt(kind === 'approve' ? projected : bal + cost)}</dd>
          </div>
        )}
        {kind === 'fulfill' && <p className="small muted">Delivery does not change the balance.</p>}
      </dl>
      <p className="small">
        Requested by {p.requestedBy} on {p.requestDate && formatDate(p.requestDate)}.
        {isIsoDate(p.approvalDate) && ` Approved by ${p.approvedBy} on ${formatDate(p.approvalDate)}.`}
      </p>
      {kind === 'approve' && current && current.cost !== cost && (
        <p className="alert info small">
          The catalog price is now {fmt(current.cost)}. This request keeps its quoted {fmt(cost)}.
        </p>
      )}
      {kind === 'approve' && projected < 0 && (
        <div className="alert error">
          <strong>Overdraft warning:</strong> this leaves a balance of {fmt(projected)} points.
          <label className="check">
            <input type="checkbox" required checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>I accept the negative balance.</span>
          </label>
        </div>
      )}
      {kind === 'refund' && (
        <Field label="Reason">
          <input required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      <Field label={{ approve: 'Approval date', fulfill: 'Delivery date', refund: 'Refund date' }[kind]}>
        <input
          type="date"
          required
          min={min}
          max={today}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </Field>
    </CommandForm>
  );
}

function RepairForm({ p, onDone }: { p: Purchase; onDone: () => void }) {
  const { run, state, ledger } = useApp();
  const locked = !!ledger.assessments.get(p.key)!.debit;
  const d = (x: string | null) => (x && isIsoDate(x) ? x : '');
  const { v, bind } = useForm({
    id: p.id ?? '',
    requestDate: d(p.requestDate),
    rewardId: p.rewardId ?? '',
    quotedName: p.quotedName ?? '',
    quotedPoints: p.quotedPoints != null ? String(p.quotedPoints) : '',
    status: PURCHASE_STATUSES.includes(p.status as any) ? p.status! : '',
    requestedBy: p.requestedBy ?? '',
    approvedBy: p.approvedBy && p.approvedBy !== UNREADABLE_DATE ? p.approvedBy : '',
    approvalDate: d(p.approvalDate),
    fulfilledDate: d(p.fulfilledDate),
    refundDate: d(p.refundDate),
    refundedBy: p.refundedBy && p.refundedBy !== UNREADABLE_DATE ? p.refundedBy : '',
    reason: p.reason ?? '',
  });
  const [overdraft, setOverdraft] = useState(false);
  const unpaid = v.status === 'Requested' || v.status === 'Cancelled';
  const f = (k: keyof typeof v, label: string, type = 'text', dis = false) => (
    <Field label={label}>
      <input type={type} disabled={dis} {...bind(k)} />
    </Field>
  );
  const fields: Record<string, any> = { ...v, quotedPoints: num(v.quotedPoints) };
  if (unpaid)
    Object.assign(fields, {
      approvedBy: '',
      approvalDate: '',
      fulfilledDate: '',
      refundDate: '',
      refundedBy: '',
    });
  const candidate = Object.fromEntries(Object.entries(fields).map(([k, x]) => [k, x === '' ? null : x]));
  const next = { ...p, ...candidate, ...(locked ? { quotedPoints: p.quotedPoints } : {}) } as Purchase;
  const projected = new Ledger(
    { ...state.data, purchases: state.data.purchases.map((x) => (x.key === p.key ? next : x)) },
    ledger.today,
  ).wallet.available;
  const delta = projected - ledger.wallet.available;
  const needsAck = delta < 0 && projected < 0;
  return (
    <CommandForm
      submit="Save repair"
      onDone={onDone}
      confirm="These details are correct."
      onSubmit={() =>
        run('purchase.repair', {
          key: p.key,
          confirmed: true,
          acknowledgeOverdraft: needsAck && overdraft,
          fields,
        })
      }
    >
      <div className="grid2">
        {f('id', 'Purchase ID')}
        <Field label="Status">
          <select required {...bind('status')}>
            <option value="">Choose</option>
            {PURCHASE_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Reward">
          <select {...bind('rewardId')}>
            <option value="">Choose</option>
            {state.data.rewards.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>
        {f('quotedName', 'Quoted name')}
        {f('quotedPoints', 'Quoted points', 'number', locked)}
        {f('requestedBy', 'Requested by')}
        {f('requestDate', 'Request date', 'date')}
        {!unpaid && (
          <>
            {f('approvedBy', 'Approved by', 'text', locked)}
            {f('approvalDate', 'Approval date', 'date', locked)}
            {f('fulfilledDate', 'Delivery date', 'date')}
          </>
        )}
        {v.status === 'Refunded' && (
          <>
            {f('refundDate', 'Refund date', 'date')}
            {f('refundedBy', 'Refunded by')}
            {f('reason', 'Refund reason')}
          </>
        )}
      </div>
      {unpaid && <p className="small muted">Saving as {v.status} clears any approval and payment details.</p>}
      <p className="small" data-testid="repair-projection">
        Balance after this repair: <strong>{fmt(projected)}</strong> pts ({signed(delta)})
      </p>
      {needsAck && (
        <label className="check alert warn">
          <input
            type="checkbox"
            required
            checked={overdraft}
            onChange={(e) => setOverdraft(e.target.checked)}
          />
          <span>I understand this repair leaves a negative balance.</span>
        </label>
      )}
    </CommandForm>
  );
}

function TaskHistory({ t }: { t: BonusTask }) {
  const { state } = useApp();
  const history = state.purchaseActions.filter((x) => x.entity === 'bonusTask' && x.entityId === t.id);
  const imported = !history.some((h) => h.kind === 'task.create');
  return (
    <details>
      <summary className="small">History</summary>
      <ol className="timeline">
        {imported && (
          <li>
            <span>Imported from earlier records</span>
            <small className="muted">{formatDate(t.date)}</small>
          </li>
        )}
        {history.map((h) => (
          <li key={h.seq}>
            <span>{h.summary}</span>
            <small className="muted">
              {[h.effectiveDate && formatDate(h.effectiveDate), h.actor].filter(Boolean).join(' · ')}
            </small>
          </li>
        ))}
      </ol>
    </details>
  );
}

type TaskKind = 'approve' | 'reverse' | 'cancel';
const TASK_STEPS = ['Not started', 'In progress', 'Done', 'Approved'];

function TaskAction({ t, kind, onClose }: { t: BonusTask; kind: TaskKind; onClose: () => void }) {
  const { run, ledger } = useApp();
  const [reason, setReason] = useState('');
  const after =
    kind === 'approve'
      ? ledger.wallet.available + t.points
      : kind === 'reverse'
        ? ledger.wallet.available - t.points
        : ledger.wallet.available;
  return (
    <Modal title={t.name} onClose={onClose}>
      <CommandForm
        submit={{ approve: 'Approve', reverse: 'Reverse', cancel: 'Cancel task' }[kind]}
        danger={kind !== 'approve'}
        onDone={onClose}
        confirm={
          kind === 'approve'
            ? `Add ${fmt(t.points)} points on ${formatDate(t.date)}.`
            : kind === 'reverse'
              ? `Remove ${fmt(t.points)} points.`
              : 'Cancel this task.'
        }
        onSubmit={() => run(`task.${kind}`, { id: t.id, reason, confirmed: true })}
      >
        <p className="small">
          {kind === 'approve'
            ? `+${fmt(t.points)} pts`
            : kind === 'reverse'
              ? `−${fmt(t.points)} pts`
              : 'No points change'}
          {ledger.wallet.usable ? ` · Balance after: ${fmt(after)}` : ''}
        </p>
        {kind === 'reverse' && (
          <Field label="Reason">
            <input required value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </CommandForm>
    </Modal>
  );
}

export function TasksPage() {
  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Tasks</h1>
          <p className="muted">A one-time job that can be assigned. Tasks are not tracked daily.</p>
        </div>
        <PageAdd />
      </div>
      <Tasks />
    </div>
  );
}

function Tasks() {
  const { state, ledger, isReviewer, canMark, run, busy, learnerId, user } = useApp();
  const totals = ledger.taskTotals();
  const [adding, setAdding] = useState(false);
  const [act, setAct] = useState<{ t: BonusTask; kind: TaskKind } | null>(null);
  const tasks = [...state.data.bonusTasks]
    .filter((t) => user.role !== 'learner' || !learnerId || taskForLearner(t, learnerId))
    .reverse();
  const closed = (t: BonusTask) => t.status === 'Approved' || t.status === 'Cancelled';
  const openTasks = tasks.filter((t) => !closed(t));
  const closedTasks = tasks.filter(closed);
  const people = [
    ...new Set(
      openTasks.map((t) => assignmentLabel({ assignedTo: t.assignedTo ?? [] }, state.data.learners)),
    ),
  ];
  const item = (t: BonusTask) => (
    <li key={t.id} className="purchase" data-testid={`task-${t.id}`}>
      <div className="purchase-head">
        <div>
          <ItemLookButton
            kind="task"
            id={t.id}
            name={t.name}
            category={t.category}
            icon={t.icon}
            photo={t.photo}
          />
          <strong>{t.name}</strong>
          <small className="muted">
            {' '}
            {assignmentLabel({ assignedTo: t.assignedTo ?? [] }, state.data.learners)} · {t.id} ·{' '}
            {formatDate(t.date)} · {fmt(t.points)} pts · {t.category}
          </small>
        </div>
        <span className={`status s-${t.status.replace(' ', '')}`}>
          {t.status === 'Done' ? 'Waiting for approval' : t.status}
        </span>
      </div>
      {t.status !== 'Cancelled' && (
        <Steps steps={TASK_STEPS} at={TASK_STEPS.indexOf(t.status)} label="Task progress" />
      )}
      {t.definition && <p className="small">{t.definition}</p>}
      {t.approvedBy && <p className="small muted">Approved by {t.approvedBy}</p>}
      {t.notes && <p className="small muted">{t.notes}</p>}
      <div className="row">
        {canMark && (t.status === 'Not started' || t.status === 'In progress') && (
          <>
            {t.status === 'Not started' && (
              <button
                className="btn small"
                disabled={busy}
                onClick={() => run('task.progress', { id: t.id, status: 'In progress' })}
              >
                Start
              </button>
            )}
            <button
              className="btn small"
              disabled={busy}
              onClick={() => run('task.progress', { id: t.id, status: 'Done' })}
            >
              Mark done
            </button>
          </>
        )}
        {canMark && t.status === 'Done' && (
          <button
            className="btn small"
            disabled={busy}
            onClick={() => run('task.progress', { id: t.id, status: 'In progress' })}
          >
            Back to in progress
          </button>
        )}
        {isReviewer && t.status === 'Done' && (
          <button
            className="btn small primary"
            onClick={() => setAct({ t, kind: 'approve' })}
            aria-label={`Approve ${t.name}`}
          >
            Approve
          </button>
        )}
        {isReviewer && t.status === 'Approved' && (
          <button className="btn small" onClick={() => setAct({ t, kind: 'reverse' })}>
            Reverse approval
          </button>
        )}
        {isReviewer && !['Approved', 'Cancelled'].includes(t.status) && (
          <button className="link small" onClick={() => setAct({ t, kind: 'cancel' })}>
            Cancel task
          </button>
        )}
      </div>
      <TaskHistory t={t} />
    </li>
  );
  return (
    <Panel
      title="Tasks"
      action={
        isReviewer && (
          <button className="btn small primary" onClick={() => setAdding(true)}>
            + Add task
          </button>
        )
      }
    >
      <dl className="kv">
        <div>
          <dt>Approved points</dt>
          <dd>{fmt(totals.approved)}</dd>
        </div>
        <div>
          <dt>Waiting for approval</dt>
          <dd>{fmt(totals.pending)}</dd>
        </div>
      </dl>
      {tasks.length === 0 ? (
        <Empty title="No tasks">One-time tasks earn points after a reviewer approves them.</Empty>
      ) : (
        <>
          {openTasks.length ? (
            people.map((person) => (
              <div key={person}>
                <h3 className="small">{person}</h3>
                <ul className="plain divided">
                  {openTasks
                    .filter(
                      (t) =>
                        assignmentLabel({ assignedTo: t.assignedTo ?? [] }, state.data.learners) === person,
                    )
                    .map(item)}
                </ul>
              </div>
            ))
          ) : (
            <p className="small muted">No open tasks.</p>
          )}
          {closedTasks.length > 0 && (
            <details>
              <summary>Approved and cancelled ({closedTasks.length})</summary>
              <ul className="plain divided">{closedTasks.map(item)}</ul>
            </details>
          )}
        </>
      )}
      {adding && (
        <Modal title="Add a task" onClose={() => setAdding(false)}>
          <TaskForm onDone={() => setAdding(false)} />
        </Modal>
      )}
      {act && <TaskAction {...act} onClose={() => setAct(null)} />}
    </Panel>
  );
}

export function TaskForm({ onDone }: { onDone: () => void }) {
  const { run, today, state } = useApp();
  const { v, setV, bind } = useForm({
    name: '',
    date: today,
    points: '',
    category: '',
    definition: '',
    notes: '',
  });
  const [look, setLook] = useState({ icon: null as string | null, photo: null as string | null });
  const [needsReview, setNeedsReview] = useState(true);
  const [shared, setShared] = useState(true);
  const [assignedTo, setAssignedTo] = useState<string[]>([]);
  return (
    <CommandForm
      submit="Add task"
      onDone={onDone}
      onSubmit={() =>
        run('task.create', {
          ...v,
          points: num(v.points),
          icon: look.icon,
          photo: look.photo,
          needsReview,
          assignedTo: shared ? [] : assignedTo,
        })
      }
    >
      <p className="small muted">
        A one-time job. One date, no repeat. It can be assigned. Points after approval, unless review is off.
      </p>
      <ReviewFields value={needsReview} onChange={setNeedsReview} />
      <LearnerChecklist
        learners={state.data.learners ?? []}
        shared={shared}
        assignedTo={assignedTo}
        onChange={(next) => {
          setShared(next.shared);
          setAssignedTo(next.assignedTo);
        }}
      />
      <LookFields category={v.category} icon={look.icon} photo={look.photo} onChange={setLook} />
      <Field label="Name">
        <input required maxLength={120} {...bind('name')} />
      </Field>
      <Field label="Points" hint="pts">
        <input type="number" min={1} max={100000} required {...bind('points')} />
      </Field>
      <Presets
        values={[5, 10, 15, 20]}
        current={v.points}
        onPick={(points) => setV((s) => ({ ...s, points }))}
      />
      <Field label="What counts">
        <input maxLength={300} {...bind('definition')} />
      </Field>
      <MoreOptions>
        <div className="grid2">
          <Field label="Date">
            <input type="date" max={today} required {...bind('date')} />
          </Field>
          <Field label="Category">
            <input maxLength={60} {...bind('category')} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea rows={2} {...bind('notes')} />
        </Field>
      </MoreOptions>
    </CommandForm>
  );
}

function GiftPanel() {
  const { state, run, ledger } = useApp();
  const learners = state.data.learners ?? [];
  const { v, setV, bind } = useForm({
    learnerId: learners[0]?.id ?? '',
    points: '',
    reason: 'Credit gift',
  });
  const gifts = [...(state.data.creditGifts ?? [])].reverse();
  return (
    <Panel title="Credit gifts">
      <p className="small muted">
        A one-time gift of points. The same gift can set starting points. Available now:{' '}
        {fmt(ledger.wallet.available)}.
      </p>
      <CommandForm
        submit="Give points"
        confirm="Credit these points to the chosen learner."
        onSubmit={() =>
          run('credit.gift', {
            learnerId: v.learnerId || undefined,
            points: num(v.points),
            reason: v.reason,
            confirmed: true,
          })
        }
      >
        {learners.length > 0 && (
          <Field label="Learner">
            <select aria-label="Learner" {...bind('learnerId')}>
              {learners.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Points" hint="pts">
          <input type="number" min={1} max={1000000} required {...bind('points')} />
        </Field>
        <Presets
          values={[100, 500, 1000, 5000]}
          current={v.points}
          onPick={(points) => setV((s) => ({ ...s, points }))}
        />
        <Field label="Reason">
          <input maxLength={200} {...bind('reason')} />
        </Field>
      </CommandForm>
      {gifts.length > 0 && (
        <ul className="plain divided">
          {gifts.map((g) => (
            <li key={g.id} className="lib-row">
              <span>
                <strong>
                  {fmt(g.points)} pts · {g.reason}
                </strong>
                <br />
                <span className="small muted">
                  {learnerDisplayName(learners, g.learnerId, state.data.settings.learnerName) +
                    ` · ${formatDate(g.date)} · ${g.givenBy}`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ReviewRules() {
  const { state, run, busy } = useApp();
  const habits = state.data.habits.filter((h) => !h.draft);
  const tasks = state.data.bonusTasks.filter((t) => t.status !== 'Cancelled');
  const toggleHabit = (h: Habit) => run('habit.review', { id: h.id, needsReview: !habitNeedsReview(h) });
  const toggleTask = (t: BonusTask) => run('task.review', { id: t.id, needsReview: !taskNeedsReview(t) });
  return (
    <Panel title="Review overrides">
      <p className="small muted">
        Choose which habits, chores, and tasks need review. Items that do not need review credit when marked.
      </p>
      {habits.length === 0 && tasks.length === 0 ? (
        <Empty title="No items yet">Add a habit, chore, or task to set review.</Empty>
      ) : (
        <ul className="plain divided">
          {habits.map((h) => (
            <li key={h.id} className="lib-row">
              <span>
                <strong>{h.name}</strong>
                <br />
                <span className="small muted">
                  {catalogLabel(h)} · {habitNeedsReview(h) ? 'Needs review' : 'Does not need review'}
                </span>
              </span>
              <button className="btn small" disabled={busy} onClick={() => toggleHabit(h)}>
                {habitNeedsReview(h) ? 'Turn off review' : 'Require review'}
              </button>
            </li>
          ))}
          {tasks.map((t) => (
            <li key={t.id} className="lib-row">
              <span>
                <strong>{t.name}</strong>
                <br />
                <span className="small muted">
                  Task · {taskNeedsReview(t) ? 'Needs review' : 'Does not need review'}
                </span>
              </span>
              <button className="btn small" disabled={busy} onClick={() => toggleTask(t)}>
                {taskNeedsReview(t) ? 'Turn off review' : 'Require review'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Settings() {
  const { state, run, today, ledger } = useApp();
  const [tz, setTz] = useState(state.data.settings.timeZone);
  const savedWeekStart = asWeekStart(state.data.settings.weekStart);
  const [weekStart, setWeekStart] = useState(String(savedWeekStart));
  const start = ledger.day(today).recorded ? addDays(today, 1) : today;
  const b = useForm({ points: String(perfectRateOn(state.data, today)), effectiveDate: start });
  const zones = (Intl as any).supportedValuesOf?.('timeZone') as string[] | undefined;
  const weekStartLabel = WEEK_STARTS.find((w) => w.value === savedWeekStart)?.label ?? 'Sunday';
  return (
    <Panel title="Settings">
      <details>
        <summary>Week starts on: {weekStartLabel}</summary>
        <CommandForm
          submit="Save week start"
          onSubmit={() => run('settings.update', { weekStart: Number(weekStart) })}
        >
          <Field label="First day of the week">
            <select
              aria-label="First day of the week"
              value={weekStart}
              onChange={(e) => setWeekStart(e.target.value)}
            >
              {WEEK_STARTS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        </CommandForm>
      </details>
      <details>
        <summary>Household time zone: {state.data.settings.timeZone}</summary>
        <CommandForm submit="Save time zone" onSubmit={() => run('settings.update', { timeZone: tz })}>
          <Field label="Time zone">
            <input list="zones" value={tz} onChange={(e) => setTz(e.target.value)} />
          </Field>
          <datalist id="zones">
            {zones?.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </CommandForm>
      </details>
      <details>
        <summary>Perfect-day bonus: {fmt(perfectRateOn(state.data, today))} pts</summary>
        <ul className="plain small">
          {state.data.perfectRates.map((r) => (
            <li key={r.startDate}>
              {fmt(r.points)} pts from {formatDate(r.startDate)}
            </li>
          ))}
        </ul>
        <CommandForm
          submit="Change bonus"
          confirm="Apply this bonus from the chosen date."
          onSubmit={() =>
            run('perfect.rate', {
              points: num(b.v.points),
              effectiveDate: b.v.effectiveDate,
              confirmed: true,
            })
          }
        >
          <div className="grid2">
            <Field label="Points">
              <input type="number" min={0} max={100000} required {...b.bind('points')} />
            </Field>
            <Field label="Starting">
              <input type="date" min={today} required {...b.bind('effectiveDate')} />
            </Field>
          </div>
          <LaterRate
            rates={state.data.perfectRates.map((r) => ({ effectiveDate: r.startDate, points: r.points }))}
            from={b.v.effectiveDate}
          />
        </CommandForm>
      </details>
    </Panel>
  );
}

function Activity() {
  const { state } = useApp();
  const list = state.actions.filter((a) => !a.imported).slice(0, 50);
  return (
    <Panel title="Recent changes">
      {list.length === 0 ? (
        <Empty title="No changes yet">Edits made in the app will be listed here.</Empty>
      ) : (
        <details>
          <summary>Show the latest {list.length}</summary>
          <ul className="plain divided small">
            {list.map((a) => (
              <li key={a.seq} className="lib-row">
                <span>
                  {a.summary}
                  <br />
                  <span className="muted">
                    {a.actor}
                    {(a.detail as any)?.source === 'ticktick' && ' · from TickTick'}
                    {a.effectiveDate && ` · ${formatDate(a.effectiveDate)}`}
                  </span>
                </span>
                {a.delta ? (
                  <strong className={a.delta < 0 ? 'spend' : 'pos'}>{signed(a.delta)}</strong>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}
