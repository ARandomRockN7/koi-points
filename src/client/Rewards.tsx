import { useEffect, useState } from 'react';
import { formatDate } from '../domain/dates';
import { fmt, funding, goalReward } from '../domain/scoring';
import { CategoryIcon, Icon } from './icons';
import { PictureField } from './PicturePicker';
import { PURCHASE_STATUSES, type Purchase, type Reward } from '../domain/types';
import { Wallet } from './Today';
import {
  Bar,
  CategoryFilter,
  CommandForm,
  Empty,
  Field,
  Modal,
  MoreOptions,
  num,
  Panel,
  Presets,
  StatTiles,
  Steps,
  Tabs,
  TITLE_FIELD,
  useApp,
  useForm,
  useSession,
} from './ui';

export const STATUS_LABEL: Record<string, string> = {
  Requested: 'Waiting for approval',
  Approved: 'Approved · to deliver',
  Fulfilled: 'Delivered',
  Cancelled: 'Cancelled',
  Refunded: 'Refunded',
};

export function RequestForm({ rewardId, onDone }: { rewardId: string; onDone: () => void }) {
  const { ledger, run } = useApp();
  const r = ledger.rewards.get(rewardId)!;
  const [notes, setNotes] = useState('');
  const bal = ledger.wallet.available;
  const f = funding(r.cost, bal);
  return (
    <CommandForm
      submit="Send request"
      onDone={onDone}
      onSubmit={() => run('purchase.request', { rewardId, notes, expectedCost: r.cost })}
    >
      <div className="reward-hero">
        <CategoryIcon category={r.category} name={r.name} picture={r.picture} large />
        <strong>{r.name}</strong>
      </div>
      <dl className="kv">
        <div>
          <dt>Cost</dt>
          <dd>{fmt(r.cost)}</dd>
        </div>
        <div>
          <dt>You have</dt>
          <dd>{fmt(bal)}</dd>
        </div>
        <div>
          <dt>After approval</dt>
          <dd>{fmt(bal - r.cost)}</dd>
        </div>
      </dl>
      {!f.affordable && (
        <p className="small muted">
          You need {fmt(f.needed)} more points. You can still ask, and a family reviewer will decide.
        </p>
      )}
      <Field label="Note (optional)">
        <input maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
    </CommandForm>
  );
}

function RewardGlance() {
  const { ledger } = useApp();
  const c = ledger.rewardCounts();
  return (
    <div className="stack-sm" data-testid="reward-glance">
      <StatTiles
        items={[
          { label: 'Ready to request', value: fmt(c.ready), testid: 'rewards-ready' },
          { label: 'Saving up for', value: fmt(c.saving), testid: 'rewards-saving' },
          { label: 'Waiting', value: fmt(c.waiting), testid: 'rewards-waiting' },
          { label: 'Delivered', value: fmt(c.delivered), testid: 'rewards-delivered' },
        ]}
      />
      {c.approved > 0 && (
        <p className="small muted info-note">
          {fmt(c.approved)} approved {c.approved === 1 ? 'reward is' : 'rewards are'} waiting to be delivered.
        </p>
      )}
    </div>
  );
}

function FeaturedGoal() {
  const { ledger, state, canMark, requestReward } = useApp();
  const r = goalReward(state.data);
  if (!r || !ledger.wallet.usable) return null;
  const f = funding(r.cost, ledger.wallet.available);
  return (
    <section className="featured goal" aria-label="Your goal">
      <div className="reward-hero">
        <CategoryIcon category={r.category} name={r.name} picture={r.picture} large />
        <div>
          <span className="chip gold">Your goal</span>
          <h2>{r.name}</h2>
        </div>
      </div>
      <Bar value={f.ratio} label={`${r.name} goal funding`} />
      <p className="cost">
        {fmt(r.cost)} pts
        {f.affordable ? ' · ready to request' : ` · ${fmt(f.needed)} more`}
      </p>
      {canMark && r.availability === 'Available' && (
        <button
          className={`btn ${f.affordable ? 'gold' : ''}`}
          aria-label={`Request ${r.name}`}
          onClick={() => requestReward(r.id)}
        >
          Request
        </button>
      )}
    </section>
  );
}

