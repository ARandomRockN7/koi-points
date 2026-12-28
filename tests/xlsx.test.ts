import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { normalizeSnapshot } from '../src/server/snapshot';
import { colName, readV6Workbook } from '../src/shared/xlsx';
import { hasWorkbooks, rawSnapshot, workbookPath } from './helpers';

const strip = (list: any[]) => list.map(({ sourceCell: _s, ...r }) => r);

describe.skipIf(!hasWorkbooks)('V6 workbooks', () => {
  for (const p of ['practice', 'personal'] as const)
    it(`matches the ${p} snapshot`, () => {
      const snap = rawSnapshot(p);
      const x = readV6Workbook(readFileSync(workbookPath(snap.sourceFile)), snap.sourceFile);
      expect(x.rejected).toEqual([]);
      expect(x.snapshot.profile).toBe(p);
      for (const k of [
        'habits',
        'rewards',
        'checkins',
        'bonusTasks',
        'purchases',
        'perfectDayRates',
      ] as const)
        expect(strip((x.snapshot as any)[k])).toEqual(strip(snap[k]));
      expect(x.snapshot.selectedRewardId).toBe('R001');
      expect(x.legacy).toHaveLength(13260);
    });
});

type Cells = Record<string, string | number | { f: string }>;
function workbook(sheets: Record<string, Cells>, tables: [string, string][], date1904 = false) {
  const files: Record<string, Uint8Array> = {};
  const names = Object.keys(sheets);
  const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  files['xl/workbook.xml'] = strToU8(
    `<workbook><workbookPr${date1904 ? ' date1904="1"' : ''}/><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" r:id="r${i}"/>`).join('')}</sheets></workbook>`,
  );
  files['xl/_rels/workbook.xml.rels'] = strToU8(
    `<Relationships>${names.map((_, i) => `<Relationship Id="r${i}" Target="worksheets/s${i}.xml"/>`).join('')}</Relationships>`,
  );
  names.forEach((n, i) => {
    const cells = Object.entries(sheets[n]).map(([ref, v]) =>
      typeof v === 'number'
        ? `<c r="${ref}"><v>${v}</v></c>`
        : typeof v === 'string'
          ? `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`
          : `<c r="${ref}"><f>${v.f}</f><v>5</v></c>`,
    );
    files[`xl/worksheets/s${i}.xml`] = strToU8(
      `<worksheet><sheetData><row>${cells.join('')}</row></sheetData></worksheet>`,
    );
  });
  tables.forEach(
    ([n, ref], i) => (files[`xl/tables/t${i}.xml`] = strToU8(`<table name="${n}" ref="${ref}"></table>`)),
  );
  return zipSync(files);
}

function table(headers: string[], rows: (Cells[string] | null)[][]): Cells {
  const c: Cells = {};
  [headers, ...rows].forEach((r, i) => r.forEach((v, j) => v !== null && (c[colName(j + 1) + (i + 1)] = v)));
  return c;
}

function synthetic(purchases: (Cells[string] | null)[][] = []) {
  const d = 46341; // 2026-11-15
  const sheets: Record<string, Cells> = {
    Dashboard: { L15: 'R001' },
    'Goals & Points': table(
      ['Goal ID', 'Goal', 'Category', 'Type', 'What counts', 'Points', 'Start Date', 'End Date', 'Notes'],
      [
        ['G010', 'Second', 'Art', 'Habit', 'x', 7, d, null, null],
        ['G009', 'First', 'Art', 'Habit', 'x', 12, d, null, null],
        ['G001', 'Reading', 'Reading', 'Habit', 'x', 10, d, null, null],
        ['G011', 'Formula', 'Art', 'Habit', 'x', { f: '1+4' }, d, null, null],
      ],
    ),
    'Rewards Catalog': table(
      ['Reward ID', 'Reward', 'Category', 'Cost', 'Availability', 'Notes'],
      [['R001', 'Treat', 'C', 50, 'Available', null]],
    ),
    'Bonus Tasks': table(
      [
        'Task ID',
        'Date',
        'One-Off Task',
        'Category',
        'What counts',
        'Points',
        'Status',
        'Approved By',
        'Notes',
      ],
      [],
    ),
    Redemptions: table(
      [
        'Purchase ID',
        'Request Date',
        'Reward ID',
        'Quoted Reward',
        'Points Charged',
        'Status',
        'Approved By',
        'Approval Date',
        'Fulfilled Date',
        'Refund Date',
        'Requested By',
        'Reason',
        'Notes',
        'Refunded By',
      ],
      purchases,
    ),
    'Daily Check-In': table(
      ['Entry ID', 'Date', 'Goal ID', 'Status', 'Points captured', 'Notes'],
      [
        ['L00001', d, 'G001', 'Done', 11, '<b>hi</b>'],
        ['L00002', d + 1, 'G001', null, 10, 'note on blank'],
        ['L00003', d + 2, 'G777', 'Done', 10, null],
      ],
    ),
    'Day Log': table(
      ['Day ID', 'Date', 'Bonus Rate'],
      [
        ['D20261115', d, 10],
        ['D20261116', d + 1, 0],
      ],
    ),
    'Added Habits': {
      A8: 'Goal ID',
      B8: 'G009',
      C8: 'G010',
      A9: 'Check-in date',
      A10: d,
      B10: 'Done +15',
      C10: 'Missed',
      A11: d + 1,
      B11: 'Maybe',
    },
  };
  const tables: [string, string][] = [
    ['GoalsTableV2', 'A1:I5'],
    ['RewardsTableV2', 'A1:F2'],
    ['BonusTasksTableV2', 'A1:I2'],
    ['RedemptionsTableV2', 'A1:N2'],
    ['HabitsTableV4', 'A1:F4'],
    ['DaysTableV4', 'A1:C3'],
  ];
  return workbook(sheets, tables);
}

describe('xlsx edge cases', () => {
  it('reads both layouts by ID and rejects bad rows', () => {
    const x = readV6Workbook(synthetic(), 'x.xlsx');
    const n = normalizeSnapshot(x.snapshot, {
      today: '2026-12-01',
      sourceName: 'x',
      sourceHash: 'h',
      legacy: x.legacy,
      rejected: x.rejected,
    });
    const by = (id: string) => n.checkins.find((c) => c.habitId === id)!;
    expect(by('G001')).toMatchObject({ capturedPoints: 11, notes: '<b>hi</b>', entryId: 'L00001' });
    expect(by('G009')).toMatchObject({ status: 'Done', capturedPoints: 15 });
    expect(by('G010')).toMatchObject({ status: 'Missed', capturedPoints: null });
    expect(n.checkins).toHaveLength(3);
    expect(n.legacy.find((l) => l.entryId === 'L00002')!.notes).toBe('note on blank');
    expect(n.perfectRates).toEqual([
      { startDate: '2026-11-15', points: 10 },
      { startDate: '2026-11-16', points: 0 },
    ]);
    expect(n.rejected.map((r) => r.reason)).toEqual(
      expect.arrayContaining(['Input "Points" is a formula', 'Unknown outcome', 'Unknown habit ID']),
    );
  });

  it('marks formula purchases unreadable and detects practice file names', () => {
    const x = readV6Workbook(
      synthetic([['X001', 46341, 'R001', 'Treat', { f: '1+1' }, 'Approved']]),
      'my-practice.xlsx',
    );
    expect(x.snapshot.profile).toBe('practice');
    expect(x.snapshot.purchases[0]).toMatchObject({ status: 'Unreadable' });
    expect(x.snapshot.purchases[0].approvedBy ?? null).toBeNull();
  });

  it('rejects unsupported workbooks', () => {
    expect(() => readV6Workbook(workbook({ Sheet1: { A1: 1 } }, []), 'old.xlsx')).toThrow(
      /Unsupported workbook version/,
    );
    expect(() => readV6Workbook(strToU8('nope'), 'bad.xlsx')).toThrow(/could not be read/);
  });
});
