import type { Ledger } from '../domain/scoring';

/**
 * Text a spreadsheet could run as a formula, optionally after apostrophes. Such text gets one
 * extra leading apostrophe, which keeps it as text and can be removed again exactly.
 */
const FORMULA = /^'*(?:\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|[\t\r\n])/;

/** Restores the original text of an exported cell. */
export const unescapeCell = (s: string) => (s.startsWith("'") && FORMULA.test(s) ? s.slice(1) : s);

/** Numbers are written as they are. Text is protected from running as a formula. */
const cell = (v: unknown) => {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'string' && FORMULA.test(v) ? `'${v}` : String(v);
  return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const line = (vals: unknown[]) => vals.map(cell).join(',');

export function checkinsCsv(l: Ledger) {
  const rows = [
    line([
      'entryId',
      'dayId',
      'date',
      'habitId',
      'habit',
      'status',
      'capturedPoints',
      'earnedPoints',
      'notes',
    ]),
  ];
  for (const c of l.data.checkins) {
    if (!c.status && !c.notes) continue;
    const valid = l.mark(c.date, c.habitId);
    rows.push(
      line([
        c.entryId,
        c.dayId,
        c.date,
        c.habitId,
        l.habits.get(c.habitId)?.name,
        c.status,
        c.capturedPoints,
        valid?.status === 'Done' && valid.verified !== false ? (c.capturedPoints ?? 0) : 0,
        c.notes,
      ]),
    );
  }
  return rows.join('\r\n') + '\r\n';
}

export function purchasesCsv(l: Ledger) {
  const cols = [
    'id',
    'requestDate',
    'rewardId',
    'quotedName',
    'quotedPoints',
    'status',
    'requestedBy',
    'approvedBy',
    'approvalDate',
    'fulfilledDate',
    'refundDate',
    'refundedBy',
    'reason',
    'cancelledDate',
    'declineReason',
    'notes',
  ] as const;
  const rows = [line([...cols, 'netSpent'])];
  for (const p of l.data.purchases) {
    const a = l.assessments.get(p.key)!;
    rows.push(
      line([...cols.map((c) => p[c]), a.blocking ? '' : (a.debit?.points ?? 0) - (a.credit?.points ?? 0)]),
    );
  }
  return rows.join('\r\n') + '\r\n';
}