export function Rewards() {
  const { ledger, state, canMark, isReviewer, requestReward, run, busy, focusReward } = useApp();
  const [editing, setEditing] = useState<Reward | 'new' | null>(null);
  const [menu, setMenu] = useState<Reward | null>(null);
  const [tab, setTab] = useState<'catalog' | 'mine'>(focusReward ? 'mine' : 'catalog');
  const [cat, setCat] = useSession('reward-cat', '');
  const [page, setPage] = useState(0);
  const avail = ledger.wallet.available;
  const visible = state.data.rewards.filter((r) => isReviewer || r.availability !== 'Retired');
  const cats = [...new Set(visible.map((r) => r.category || 'General'))].sort();
  const active = cats.includes(cat) ? cat : '';
  const featuredId = ledger.wallet.usable ? goalReward(state.data)?.id : undefined;
  const sorted = visible
    .filter((r) => !active || (r.category || 'General') === active)
    .filter((r) => r.id !== featuredId)
    .sort((a, b) => a.cost - b.cost);
  const open = sorted.filter((r) => r.availability === 'Available');
  const groups = [
    ...(ledger.wallet.usable
      ? [
          { title: 'Ready to request', items: open.filter((r) => r.cost <= avail) },
          { title: 'Saving up for', items: open.filter((r) => r.cost > avail) },
        ]
      : [{ title: 'Rewards', items: open }]),
    { title: 'Not available right now', items: sorted.filter((r) => r.availability !== 'Available') },
  ].filter((g) => g.items.length);
  const waiting = state.data.purchases.filter(
    (p) => p.status === 'Requested' || p.status === 'Approved',
  ).length;

  const card = (r: Reward) => {
    const f = funding(r.cost, avail);
    const goal = state.data.settings.selectedRewardId === r.id;
    const live = r.availability === 'Available';
    return (
      <li key={r.id} className={`reward ${goal ? 'is-goal' : ''} ${live ? '' : 'off'}`}>
        <CategoryIcon category={r.category} name={r.name} picture={r.picture} />
        <div className="reward-info">
          <h3>{r.name}</h3>
          <p className="cost">
            {fmt(r.cost)} pts
            {live && ledger.wallet.usable && !f.affordable ? ` · ${fmt(f.needed)} more` : ''}
          </p>
          {(goal || !live) && (
            <div className="reward-top">
              {goal && <span className="chip gold">Goal</span>}
              {!live && <span className="chip alt">{r.availability}</span>}
            </div>
          )}
        </div>
        <div className="row reward-actions">
          {canMark && live && ledger.wallet.usable && (
            <button
              className={`btn small ${f.affordable ? 'gold' : ''}`}
              onClick={() => requestReward(r.id)}
              aria-label={`Request ${r.name}`}
            >
              Request
            </button>
          )}
          {isReviewer && (
            <button className="btn small" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}>
              Edit
            </button>
          )}
          {(canMark || isReviewer) && (
            <button
              className="more-btn"
              aria-label={`More for ${r.name}`}
              aria-haspopup="dialog"
              onClick={() => setMenu(r)}
            >
              <Icon name="more" size={18} />
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Rewards</h1>
        </div>
      </div>
      <Wallet compact />
      <RewardGlance />
      <Tabs
        label="Rewards"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'catalog', label: 'Catalog' },
          { value: 'mine', label: waiting ? `My rewards (${waiting})` : 'My rewards' },
        ]}
      />
      {tab === 'mine' ? (
        <PurchaseTimeline focus={focusReward} />
      ) : visible.length === 0 ? (
        <Empty title="No rewards yet">A family reviewer can add rewards here.</Empty>
      ) : (
        <>
          <FeaturedGoal />
          <CategoryFilter cats={cats} value={active} onChange={setCat} />
          {(() => {
            const items = groups.flatMap((g) => g.items);
            const pages = Math.max(1, Math.ceil(items.length / 6));
            const safe = Math.min(page, pages - 1);
            const shown = items.slice(safe * 6, safe * 6 + 6);
            return (
              <>
                <ul className="reward-grid">{shown.map(card)}</ul>
                {pages > 1 && (
                  <div className="pager">
                    <button className="btn small" disabled={safe === 0} onClick={() => setPage(safe - 1)}>
                      Previous
                    </button>
                    <span>
                      Page {safe + 1} of {pages}
                    </span>
                    <button
                      className="btn small"
                      disabled={safe >= pages - 1}
                      onClick={() => setPage(safe + 1)}
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            );
          })()}
        </>
      )}
      {menu && (
        <Modal title={menu.name} onClose={() => setMenu(null)}>
          <p className="cost">{fmt(menu.cost)} pts</p>
          {menu.notes && <p className="muted">{menu.notes}</p>}
          <div className="menu-list">
            {canMark &&
              menu.availability === 'Available' &&
              state.data.settings.selectedRewardId !== menu.id && (
                <button
                  disabled={busy}
                  onClick={() => {
                    void run('goal.select', { rewardId: menu.id });
                    setMenu(null);
                  }}
                >
                  Set as goal
                </button>
              )}
            {isReviewer && (
              <button
                aria-label={`Edit ${menu.name}`}
                onClick={() => {
                  setEditing(menu);
                  setMenu(null);
                }}
              >
                Edit reward
              </button>
            )}
          </div>
        </Modal>
      )}
      {editing && (
        <Modal
          wide
          title={editing === 'new' ? 'Add a reward' : `Edit ${editing.name}`}
          onClose={() => setEditing(null)}
        >
          <RewardForm reward={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </div>
  );
}

export function RewardForm({ reward, onDone }: { reward?: Reward; onDone: () => void }) {
  const { run } = useApp();
  const { v, setV, bind } = useForm({
    name: reward?.name ?? '',
    category: reward?.category ?? '',
    cost: reward ? String(reward.cost) : '',
    notes: reward?.notes ?? '',
    picture: reward?.picture ?? '',
  });
  const [avail, setAvail] = useState(reward?.availability ?? 'Available');
  return (
    <div className="stack">
      <CommandForm
        submit="Save reward"
        onDone={onDone}
        onSubmit={() =>
          run('reward.save', { id: reward?.id, ...v, cost: num(v.cost), picture: v.picture || null })
        }
      >
        <Field label="Title">
          <input required maxLength={120} {...TITLE_FIELD} {...bind('name')} />
        </Field>
        <PictureField
          value={v.picture}
          onChange={(picture) => setV((s) => ({ ...s, picture }))}
          name={v.name}
          category={v.category}
        />
        <Field label="Cost in points">
          <input type="number" min={1} max={1000000} required {...bind('cost')} />
        </Field>
        <Presets
          values={[50, 100, 250, 500]}
          current={v.cost}
          onPick={(cost) => setV((s) => ({ ...s, cost }))}
        />
        <MoreOptions open={!!reward}>
          <Field label="Category">
            <input maxLength={60} {...bind('category')} />
          </Field>
          <Field label="Notes">
            <textarea rows={2} maxLength={1000} {...bind('notes')} />
          </Field>
        </MoreOptions>
        {reward && (
          <p className="small muted">Existing requests keep the title and price they were requested with.</p>
        )}
      </CommandForm>
      {reward && reward.availability !== 'Retired' && (
        <CommandForm
          submit="Update availability"
          onDone={onDone}
          confirm={`Set this reward to ${avail}.`}
          onSubmit={() => run('reward.availability', { id: reward.id, availability: avail, confirmed: true })}
        >
          <Field label="Availability" hint="Retiring is permanent.">
            <select value={avail} onChange={(e) => setAvail(e.target.value as any)}>
              <option>Available</option>
              <option>Paused</option>
              <option>Retired</option>
            </select>
          </Field>
        </CommandForm>
      )}
    </div>
  );
}

export function PurchaseTimeline({ focus }: { focus?: string | null }) {
  const { state } = useApp();
  useEffect(() => {
    if (!focus) return;
    const el = document.querySelector<HTMLElement>(`[data-testid="purchase-${CSS.escape(focus)}"]`);
    el?.scrollIntoView({ block: 'center' });
    const d = el?.querySelector('details');
    if (d) d.open = true;
  }, [focus]);
  const [filter, setFilter] = useState('');
  const list = [...state.data.purchases]
    .filter((p) => !filter || p.status === filter)
    .sort((a, b) => (b.requestDate ?? '').localeCompare(a.requestDate ?? '') || b.key.localeCompare(a.key));
  return (
    <Panel
      title="Reward history"
      action={
        <label className="field">
          <span>Status</span>
          <select
            aria-label="Filter reward history"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All</option>
            {PURCHASE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      }
    >
      {list.length === 0 ? (
        <Empty title="No reward requests here">
          Requests, deliveries and refunds will appear in this list.
        </Empty>
      ) : (
        <ul className="plain divided">
          {list.map((p) => (
            <PurchaseItem key={p.key} p={p} compact focused={p.key === focus} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

const PURCHASE_STEPS = ['Requested', 'Approved', 'Delivered'];

export function PurchaseItem({
  p,
  actions,
  focused,
  extra,
  compact,
}: {
  p: Purchase;
  actions?: React.ReactNode;
  focused?: boolean;
  extra?: React.ReactNode;
  compact?: boolean;
}) {
  const { ledger, state, canMark, run, busy, isReviewer } = useApp();
  const step = ['Requested', 'Approved', 'Fulfilled'].indexOf(p.status ?? '');
  const a = ledger.assessments.get(p.key)!;
  const history = state.purchaseActions.filter((x) => x.entity === 'purchase' && x.entityId === p.key);
  const current = p.rewardId ? ledger.rewards.get(p.rewardId) : undefined;
  return (
    <li className={`purchase ${focused ? 'focused' : ''}`} data-testid={`purchase-${p.key}`}>
      <div className="purchase-head">
        <div>
          <strong>{p.quotedName ?? 'Unknown reward'}</strong>
          <small className="muted">
            {' '}
            {isReviewer && `${p.id ?? 'No ID'} · `}
            {p.quotedPoints != null ? `${fmt(p.quotedPoints)} pts` : 'No price'}
            {p.requestDate && ` · requested ${formatDate(p.requestDate)}`}
          </small>
        </div>
        <span className={`status s-${p.status}`}>
          {STATUS_LABEL[p.status ?? ''] ?? p.status ?? 'Unknown'}
        </span>
      </div>
      {step >= 0 && !compact && <Steps steps={PURCHASE_STEPS} at={step} label="Request progress" />}
      {extra}
      {(a.blocking || a.warning) && <p className="alert error small">{a.blocking ?? a.warning}</p>}
      {p.reason && <p className="small">Refund reason: {p.reason}</p>}
      {p.notes && !compact && <p className="small muted">{p.notes}</p>}
      <details>
        <summary className="small">History</summary>
        {!isReviewer && <p className="small muted">Request ID {p.id ?? 'unknown'}</p>}
        {p.notes && compact && <p className="small muted">{p.notes}</p>}
        <ol className="timeline">
          {history.map((h) => (
            <li key={h.seq}>
              <span>{h.summary}</span>
              <small className="muted">
                {[h.effectiveDate && formatDate(h.effectiveDate), h.actor].filter(Boolean).join(' · ')}
              </small>
            </li>
          ))}
        </ol>
        {current &&
          (current.name !== p.quotedName ||
            current.cost !== p.quotedPoints ||
            current.availability !== 'Available') && (
            <p className="small muted">
              Now in the catalog: {current.name}, {fmt(current.cost)} pts, {current.availability}.
            </p>
          )}
      </details>
      <div className="row">
        {actions}
        {!actions && canMark && p.status === 'Requested' && (
          <button
            className="btn small"
            disabled={busy}
            onClick={() => run('purchase.cancel', { key: p.key })}
          >
            Cancel request
          </button>
        )}
      </div>
    </li>
  );
}
