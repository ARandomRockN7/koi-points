import { useEffect, useId, useState } from 'react';
import { formatDate } from '../domain/dates';
import {
  conversionLabel,
  conversionReady,
  fmt,
  funding,
  isFreePurchase,
  money,
  percent,
  pointsToCents,
} from '../domain/scoring';
import { CategoryIcon, Icon } from './icons';
import { ItemLookButton, LookFields } from './ItemLook';
import { PURCHASE_STATUSES, type Purchase, type Reward } from '../domain/types';
import { PageAdd } from './Extras';
import { goalView, openOrders } from './presentation';
import { OpenGoalFacts } from './Today';
import { declinePhotos } from './photos';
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
  Steps,
  TabPanel,
  Tabs,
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
  const r = ledger.rewards.get(rewardId);
  const [notes, setNotes] = useState('');
  const [quoted, setQuoted] = useState(r?.cost ?? 0);
  const [reviewPrice, setReviewPrice] = useState(false);
  useEffect(() => {
    if (r && r.cost !== quoted) setReviewPrice(true);
  }, [r, quoted]);
  if (!r)
    return (
      <Empty title="This reward is no longer in the catalog">
        Close this form and choose another reward.
      </Empty>
    );
  if (r.availability !== 'Available')
    return <Empty title="This reward is unavailable">{r.name} cannot be requested right now.</Empty>;
  if (!ledger.wallet.usable)
    return <Empty title="Wallet on hold">A reviewer needs to fix a reward record first.</Empty>;
  const bal = ledger.wallet.available;
  const cost = reviewPrice ? r.cost : quoted;
  const f = funding(cost, bal);
  const after = bal - cost;
  return (
    <CommandForm
      submit="Send request"
      onDone={onDone}
      onSubmit={() => run('purchase.request', { rewardId, notes, expectedCost: quoted })}
    >
      <div className="reward-hero">
        <ItemLookButton
          kind="reward"
          id={r.id}
          name={r.name}
          category={r.category}
          icon={r.icon}
          photo={r.photo}
          large
        />
        <strong>{r.name}</strong>
      </div>
      <dl className="kv">
        <div>
          <dt>Cost</dt>
          <dd>{fmt(cost)}</dd>
        </div>
        <div>
          <dt>You have</dt>
          <dd>{fmt(bal)}</dd>
        </div>
        <div>
          <dt>After approval</dt>
          <dd className={after < 0 ? 'spend' : undefined}>{fmt(after)}</dd>
        </div>
      </dl>
      {reviewPrice && (
        <label className="check alert warn">
          <input
            type="checkbox"
            required
            onChange={(e) => {
              if (e.target.checked) {
                setQuoted(r.cost);
                setReviewPrice(false);
              }
            }}
          />
          <span>The price changed to {fmt(r.cost)} pts. I reviewed the new price. Your note is kept.</span>
        </label>
      )}
      <p className="small muted">
        You can ask now. Points are spent on approval.
        {!f.affordable ? ` You need ${fmt(f.needed)} more points.` : ''}
        {after < 0 ? ` Approval would leave ${fmt(after)}.` : ''}
      </p>
      <Field label="Note (optional)" hint="Up to 300 characters.">
        <input maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
    </CommandForm>
  );
}

