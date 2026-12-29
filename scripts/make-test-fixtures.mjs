// Synthetic family and practice records for tests. These are not Khoi's real history.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
mkdirSync(root, { recursive: true });

const habits = [
  ['G001', 'Reading', 'Reading', 10, '2026-08-20'],
  ['G002', 'Math practice', 'Math', 10, '2026-08-20'],
  ['G003', 'Coding practice', 'Coding', 10, '2026-08-20'],
  ['G004', 'Design / create', 'Design', 10, '2026-08-20'],
  ['G005', 'Homework / study block', 'School', 10, '2026-08-20'],
  ['G006', 'Active movement', 'Health', 8, '2026-08-20'],
  ['G007', 'Help at home', 'Life Skills', 10, '2026-08-20'],
  ['G008', 'Tidy and prepare', 'Life Skills', 10, '2026-08-20'],
];

const rewards = [
  ['R001', 'Choose a shared activity', 'Experience', 75, 'Available'],
  ['R002', 'Movie night', 'Privilege', 40, 'Available'],
  ['R003', 'Choose dessert', 'Choice', 75, 'Available'],
  ['R004', 'Small agreed treat or item', 'Item', 30, 'Available'],
  ['R005', 'Bigger agreed reward', 'Milestone', 200, 'Available'],
  ['R006', 'Extra 30 minutes of agreed gamescreen time', 'Privilege', 25, 'Available'],
];

const dates = [];
for (
  let d = new Date('2026-09-01T00:00:00Z');
  d <= new Date('2026-12-01T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1)
)
  dates.push(d.toISOString().slice(0, 10));
const scheduleDates = [];
for (
  let d = new Date('2026-08-20T00:00:00Z');
  d <= new Date('2031-12-31T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1)
)
  scheduleDates.push(d.toISOString().slice(0, 10));

const habitRows = (extra = []) =>
  [...habits, ...extra].map(([id, name, category, points, startDate]) => ({
    id,
    name,
    category,
    type: 'Habit',
    definition: name,
    startDate,
    endDate: null,
    points,
    notes: null,
  }));

const rewardRows = () =>
  rewards.map(([id, name, category, cost, availability]) => ({
    id,
    name,
    category,
    cost,
    availability,
    notes: null,
  }));

const personal = {
  schemaVersion: 1,
  profile: 'personal',
  selectedRewardId: null,
  perfectDayRates: [{ startDate: '2026-08-20', points: 10 }],
  habits: habitRows(),
  rewards: rewardRows(),
  checkins: [],
  bonusTasks: [],
  purchases: [],
};

const practiceHabits = habitRows([['G009', 'Instrument practice', 'Music', 12, '2026-11-15']]);
const checkins = [];
for (const date of dates) {
  for (const [id, , , points, start] of habits) {
    if (date < start) continue;
    const missed =
      date === '2026-09-17' && id === 'G001' ? false : Number(date.slice(-2)) % 7 === 0 && id === 'G008';
    checkins.push({
      date,
      habitId: id,
      dayId: null,
      entryId: null,
      status: missed ? 'Missed' : 'Done',
      capturedPoints: missed ? null : points,
      notes: null,
    });
  }
  if (date >= '2026-11-15') {
    checkins.push({
      date,
      habitId: 'G009',
      dayId: null,
      entryId: null,
      status: 'Done',
      capturedPoints: 12,
      notes: null,
    });
  }
}

const practice = {
  schemaVersion: 1,
  profile: 'practice',
  selectedRewardId: 'R001',
  perfectDayRates: [{ startDate: '2026-09-01', points: 10 }],
  habits: practiceHabits,
  rewards: rewardRows(),
  checkins,
  bonusTasks: [
    {
      id: 'T001',
      date: '2026-09-10',
      name: 'Help with dishes',
      category: 'Life Skills',
      definition: '',
      points: 20,
      status: 'Approved',
      approvedBy: 'Reviewer',
      notes: null,
    },
    {
      id: 'T002',
      date: '2026-10-12',
      name: 'Fold laundry',
      category: 'Life Skills',
      definition: '',
      points: 35,
      status: 'Approved',
      approvedBy: 'Reviewer',
      notes: null,
    },
    {
      id: 'T003',
      date: '2026-11-08',
      name: 'Water plants',
      category: 'Life Skills',
      definition: '',
      points: 25,
      status: 'Approved',
      approvedBy: 'Reviewer',
      notes: null,
    },
    {
      id: 'T004',
      date: '2026-12-03',
      name: 'Tidy desk',
      category: 'Life Skills',
      definition: '',
      points: 15,
      status: 'Done',
      approvedBy: null,
      notes: null,
    },
  ],
  purchases: [
    {
      id: 'X001',
      requestDate: '2026-09-17',
      rewardId: 'R001',
      quotedName: 'Choose a shared activity',
      quotedPoints: 75,
      status: 'Fulfilled',
      approvedBy: 'Reviewer',
      approvalDate: '2026-09-17',
      fulfilledDate: '2026-09-18',
      refundDate: null,
      requestedBy: 'Khoi',
      reason: null,
      notes: null,
      refundedBy: null,
    },
    {
      id: 'X002',
      requestDate: '2026-10-20',
      rewardId: 'R002',
      quotedName: 'Movie night',
      quotedPoints: 100,
      status: 'Refunded',
      approvedBy: 'Reviewer',
      approvalDate: '2026-10-20',
      fulfilledDate: '2026-10-21',
      refundDate: '2026-10-26',
      requestedBy: 'Khoi',
      reason: 'Returned',
      notes: null,
      refundedBy: 'Reviewer',
    },
    {
      id: 'X003',
      requestDate: '2026-11-12',
      rewardId: 'R005',
      quotedName: 'Bigger agreed reward',
      quotedPoints: 150,
      status: 'Fulfilled',
      approvedBy: 'Reviewer',
      approvalDate: '2026-11-12',
      fulfilledDate: '2026-11-13',
      refundDate: null,
      requestedBy: 'Khoi',
      reason: null,
      notes: null,
      refundedBy: null,
    },
    {
      id: 'X004',
      requestDate: '2026-12-01',
      rewardId: 'R005',
      quotedName: 'Choose a shared activity',
      quotedPoints: 200,
      status: 'Requested',
      approvedBy: null,
      approvalDate: null,
      fulfilledDate: null,
      refundDate: null,
      requestedBy: 'Khoi',
      reason: null,
      notes: null,
      refundedBy: null,
    },
  ],
};

const lines = ['entryId,date,habitId,capturedPoints'];
const slotIds = new Map();
let n = 1;
for (const date of scheduleDates) {
  for (const [id, , , points] of habits) {
    const entryId = `L${String(n).padStart(5, '0')}`;
    slotIds.set(`${date}|${id}`, entryId);
    lines.push(`${entryId},${date},${id},${points}`);
    n += 1;
  }
}
for (const c of checkins) c.entryId = slotIds.get(`${c.date}|${c.habitId}`) ?? null;

writeFileSync(join(root, 'personal.json'), JSON.stringify(personal, null, 2));
writeFileSync(join(root, 'practice.json'), JSON.stringify(practice, null, 2));
writeFileSync(join(root, 'starter-schedule.csv'), lines.join('\n') + '\n');
console.log(
  `Wrote fixtures with ${checkins.length} practice check-ins and ${lines.length - 1} schedule rows`,
);
