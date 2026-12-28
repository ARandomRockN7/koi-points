import { unzipSync, strFromU8 } from 'fflate';
import { dayKey, excelSerialToDate, isIsoDate } from '../domain/dates';
import { DomainError, inRange, LIMITS, type LegacySlot, type Profile } from '../domain/types';
import type { RawSnapshot, Rejected } from './import-types';

export const MAX_XLSX_BYTES = 25 * 1024 * 1024;
const MAX_UNZIPPED = 200 * 1024 * 1024;

type Cell = { v: string | number | boolean | null; formula: boolean };
type Sheet = Map<number, Map<number, Cell>>;

function decode(s: string) {
  return s
    .replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n <= 0x10ffff ? String.fromCodePoint(n) : '';
      }
      return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[e];
    })
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function attr(tag: string, name: string) {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag);
  return m ? decode(m[1]) : undefined;
}

function textOf(xml: string) {
  let out = '';
  const clean = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  for (const m of clean.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += decode(m[1]);
  return out;
}

export function colIndex(letters: string) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}
export function colName(n: number) {
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function parseSheet(xml: string, strings: string[], maxCol = 200): Sheet {
  const sheet: Sheet = new Map();
  const re = /<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const body = m[2];
    if (!body) continue;
    const ref = /(?:^|\s)r="([A-Z]+)(\d+)"/.exec(m[1]);
    if (!ref) continue;
    const col = colIndex(ref[1]);
    if (col > maxCol) continue;
    const row = Number(ref[2]);
    const t = /(?:^|\s)t="([^"]+)"/.exec(m[1])?.[1];
    const formula = /<f[\s>/]/.test(body);
    const vm = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body);
    let v: Cell['v'] = null;
    if (t === 'inlineStr') v = textOf(body);
    else if (vm) {
      const raw = decode(vm[1]);
      if (t === 's') v = strings[Number(raw)] ?? null;
      else if (t === 'str' || t === 'e' || t === 'd') v = raw;
      else if (t === 'b') v = raw === '1';
      else v = raw === '' ? null : Number(raw);
    }
    if (v === '') v = null;
    if (v === null && !formula) continue;
    let r = sheet.get(row);
    if (!r) sheet.set(row, (r = new Map()));
    r.set(col, { v, formula });
  }
  return sheet;
}

