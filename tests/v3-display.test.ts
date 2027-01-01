import { expect, it } from 'vitest';
import { Ledger } from '../src/domain/scoring';
import type { Purchase, WorkspaceData } from '../src/domain/types';
import { goalView, reviewQueue } from '../src/client/presentation';

const today = '2026-12-30';
function sample(): WorkspaceData {
  return {
    settings: {
      profile: 'personal',
      timeZone: 'America/Los_Angeles',
      selectedRewardId: 'R1',
      learnerName: 'Demo',
      weekStart: 0,
      initialized: true,
      openingDate: null,
      revision: 1,
      conversionPoints: null,
      conversionCents: null,
    },
    habits: [],
    checkins: [],
    days: [],
    perfectRates: [],
    legacyOverrides: [],
    legacyNotes: [],
    learners: [],
    rewards: [
      { id: 'R1', name: 'Movie night', cost: 50, availability: 'Available', category: 'Home', notes: null },
    ],
    purchases: [],
    rewardProposals: [],
    projects: [],
    bonusTasks: [
      {
        id: 'T1',
        date: today,
        name: 'Sort books',
        points: 75,
        category: 'Home',
        definition: '',
        status: 'Approved',
        approvedBy: 'Reviewer',
        notes: null,
        person: 'Demo',
      },
    ],
  };
}
function approved(): Purchase {
  return {
    id: 'P1',
    key: 'P1',
    rewardId: 'R1',
    requestDate: today,
    quotedName: 'Movie night',
    quotedPoints: 50,
    requestedBy: 'Demo',
    status: 'Approved',
    approvalDate: today,
    approvedBy: 'Reviewer',
    fulfilledDate: null,
    refundDate: null,
    refundedBy: null,
    reason: null,
    notes: null,
    cancelledDate: null,
    declineReason: null,
    declineMedia: null,
  };
}

it('keeps task-only points even when the activity calendar has no marks', () => {
  const data = sample();
  data.bonusTasks[0]!.points = 8;
  const day = new Ledger(data, today).day(today);
  expect(day.recorded).toBe(false);
  expect(day.earned).toBe(8);
  expect(day.perfect).toBe(false);
});

it('has already charged an approved reward when the goal is shown', () => {
  const data = sample();
  expect(new Ledger(data, today).wallet.available).toBe(75);
  data.purchases.push(approved());
  const ledger = new Ledger(data, today);
  const view = goalView({
    data,
    usable: ledger.wallet.usable,
    available: ledger.wallet.available,
    canMark: true,
    viewer: false,
  });
  expect(view.kind).toBe('approved');
  expect(view.action).toBe('order');
  expect(view.available).toBe(25);
  expect(ledger.wallet.debits).toBe(50);
  expect(reviewQueue(data, ledger.assessments, []).count).toBe(0);
});

it('keeps the agreed price at delivery and returns it once on refund', () => {
  const data = sample();
  data.rewards[0]!.cost = 65;
  const order = approved();
  data.purchases.push(order);
  order.status = 'Fulfilled';
  order.fulfilledDate = today;
  expect(new Ledger(data, today).wallet.available).toBe(25);
  order.status = 'Refunded';
  order.refundDate = today;
  order.refundedBy = 'Reviewer';
  order.reason = 'Returned';
  expect(new Ledger(data, today).wallet.available).toBe(75);
});
it('does not offer a projected second charge to a viewer on an approved order', () => {
  const data = sample();
  data.purchases.push(approved());
  data.rewards[0]!.cost = 65;
  const ledger = new Ledger(data, today);
  const view = goalView({
    data,
    usable: true,
    available: ledger.wallet.available,
    canMark: false,
    viewer: true,
  });
  expect(view.kind).toBe('approved');
  expect(view.action).toBe('order');
  expect(view.orders[0].quotedPoints).toBe(50);
  expect(view.available).toBe(25);
});

it('keeps open receipts accessible after a goal is paused', () => {
  const data = sample();
  data.rewards[0]!.availability = 'Paused';
  data.purchases.push(approved());
  const view = goalView({ data, usable: true, available: 25, canMark: true, viewer: false });
  expect(view.action).toBe('order');
  expect(view.guidance).toBe('Approved · to deliver');
});

it('labels mixed outstanding requests without charging them again', () => {
  const data = sample();
  data.purchases.push(approved(), {
    ...approved(),
    id: 'P2',
    key: 'P2',
    status: 'Requested',
    approvalDate: null,
    approvedBy: null,
  });
  const view = goalView({ data, usable: true, available: 25, canMark: false, viewer: true });
  expect(view.action).toBe('orders');
  expect(view.guidance).toBe('1 waiting for approval · 1 to deliver');
  expect(new Ledger(data, today).wallet.available).toBe(25);
});

it('gives a held wallet precedence over open-order facts', () => {
  const data = sample();
  data.purchases.push(approved());
  const view = goalView({ data, usable: false, available: 25, canMark: false, viewer: true });
  expect(view.kind).toBe('held');
  expect(view.action).toBe('none');
});
