// Pure view selectors. Keep scoring, authorization and all mutations in the app.
import { funding, fmt, goalReward } from '../domain/scoring';
import type { Availability, BonusTask, Purchase, Reward, WorkspaceData } from '../domain/types';

type Assessment = { blocking: string | null; warning: string | null };

export function reviewQueue<
  P extends { key: string; status: string | null },
  T extends { status: string },
  I,
>(
  data: { purchases: readonly P[]; bonusTasks: readonly T[] },
  assessments: ReadonlyMap<string, Assessment>,
  issues: readonly I[],
) {
  const repairs: P[] = [];
  const requests: P[] = [];
  for (const p of data.purchases) {
    const a = assessments.get(p.key);
    if (a?.blocking || a?.warning) repairs.push(p);
    else if (p.status === 'Requested') requests.push(p);
  }
  const tasks = data.bonusTasks.filter((t) => t.status === 'Done');
  const count = repairs.length + issues.length + requests.length + tasks.length;
  return { repairs, issues, requests, tasks, count };
}

type Order = { key: string; status: string | null; rewardId: string | null; requestDate: string | null };

// Use the stored key, never a name or catalog price, to open history.
export function openOrders<P extends Order>(orders: readonly P[], rewardId: string) {
  return orders
    .filter((p) => p.rewardId === rewardId && (p.status === 'Requested' || p.status === 'Approved'))
    .sort((a, b) => (b.requestDate ?? '').localeCompare(a.requestDate ?? '') || b.key.localeCompare(a.key));
}

type Day = {
  eligible: number;
  done: number;
  missed: number;
  perfect: boolean;
  perfectRate: number;
  perfectBonus: number;
};

export function dayHint(day: Day, future: boolean) {
  const left = Math.max(0, day.eligible - day.done - day.missed);
  const points = (n: number) => n.toLocaleString('en-US');
  if (future) return 'Planning only. Check-ins open on this day.';
  if (!day.eligible) return 'Nothing scheduled for this day.';
  if (day.perfect)
    return day.perfectBonus
      ? `Perfect day! +${points(day.perfectBonus)} bonus included.`
      : 'Perfect day! All habits done.';
  if (day.missed) return `${left ? left + ' still to mark' : 'All marked'} · ${day.missed} missed`;
  if (!left) return 'All marked.';
  return (
    `${left} still to mark` + (day.perfectRate ? ` · +${points(day.perfectRate)} for a perfect day` : '')
  );
}

export type GoalKind =
  'none' | 'short' | 'funded' | 'pending' | 'approved' | 'unavailable' | 'held' | 'viewer';

export interface GoalView {
  kind: GoalKind;
  reward: Reward | undefined;
  orders: Purchase[];
  needed: number;
  cost: number;
  available: number;
  projected: number;
  guidance: string;
  action: 'catalog' | 'request' | 'order' | 'orders' | 'none';
}

export function goalView(opts: {
  data: WorkspaceData;
  usable: boolean;
  available: number;
  canMark: boolean;
  viewer: boolean;
}): GoalView {
  const reward = goalReward(opts.data);
  const orders = reward ? openOrders(opts.data.purchases, reward.id) : [];
  const cost = reward?.cost ?? 0;
  const f = funding(cost || 1, opts.available);
  const base = {
    reward,
    orders,
    needed: reward ? f.needed : 0,
    cost,
    available: opts.available,
    projected: opts.available - cost,
  };
  if (!opts.usable)
    return {
      ...base,
      kind: 'held',
      guidance: 'Wallet on hold',
      action: 'none',
    };
  if (!reward)
    return {
      ...base,
      kind: 'none',
      guidance: opts.viewer ? 'Browse rewards' : 'Choose a reward to save for',
      action: 'catalog',
    };
  if (orders.length) {
    const approved = orders.filter((o) => o.status === 'Approved').length;
    return {
      ...base,
      kind: approved === orders.length ? 'approved' : 'pending',
      guidance:
        orders.length > 1
          ? `${orders.length - approved} waiting for approval · ${approved} to deliver`
          : approved
            ? 'Approved · to deliver'
            : 'Waiting for approval',
      action: orders.length === 1 ? 'order' : 'orders',
    };
  }
  if (opts.viewer)
    return {
      ...base,
      kind: 'viewer',
      guidance:
        reward.availability !== 'Available'
          ? 'Unavailable'
          : f.affordable
            ? 'Ready to request'
            : `${fmt(f.needed)} pts to go`,
      action: 'catalog',
    };
  if (reward.availability !== 'Available')
    return {
      ...base,
      kind: 'unavailable',
      guidance: reward.availability === 'Retired' ? 'Choose a new goal' : 'Unavailable',
      action: 'catalog',
    };
  if (f.affordable)
    return {
      ...base,
      kind: 'funded',
      guidance: 'Ready to request',
      action: opts.canMark ? 'request' : 'none',
    };
  return {
    ...base,
    kind: 'short',
    guidance: `${reward.name} · ${fmt(f.needed)} pts to go`,
    action: opts.canMark ? 'request' : 'none',
  };
}

export function dayActivityLabel(
  day: {
    eligible: number;
    done: number;
    recorded: boolean;
    perfect: boolean;
    taskPoints: number;
    earned: number;
  },
  future: boolean,
) {
  if (!day.eligible && day.taskPoints) return `No habit marks · +${fmt(day.taskPoints)} task points`;
  if (!day.eligible) return future ? 'No habits planned' : 'No habits';
  if (future) return 'Upcoming';
  if (day.recorded) return `${day.done} of ${day.eligible} done${day.perfect ? ', perfect day' : ''}`;
  if (day.taskPoints) return `No habit marks · +${fmt(day.taskPoints)} task points`;
  return 'Not tracked';
}

export function rewardActionLabel(availability: Availability, orders: Purchase[], needed: number) {
  if (availability !== 'Available') return availability;
  if (orders.length === 1)
    return orders[0].status === 'Approved' ? 'Approved · to deliver' : 'Waiting for approval';
  if (orders.length > 1) return `${orders.length} open requests`;
  return needed ? `${fmt(needed)} pts to go` : 'Ready to request';
}