const TABLES = {
  habits: {
    sheet: 'Goals & Points',
    table: 'GoalsTableV2',
    cols: ['Goal ID', 'Goal', 'Category', 'Type', 'What counts', 'Points', 'Start Date', 'End Date', 'Notes'],
  },
  rewards: {
    sheet: 'Rewards Catalog',
    table: 'RewardsTableV2',
    cols: ['Reward ID', 'Reward', 'Category', 'Cost', 'Availability', 'Notes'],
  },
  tasks: {
    sheet: 'Bonus Tasks',
    table: 'BonusTasksTableV2',
    cols: [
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
  },
  purchases: {
    sheet: 'Redemptions',
    table: 'RedemptionsTableV2',
    cols: [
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
  },
  checkins: {
    sheet: 'Daily Check-In',
    table: 'HabitsTableV4',
    cols: ['Entry ID', 'Date', 'Goal ID', 'Status', 'Points captured', 'Notes'],
  },
  days: { sheet: 'Day Log', table: 'DaysTableV4', cols: ['Day ID', 'Date', 'Bonus Rate'] },
};

export interface XlsxExtract {
  snapshot: RawSnapshot;
  legacy: LegacySlot[];
  rejected: Rejected[];
}

export function readV6Workbook(bytes: Uint8Array, fileName: string): XlsxExtract {
  if (bytes.length > MAX_XLSX_BYTES) throw new DomainError('This workbook is too large to import.');
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (/vbaProject\.bin$/i.test(f.name))
          throw new DomainError('Macro-enabled workbooks are not supported.');
        const want =
          /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml|tables\/[^/]+\.xml)$/.test(
            f.name,
          );
        if (want) {
          total += f.originalSize;
          if (total > MAX_UNZIPPED) throw new DomainError('This workbook expands to too much data.');
        }
        return want;
      },
    });
  } catch (e) {
    if (e instanceof DomainError) throw e;
    throw new DomainError('This file could not be read as an .xlsx workbook.');
  }
  const read = (p: string) => (files[p] ? strFromU8(files[p]) : '');
  const wb = read('xl/workbook.xml');
  if (!wb) throw new DomainError('This file is not an Excel workbook.');
  const date1904 = /<workbookPr\b[^>]*date1904="(1|true)"/.test(wb);
  const rels = new Map<string, string>();
  for (const m of read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s([^>]*)\/?>/g))
    rels.set(attr(m[1], 'Id')!, attr(m[1], 'Target')!);
  const sheetPaths = new Map<string, string>();
  for (const m of wb.matchAll(/<sheet\s([^>]*)\/?>/g)) {
    const target = rels.get(attr(m[1], 'r:id') ?? '');
    if (target)
      sheetPaths.set(attr(m[1], 'name')!, target.startsWith('/') ? target.slice(1) : 'xl/' + target);
  }
  const tables = new Map<string, string>();
  for (const p of Object.keys(files)) {
    if (!p.startsWith('xl/tables/')) continue;
    const tag = /<table\s([^>]*)>/.exec(read(p))?.[1] ?? '';
    tables.set(attr(tag, 'name') ?? '', attr(tag, 'ref') ?? '');
  }
  const required = ['Dashboard', 'Added Habits', ...Object.values(TABLES).map((t) => t.sheet)];
  const missing = required.filter((s) => !sheetPaths.has(s));
  const missingTables = Object.values(TABLES)
    .filter((t) => !tables.has(t.table))
    .map((t) => t.table);
  if (missing.length || missingTables.length)
    throw new DomainError(
      `Unsupported workbook version. Only V6 workbooks can be imported (missing ${[...missing, ...missingTables].join(', ')}).`,
      'unsupported_version',
    );

  const strings = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) =>
    textOf(m[1] ?? ''),
  );
  const sheet = (name: string, maxCol?: number) => parseSheet(read(sheetPaths.get(name)!), strings, maxCol);
  const rejected: Rejected[] = [];

  const toDate = (v: Cell['v']) => {
    if (v === null) return null;
    if (typeof v === 'number') return excelSerialToDate(v, date1904) ?? `invalid:${v}`;
    if (typeof v === 'string') {
      const s = String(v);
      if (isIsoDate(v)) return s;
      if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.0+)?Z?$/.test(s) && isIsoDate(s.slice(0, 10))) return s.slice(0, 10);
    }
    return `invalid:${String(v)}`;
  };

  function table(def: (typeof TABLES)[keyof typeof TABLES]) {
    const ref = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(tables.get(def.table)!);
    if (!ref) throw new DomainError(`Unsupported workbook layout for ${def.sheet}.`, 'unsupported_version');
    const c1 = colIndex(ref[1]),
      r1 = Number(ref[2]),
      c2 = colIndex(ref[3]),
      r2 = Number(ref[4]);
    const s = sheet(def.sheet, c2);
    const header = s.get(r1) ?? new Map<number, Cell>();
    const cols = new Map<string, number>();
    for (const [c, cell] of header) if (c >= c1 && typeof cell.v === 'string') cols.set(cell.v.trim(), c);
    const absent = def.cols.filter((c) => !cols.has(c));
    if (absent.length)
      throw new DomainError(
        `Unsupported workbook layout: ${def.sheet} is missing ${absent.join(', ')}.`,
        'unsupported_version',
      );
    const rows: { row: number; get: (name: string) => Cell['v']; formula: string | null }[] = [];
    for (const [row, cells] of s) {
      if (row <= r1 || row > r2) continue;
      let formula: string | null = null;
      for (const name of def.cols) if (cells.get(cols.get(name)!)?.formula) formula = name;
      rows.push({ row, formula, get: (name) => cells.get(cols.get(name)!)?.v ?? null });
    }
    rows.sort((a, b) => a.row - b.row);
    return { rows, col: (n: string) => colName(cols.get(n)!) };
  }

  const str = (v: Cell['v']) => (v === null ? null : String(v));
  const num = (v: Cell['v']) => (v === null ? null : v);

  function collect(
    def: (typeof TABLES)[keyof typeof TABLES],
    kind: string,
    present: (g: (n: string) => Cell['v']) => boolean,
    map: (g: (n: string) => Cell['v']) => any,
  ) {
    const out: any[] = [];
    for (const r of table(def).rows) {
      if (!present(r.get)) continue;
      const rec = map(r.get);
      if (r.formula) {
        rejected.push({
          kind,
          ref: `${def.sheet} row ${r.row}`,
          reason: `Input "${r.formula}" is a formula`,
          record: rec,
        });
        if (kind === 'purchase') out.push({ ...rec, status: 'Unreadable' });
        continue;
      }
      out.push(rec);
    }
    return out;
  }

  const habits = collect(
    TABLES.habits,
    'habit',
    (g) => g('Goal') !== null,
    (g) => ({
      id: str(g('Goal ID')),
      name: str(g('Goal')),
      category: str(g('Category')),
      type: str(g('Type')),
      definition: str(g('What counts')),
      points: num(g('Points')),
      startDate: toDate(g('Start Date')),
      endDate: toDate(g('End Date')),
      notes: str(g('Notes')),
    }),
  );
  const rewards = collect(
    TABLES.rewards,
    'reward',
    (g) => g('Reward') !== null,
    (g) => ({
      id: str(g('Reward ID')),
      name: str(g('Reward')),
      category: str(g('Category')),
      cost: num(g('Cost')),
      availability: str(g('Availability')),
      notes: str(g('Notes')),
    }),
  );
  const bonusTasks = collect(
    TABLES.tasks,
    'bonusTask',
    (g) => g('One-Off Task') !== null,
    (g) => ({
      id: str(g('Task ID')),
      date: toDate(g('Date')),
      name: str(g('One-Off Task')),
      category: str(g('Category')),
      definition: str(g('What counts')),
      points: num(g('Points')),
      status: str(g('Status')),
      approvedBy: str(g('Approved By')),
      notes: str(g('Notes')),
    }),
  );
  const purchases = collect(
    TABLES.purchases,
    'purchase',
    (g) =>
      [
        'Request Date',
        'Reward ID',
        'Quoted Reward',
        'Points Charged',
        'Status',
        'Approved By',
        'Approval Date',
      ].some((c) => g(c) !== null),
    (g) => ({
      id: str(g('Purchase ID')),
      requestDate: toDate(g('Request Date')),
      rewardId: str(g('Reward ID')),
      quotedName: str(g('Quoted Reward')),
      quotedPoints: num(g('Points Charged')),
      status: str(g('Status')),
      approvedBy: str(g('Approved By')),
      approvalDate: toDate(g('Approval Date')),
      fulfilledDate: toDate(g('Fulfilled Date')),
      refundDate: toDate(g('Refund Date')),
      requestedBy: str(g('Requested By')),
      reason: str(g('Reason')),
      notes: str(g('Notes')),
      refundedBy: str(g('Refunded By')),
    }),
  );

  const legacy: LegacySlot[] = [];
  const checkins: any[] = [];
  const daily = table(TABLES.checkins);
  const legacyIds = new Set<string>();
  for (const r of daily.rows) {
    const g = r.get;
    const entryId = str(g('Entry ID'));
    const date = toDate(g('Date'));
    const habitId = str(g('Goal ID'));
    const status = str(g('Status'));
    const captured = g('Points captured');
    const notes = str(g('Notes'));
    if (!entryId && !date && !habitId && !status) continue;
    const cell = `Daily Check-In!${daily.col('Status')}${r.row}`;
    if (r.formula) {
      rejected.push({
        kind: 'checkin',
        ref: cell,
        reason: `Input "${r.formula}" is a formula`,
        record: { entryId, date, habitId, status },
      });
      continue;
    }
    if (entryId && /^[A-Za-z0-9_-]{1,32}$/.test(entryId) && !legacyIds.has(entryId)) {
      legacyIds.add(entryId);
      const dated = isIsoDate(date) && habitId;
      legacy.push({
        entryId,
        date: dated ? date : null,
        habitId: dated ? habitId : null,
        capturedPoints: inRange(captured, LIMITS.habitPoints) ? captured : null,
        notes: status ? null : notes,
      });
    }
    if (!status) continue;
    checkins.push({
      entryId: entryId ?? 'missing id',
      dayId: isIsoDate(date) ? dayKey(date) : null,
      date,
      habitId,
      status,
      capturedPoints: captured ?? 'missing',
      notes,
      sourceCell: cell,
    });
  }

  const grid = sheet('Added Habits', colIndex('CO'));
  let headerRow = 0;
  for (const [row, cells] of grid) if (cells.get(1)?.v === 'Goal ID') headerRow = row;
  if (!headerRow)
    throw new DomainError(
      'Unsupported workbook layout: Added Habits has no Goal ID header.',
      'unsupported_version',
    );
  const gridIds = new Map<number, string>();
  for (const [c, cell] of grid.get(headerRow)!)
    if (c > 1 && typeof cell.v === 'string' && !cell.formula) gridIds.set(c, cell.v.trim());
  for (const [row, cells] of [...grid].sort((a, b) => a[0] - b[0])) {
    if (row <= headerRow + 1) continue;
    const dateCell = cells.get(1);
    for (const [c, cell] of cells) {
      if (c === 1 || cell.v === null) continue;
      const ref = `Added Habits!${colName(c)}${row}`;
      const habitId = gridIds.get(c);
      const date = dateCell && !dateCell.formula ? toDate(dateCell.v) : null;
      const mark = String(cell.v);
      const hit = /^Done \+([1-9][0-9]*)$/.exec(mark);
      if (cell.formula || !habitId || (!hit && mark !== 'Missed')) {
        rejected.push({
          kind: 'checkin',
          ref,
          reason: cell.formula
            ? 'Mark is a formula'
            : !habitId
              ? 'No goal ID for this column'
              : 'Unknown outcome',
          record: { date, habitId: habitId ?? null, mark },
        });
        continue;
      }
      checkins.push({
        entryId: null,
        dayId: isIsoDate(date) ? dayKey(date) : null,
        date,
        habitId,
        status: hit ? 'Done' : 'Missed',
        capturedPoints: hit ? Number(hit[1]) : null,
        notes: null,
        sourceCell: ref,
      });
    }
  }
  checkins.sort(
    (a, b) =>
      String(a.date).localeCompare(String(b.date)) || String(a.habitId).localeCompare(String(b.habitId)),
  );

  const dayRows: { date: string; points: unknown }[] = [];
  for (const r of table(TABLES.days).rows) {
    const id = str(r.get('Day ID'));
    const date = toDate(r.get('Date'));
    if (!id && !date) continue;
    if (r.formula || !isIsoDate(date) || id !== dayKey(date)) {
      rejected.push({
        kind: 'perfectRate',
        ref: `Day Log row ${r.row}`,
        reason: 'Invalid day record',
        record: { id, date },
      });
      continue;
    }
    dayRows.push({ date, points: r.get('Bonus Rate') });
  }
  dayRows.sort((a, b) => a.date.localeCompare(b.date));
  const perfectDayRates: { startDate: string; points: unknown }[] = [];
  for (const d of dayRows)
    if (!perfectDayRates.length || perfectDayRates[perfectDayRates.length - 1].points !== d.points)
      perfectDayRates.push({ startDate: d.date, points: d.points });

  const dash = sheet('Dashboard', 20);
  let profile: Profile = 'personal';
  for (const [row, cells] of dash)
    if (row <= 3)
      for (const c of cells.values())
        if (typeof c.v === 'string' && /PRACTICE COPY/i.test(c.v)) profile = 'practice';
  if (/practice/i.test(fileName)) profile = 'practice';
  const sel = dash.get(15)?.get(colIndex('L'));

  return {
    snapshot: {
      schemaVersion: 1,
      profile,
      sourceFile: fileName,
      calendarStart: dayRows[0]?.date ?? null,
      calendarEnd: dayRows[dayRows.length - 1]?.date ?? null,
      perfectDayRates,
      selectedRewardId: sel && !sel.formula ? str(sel.v) : null,
      habits,
      rewards,
      checkins,
      bonusTasks,
      purchases,
    },
    legacy,
    rejected,
  };
}