function FeaturedGoal() {
  const { ledger, state, canMark, requestReward, openReward, openRewardGroup, user } = useApp();
  const g = goalView({
    data: state.data,
    usable: ledger.wallet.usable,
    available: ledger.wallet.available,
    canMark,
    viewer: user.role === 'viewer',
  });
  const r = g.reward;
  if (!r) return null;
  const f = funding(r.cost, ledger.wallet.available);
  return (
    <section className="featured goal" aria-label="Your goal">
      <div className="reward-hero">
        <ItemLookButton
          kind="reward"
          id={r.id}
          name={r.name}
          category={r.category}
          icon={r.icon}
          photo={r.photo}
          large
        />
        <div>
          <span className="chip gold">★ Your goal</span>
          <h2>{r.name}</h2>
        </div>
      </div>
      <p className="small">{g.guidance}</p>
      {ledger.wallet.usable &&
        (g.orders.length ? (
          <OpenGoalFacts goal={g} />
        ) : (
          r.availability === 'Available' && (
            <>
              <Bar value={f.ratio} label={`${r.name} goal funding`} />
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
                  <dt>After approval</dt>
                  <dd>{fmt(ledger.wallet.available - r.cost)}</dd>
                </div>
              </dl>
            </>
          )
        ))}
      {g.action === 'request' && (
        <button
          aria-label={f.affordable ? `Request ${r.name}` : `Ask early for ${r.name}`}
          className={`btn ${f.affordable ? 'gold' : ''}`}
          onClick={() => requestReward(r.id)}
        >
          {f.affordable ? 'Request' : 'Ask early'}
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
    </section>
  );
}

export function Rewards() {
  const {
    ledger,
    state,
    canMark,
    isReviewer,
    requestReward,
    run,
    busy,
    focusReward,
    openReward,
    openRewardGroup,
    rewardGroup,
    clearRewardTarget,
  } = useApp();
  const [editing, setEditing] = useState<Reward | 'new' | null>(null);
  const [pricing, setPricing] = useState<string | null>(null);
  const proposals = (state.data.rewardProposals ?? []).filter((p) => p.status === 'Open');
  const [menu, setMenu] = useState<Reward | null>(null);
  const [tab, setTab] = useState<'catalog' | 'mine'>(focusReward || rewardGroup ? 'mine' : 'catalog');
  const [cat, setCat] = useSession('reward-cat', '');
  const tabsId = useId();
  const [historyFilter, setHistoryFilter] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!focusReward && !rewardGroup) return;
    setTab('mine');
    setHistoryFilter('');
    setGroup(rewardGroup);
    setFocusedKey(focusReward);
    const frame = requestAnimationFrame(() => {
      const row = focusReward
        ? document.querySelector<HTMLElement>(`[data-testid="purchase-${CSS.escape(focusReward)}"]`)
        : null;
      const target =
        row?.querySelector<HTMLElement>('summary, button, a') ??
        document.querySelector<HTMLElement>(
          '[data-testid="reward-scope"], [aria-label="Filter reward history"]',
        );
      target?.scrollIntoView({ block: 'center' });
      target?.focus({ preventScroll: true });
      clearRewardTarget();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusReward, rewardGroup]);
  const avail = ledger.wallet.available;
  const visible = state.data.rewards.filter((r) => isReviewer || r.availability !== 'Retired');
  const cats = [...new Set(visible.map((r) => r.category || 'General'))].sort();
  const active = cats.includes(cat) ? cat : '';
  const sorted = visible
    .filter((r) => !active || (r.category || 'General') === active)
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
  const affordable = visible.filter((r) => r.availability === 'Available' && r.cost <= avail).length;
  const waiting = state.data.purchases.filter(
    (p) => p.status === 'Requested' || p.status === 'Approved',
  ).length;

  const card = (r: Reward) => {
    const orders = openOrders(state.data.purchases, r.id);
    const f = funding(r.cost, avail);
    const goal = state.data.settings.selectedRewardId === r.id;
    const live = r.availability === 'Available';
    return (
      <li key={r.id} className={`reward ${goal ? 'is-goal' : ''} ${live ? '' : 'off'}`}>
        <ItemLookButton
          kind="reward"
          id={r.id}
          name={r.name}
          category={r.category}
          icon={r.icon}
          photo={r.photo}
        />
        <div className="reward-info">
          <h3>{r.name}</h3>
          <p className="cost">
            {orders.length > 0 ? 'Catalog price · ' : ''}
            {fmt(r.cost)} pts
          </p>
          <div className="reward-top">
            <span className="chip">{r.category || 'General'}</span>
            {goal && <span className="chip gold">★ Goal</span>}
            {!live && <span className="chip alt">{r.availability}</span>}
          </div>
          {r.notes && <p className="small muted">{r.notes}</p>}
        </div>
        {live && ledger.wallet.usable && (
          <div className="reward-fund">
            {!orders.length && !f.affordable && <Bar value={f.ratio} label={`${r.name} funding`} />}
            <p className="small">
              {orders.length > 1
                ? `${orders.length} open requests`
                : orders.length
                  ? orders[0].status === 'Approved'
                    ? 'Approved · to deliver'
                    : 'Waiting for approval'
                  : f.affordable
                    ? 'Ready to request'
                    : `${fmt(f.needed)} pts to go · ${percent(f.ratio)}`}
            </p>
          </div>
        )}
        <div className="row reward-actions">
          {orders.length > 0 && (
            <button
              className="btn small"
              onClick={() => (orders.length > 1 ? openRewardGroup(r.id) : openReward(orders[0].key))}
            >
              {orders.length > 1 ? 'View requests' : 'View request'}
            </button>
          )}
          {canMark && live && (!goal || orders.length > 0) && ledger.wallet.usable && (
            <button
              className={`btn small ${orders.length ? 'ghost' : f.affordable ? 'gold' : ''}`}
              onClick={() => requestReward(r.id)}
              aria-label={orders.length ? `Request another ${r.name}` : `Request ${r.name}`}
            >
              {orders.length ? 'Request another' : 'Request'}
            </button>
          )}
          {canMark && !goal && live && (
            <button
              className="link small set-goal"
              disabled={busy}
              onClick={() => run('goal.select', { rewardId: r.id })}
            >
              Set as goal
            </button>
          )}
          {isReviewer && (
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
          {ledger.wallet.usable && (
            <p className="muted rewards-intro">
              {affordable} {affordable === 1 ? 'reward is' : 'rewards are'} ready to request.
            </p>
          )}
        </div>
        <div className="row">
          {isReviewer && (
            <button className="btn primary" onClick={() => setEditing('new')}>
              + Add reward
            </button>
          )}
          <PageAdd />
        </div>
      </div>
      <Tabs
        id={tabsId}
        label="Rewards"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'catalog', label: 'Catalog' },
          { value: 'mine', label: waiting ? `My rewards (${waiting})` : 'My rewards' },
        ]}
      />
      <TabPanel id={tabsId} value="mine" selected={tab === 'mine'}>
        {group && (
          <button
            data-testid="reward-scope"
            className="btn small"
            onClick={() => {
              setGroup(null);
              setHistoryFilter('');
            }}
          >
            Open requests for {ledger.rewards.get(group)?.name ?? 'this reward'} · Show all
          </button>
        )}
        <PurchaseTimeline
          focus={focusedKey}
          filter={historyFilter}
          group={group}
          onFilter={(v) => {
            setHistoryFilter(v);
            setFocusedKey(null);
          }}
        />
      </TabPanel>
      <TabPanel id={tabsId} value="catalog" selected={tab === 'catalog'}>
        <FreePurchase />
        {proposals.length > 0 && (
          <Panel title={`Reward requests (${proposals.length})`}>
            <ul className="plain divided">
              {proposals.map((p) => (
                <li key={p.id} className="lib-row">
                  <span>
                    <strong>{p.name}</strong>
                    <br />
                    <span className="small muted">
                      {p.requestedBy} · {p.category || 'General'} · price not set
                    </span>
                  </span>
                  {isReviewer && (
                    <button className="btn small primary" onClick={() => setPricing(p.id)}>
                      Set price
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {visible.length === 0 ? (
          <Empty title="No rewards yet">A reviewer can add rewards here.</Empty>
        ) : (
          <>
            <FeaturedGoal />
            <CategoryFilter cats={cats} value={active} onChange={setCat} />
            {groups.map((g) => (
              <section key={g.title} className="stack-sm">
                <h2>{g.title}</h2>
                <ul className="reward-grid">{g.items.map(card)}</ul>
              </section>
            ))}
          </>
        )}
      </TabPanel>
      {menu && (
        <Modal title={menu.name} onClose={() => setMenu(null)}>
          <div className="menu-list">
            <button
              aria-label={`Edit ${menu.name}`}
              onClick={() => {
                setEditing(menu);
                setMenu(null);
              }}
            >
              Edit reward
            </button>
          </div>
        </Modal>
      )}
      {pricing && (
        <Modal title="Set the price" onClose={() => setPricing(null)}>
          <PriceForm id={pricing} onDone={() => setPricing(null)} />
        </Modal>
      )}
      {editing && (
        <Modal
          title={editing === 'new' ? 'Add a reward' : `Edit ${editing.name}`}
          onClose={() => setEditing(null)}
        >
          <RewardForm reward={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </div>
  );
}

function PriceForm({ id, onDone }: { id: string; onDone: () => void }) {
  const { run } = useApp();
  const { v, setV, bind } = useForm({ cost: '' });
  return (
    <CommandForm
      submit="Add to marketplace"
      onDone={onDone}
      onSubmit={() => run('reward.price', { id, cost: num(v.cost) })}
    >
      <Field label="Cost in points" hint="pts">
        <input type="number" min={1} max={1000000} required {...bind('cost')} />
      </Field>
      <Presets values={[50, 100, 250, 500]} current={v.cost} onPick={(cost) => setV({ cost })} />
    </CommandForm>
  );
}

function FreePurchase() {
  const { state, ledger, isReviewer, canMark, user } = useApp();
  const settings = state.data.settings;
  const ready = conversionReady(settings);
  const avail = ledger.wallet.available;
  const worth = ready
    ? pointsToCents(Math.max(avail, 0), settings.conversionPoints, settings.conversionCents)
    : 0;
  return (
    <section className="featured free-purchase" aria-label="Free purchase">
      <div>
        <span className="chip gold">Free purchase</span>
        <h2>Spend points at the current rate</h2>
      </div>
      {ready ? (
        <p className="conversion-rate" data-testid="conversion-rate">
          {conversionLabel(settings.conversionPoints, settings.conversionCents)}
        </p>
      ) : (
        <p className="muted">A reviewer sets how many points equal a dollar amount.</p>
      )}
      {ready && ledger.wallet.usable && (
        <p className="small">
          {fmt(avail)} available points are worth {money(worth)} at this rate.
        </p>
      )}
      {isReviewer && <ConversionForm />}
      {user.role === 'learner' && canMark && ready && ledger.wallet.usable && <SpendForm />}
      {user.role === 'learner' && !ready && (
        <p className="small muted">Ask a reviewer to set the conversion before you spend points.</p>
      )}
      {user.role === 'viewer' && ready && (
        <p className="small muted">Viewer accounts can see the conversion. They cannot spend points.</p>
      )}
    </section>
  );
}

function ConversionForm() {
  const { state, run } = useApp();
  const s = state.data.settings;
  const { v, bind } = useForm({
    points: s.conversionPoints != null ? String(s.conversionPoints) : '1000',
    dollars: s.conversionCents != null ? (s.conversionCents / 100).toFixed(2) : '10.00',
  });
  return (
    <CommandForm
      submit="Save conversion"
      onSubmit={() => run('conversion.set', { points: num(v.points), dollars: num(v.dollars) })}
    >
      <p className="small muted">
        A lower point amount makes each point worth more. A higher amount makes each point worth less.
      </p>
      <div className="grid2">
        <Field label="Points" hint="pts">
          <input type="number" min={1} max={1000000} required {...bind('points')} />
        </Field>
        <Field label="Dollars" hint="USD">
          <input type="number" min={0.01} max={100000} step={0.01} required {...bind('dollars')} />
        </Field>
      </div>
    </CommandForm>
  );
}

function SpendForm() {
  const { state, ledger, run } = useApp();
  const s = state.data.settings;
  const [points, setPoints] = useState('');
  const spend = num(points);
  const cents =
    conversionReady(s) && Number.isInteger(spend) && spend > 0
      ? pointsToCents(spend, s.conversionPoints, s.conversionCents)
      : 0;
  const avail = ledger.wallet.available;
  return (
    <CommandForm
      submit="Spend points"
      onSubmit={() =>
        run('purchase.free', {
          points: spend,
          expectedPoints: s.conversionPoints,
          expectedCents: s.conversionCents,
        })
      }
    >
      <p className="small muted">Points are spent now. A reviewer does not need to approve this purchase.</p>
      <Field label="Points to spend" hint="pts">
        <input
          type="number"
          min={1}
          max={Math.max(avail, 1)}
          required
          value={points}
          onChange={(e) => setPoints(e.target.value)}
        />
      </Field>
      {cents > 0 && (
        <p className="small" data-testid="spend-preview">
          {fmt(spend)} points = {money(cents)}
          {spend > avail
            ? ` You have ${fmt(avail)} points.`
            : ` After this, ${fmt(avail - spend)} points remain.`}
        </p>
      )}
    </CommandForm>
  );
}

export function RewardProposalForm({ onDone }: { onDone: () => void }) {
  const { run } = useApp();
  const { v, bind } = useForm({ name: '', category: '', notes: '' });
  return (
    <CommandForm submit="Send request" onDone={onDone} onSubmit={() => run('reward.propose', v)}>
      <p className="small muted">
        Ask for a new reward. An observer sets the price before it goes on the marketplace.
      </p>
      <Field label="Reward name">
        <input required maxLength={120} {...bind('name')} />
      </Field>
      <Field label="Category">
        <input maxLength={60} {...bind('category')} />
      </Field>
      <Field label="Note">
        <input maxLength={300} {...bind('notes')} />
      </Field>
    </CommandForm>
  );
}

export function RewardForm({ reward, onDone }: { reward?: Reward; onDone: () => void }) {
  const { run } = useApp();
  const { v, setV, bind } = useForm({
    name: reward?.name ?? '',
    category: reward?.category ?? '',
    cost: reward ? String(reward.cost) : '',
    notes: reward?.notes ?? '',
  });
  const [avail, setAvail] = useState(reward?.availability ?? 'Available');
  const [look, setLook] = useState({ icon: reward?.icon ?? null, photo: reward?.photo ?? null });
  return (
    <div className="stack">
      <CommandForm
        submit="Save reward"
        onDone={onDone}
        onSubmit={() =>
          run('reward.save', { id: reward?.id, ...v, cost: num(v.cost), icon: look.icon, photo: look.photo })
        }
      >
        <LookFields category={v.category} icon={look.icon} photo={look.photo} onChange={setLook} />
        <Field label="Name">
          <input required maxLength={120} {...bind('name')} />
        </Field>
        <Field label="Cost in points" hint="pts">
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
          <p className="small muted">Existing requests keep the name and price they were requested with.</p>
        )}
      </CommandForm>
      {reward && reward.availability !== 'Retired' && (
        <div className="reward-availability">
          <CommandForm
            submit="Update availability"
            onDone={onDone}
            confirm={`Set this reward to ${avail}.`}
            onSubmit={() =>
              run('reward.availability', { id: reward.id, availability: avail, confirmed: true })
            }
          >
            <Field label="Availability" hint="Retiring is permanent.">
              <select value={avail} onChange={(e) => setAvail(e.target.value as any)}>
                <option>Available</option>
                <option>Paused</option>
                <option>Retired</option>
              </select>
            </Field>
          </CommandForm>
        </div>
      )}
    </div>
  );
}

export function PurchaseTimeline({
  group,
  focus,
  filter,
  onFilter,
}: {
  group?: string | null;
  focus?: string | null;
  filter: string;
  onFilter: (v: string) => void;
}) {
  const { state } = useApp();
  useEffect(() => {
    if (!focus) return;
    const el = document.querySelector<HTMLElement>(`[data-testid="purchase-${CSS.escape(focus)}"]`);
    el?.scrollIntoView({ block: 'center' });
    const d = el?.querySelector('details');
    if (d) d.open = true;
  }, [focus]);
  const list = [...state.data.purchases]
    .filter((p) => !group || (p.rewardId === group && (p.status === 'Approved' || p.status === 'Requested')))
    .filter((p) => !filter || p.status === filter)
    .sort((a, b) => (b.requestDate ?? '').localeCompare(a.requestDate ?? '') || b.key.localeCompare(a.key));
  return (
    <Panel
      title="Reward history"
      action={
        <select aria-label="Filter reward history" value={filter} onChange={(e) => onFilter(e.target.value)}>
          <option value="">All</option>
          {PURCHASE_STATUSES.filter((s) => !group || s === 'Requested' || s === 'Approved').map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      }
    >
      {list.length === 0 ? (
        <Empty title="No reward requests here">
          Requests, deliveries and refunds will appear in this list.
        </Empty>
      ) : (
        <ul className="plain divided">
          {list.map((p) => (
            <PurchaseItem key={p.key} p={p} focused={p.key === focus} />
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
}: {
  p: Purchase;
  actions?: React.ReactNode;
  focused?: boolean;
  extra?: React.ReactNode;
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
            {isFreePurchase(p) && p.quotedCents != null ? ` · ${money(p.quotedCents)}` : ''}
            {p.requestDate && ` · ${isFreePurchase(p) ? 'spent' : 'requested'} ${formatDate(p.requestDate)}`}
          </small>
        </div>
        <span className={`status s-${p.status}`}>
          {p.declineReason
            ? 'Declined'
            : isFreePurchase(p) && p.status === 'Fulfilled'
              ? 'Spent'
              : (STATUS_LABEL[p.status ?? ''] ?? p.status ?? 'Unknown')}
        </span>
      </div>
      {step >= 0 && !isFreePurchase(p) && <Steps steps={PURCHASE_STEPS} at={step} label="Request progress" />}
      {extra}
      {(a.blocking || a.warning) && <p className="alert error small">{a.blocking ?? a.warning}</p>}
      {p.reason && <p className="small">Refund reason: {p.reason}</p>}
      {p.declineReason && (
        <div className="decline-note">
          <p className="small">
            <strong>Why this is not allowed:</strong> {p.declineReason}
          </p>
          {declinePhotos(p.declineMedia).length > 0 && (
            <ul className="decline-photos">
              {declinePhotos(p.declineMedia).map((src, i) => (
                <li key={`${p.key}-photo-${i}`}>
                  <img
                    src={src}
                    alt={`Photo explaining why ${p.quotedName ?? 'this request'} is not allowed`}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {p.notes && <p className="small muted">{p.notes}</p>}
      <details>
        <summary className="small">History</summary>
        {!isReviewer && <p className="small muted">Request ID {p.id ?? 'unknown'}</p>}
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
