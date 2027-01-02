import { dayKey, isIsoDate } from '../domain/dates';
import { Ledger, perfectRateOn, UNREADABLE_DATE, UNREADABLE_STATUS } from '../domain/scoring';
import { DomainError, type Purchase, type WorkspaceData } from '../domain/types';
import { sha256, stableJson, type Repo } from './repo';
import type { NormalizedImport } from './snapshot';

type Entity = 'habit' | 'reward' | 'checkin' | 'bonusTask' | 'purchase' | 'perfectRate';

interface Item {
  entity: Entity;
  key: string;
  value: any;
  hash: string;
}

export interface Conflict {
  id: string;
  entity: Entity;
  key: string;
  current: unknown;
  incoming: unknown;
}

const hashOf = (entity: Entity, v: any) => {
  if (entity === 'checkin') {
    const { sourceCell: _s, updatedAt: _u, ...rest } = v;
    return sha256(stableJson(rest));
  }
  return sha256(stableJson(v));
};

function items(n: NormalizedImport): Item[] {
  const mk = (entity: Entity, key: string, value: any): Item => ({
    entity,
    key,
    value,
    hash: hashOf(entity, value),
  });
  return [
    ...n.perfectRates.map((r) => mk('perfectRate', r.startDate, r)),
    ...n.habits.map((h) => mk('habit', h.id, h)),
    ...n.rewards.map((r) => mk('reward', r.id, r)),
    ...n.checkins.map((c) => mk('checkin', `${c.date}|${c.habitId}`, c)),
    ...n.bonusTasks.map((t) => mk('bonusTask', t.id, t)),
    ...n.purchases.map((p) => mk('purchase', p.key, p)),
  ];
}

function currentMap(d: WorkspaceData) {
  const m = new Map<string, any>();
  for (const r of d.perfectRates) m.set(`perfectRate:${r.startDate}`, r);
  for (const h of d.habits) m.set(`habit:${h.id}`, h);
  for (const r of d.rewards) m.set(`reward:${r.id}`, r);
  for (const c of d.checkins) m.set(`checkin:${c.date}|${c.habitId}`, c);
  for (const t of d.bonusTasks) m.set(`bonusTask:${t.id}`, t);
  for (const p of d.purchases) m.set(`purchase:${p.key}`, p);
  return m;
}

export function planImport(repo: Repo, n: NormalizedImport, today: string) {
  if (n.profile !== repo.ws)
    throw new DomainError(
      `This file belongs to the ${n.profile} workspace and cannot be imported into ${repo.ws}.`,
      'cross_profile',
      409,
    );
  const data = repo.load();
  const current = currentMap(data);
  const prior = new Map(
    repo.db
      .all('SELECT entity, business_key, source_hash FROM import_records WHERE workspace=?', repo.ws)
      .map((r) => [`${r.entity}:${r.business_key}`, r.source_hash as string]),
  );
  const already = repo.db.get(
    'SELECT id FROM imports WHERE workspace=? AND input_hash=? AND rolled_back_at IS NULL',
    repo.ws,
    n.sourceHash,
  );
  const adds: Item[] = [];
  const conflicts: Conflict[] = [];
  let unchanged = 0;
  for (const it of items(n)) {
    const id = `${it.entity}:${it.key}`;
    const cur = current.get(id);
    if (prior.get(id) === it.hash) {
      unchanged++;
      continue;
    }
    if (!cur) adds.push(it);
    else if (hashOf(it.entity, cur) === it.hash) unchanged++;
    else conflicts.push({ id, entity: it.entity, key: it.key, current: cur, incoming: it.value });
  }
  const dates = [
    ...n.checkins.map((c) => c.date),
    ...n.bonusTasks.map((t) => t.date),
    ...n.purchases.map((p) => p.requestDate).filter((d): d is string => !!d),
  ].sort();
  const incoming = new Ledger(
    {
      ...data,
      habits: n.habits,
      checkins: n.checkins,
      perfectRates: n.perfectRates,
      days: [],
      rewards: n.rewards,
      bonusTasks: n.bonusTasks,
      purchases: n.purchases,
      legacyOverrides: [],
      legacyNotes: [],
      learners: data.learners ?? [],
    },
    today,
  );
  const blocked = incoming.wallet.blocked.map((p) => ({
    key: p.key,
    reason: incoming.assessments.get(p.key)!.blocking!,
  }));
  const warnings = n.purchases
    .filter((p) => incoming.assessments.get(p.key)!.warning)
    .map((p) => ({ key: p.key, reason: incoming.assessments.get(p.key)!.warning! }));
  const legacyCount = repo.db.get('SELECT COUNT(*) AS c FROM legacy_schedule WHERE workspace=?', repo.ws)!
    .c as number;
  const noop =
    !!already ||
    (adds.length === 0 &&
      conflicts.length === 0 &&
      (legacyCount > 0 || n.legacy.length === 0) &&
      data.settings.initialized);
  return {
    adds: noop ? [] : adds,
    preview: {
      profile: n.profile,
      sourceName: n.sourceName,
      sourceHash: n.sourceHash,
      revision: data.settings.revision,
      noop,
      counts: {
        habits: n.habits.length,
        rewards: n.rewards.length,
        checkins: n.checkins.length,
        bonusTasks: n.bonusTasks.length,
        purchases: n.purchases.length,
        legacySlots: n.legacy.length,
      },
      earliest: dates[0] ?? null,
      latest: dates[dates.length - 1] ?? null,
      additions: noop ? 0 : adds.length,
      unchanged,
      conflicts: noop ? [] : conflicts,
      rejected: n.rejected,
      blockedPurchases: blocked,
      purchaseWarnings: warnings,
      fileBalance: incoming.wallet.usable ? incoming.wallet.available : null,
      currentBalance: new Ledger(data, today).wallet.available,
    },
  };
}

export function importedMilestones(repo: Repo, p: Purchase) {
  const add = (kind: string, date: string | null, actor: string | null, summary: string) =>
    repo.addAction({
      kind,
      entity: 'purchase',
      entityId: p.key,
      actor,
      effectiveDate: date,
      recordedAt: null,
      summary,
      imported: true,
    });
  const day = (d: string | null) => (isIsoDate(d) ? d : null);
  const who = (v: string | null) => (v === UNREADABLE_DATE ? null : v);
  if (p.requestDate) add('purchase.requested', p.requestDate, p.requestedBy, 'Requested (imported)');
  if (p.status === UNREADABLE_STATUS) {
    add('purchase.unreadable', null, null, 'Imported record could not be read');
    return;
  }
  if (p.approvalDate || p.approvedBy)
    add('purchase.approved', day(p.approvalDate), who(p.approvedBy), 'Approved (imported)');
  if (p.fulfilledDate) add('purchase.fulfilled', day(p.fulfilledDate), null, 'Delivered (imported)');
  if (p.refundDate || p.refundedBy)
    add('purchase.refunded', day(p.refundDate), who(p.refundedBy), 'Refunded (imported)');
  if (p.status === 'Cancelled') add('purchase.cancelled', null, null, 'Cancelled (imported)');
}

export function legacyChanges(repo: Repo, n: NormalizedImport, authoritative = false) {
  if (!n.legacy.length) return [];
  const existing = new Map(repo.legacy().map((l) => [l.entryId, l]));
  return n.legacy.filter((l) => {
    const e = existing.get(l.entryId);
    return !e || (authoritative && stableJson(e) !== stableJson(l));
  });
}

export function writeImport(
  repo: Repo,
  n: NormalizedImport,
  adds: Item[],
  conflicts: Conflict[],
  replace: Set<string>,
  authoritativeLegacy = false,
) {
  const chosen: Item[] = [
    ...adds,
    ...conflicts
      .filter((c) => replace.has(c.id))
      .map((c) => ({ entity: c.entity, key: c.key, value: c.incoming, hash: hashOf(c.entity, c.incoming) })),
  ];
  const fresh = !repo.settings().initialized;
  const legacy = legacyChanges(repo, n, authoritativeLegacy);
  if (legacy.length) repo.putLegacy(legacy);
  const ratesBefore = repo.perfectRates();
  for (const it of chosen) {
    const v = it.value;
    switch (it.entity) {
      case 'perfectRate':
        repo.putPerfectRate(v);
        break;
      case 'habit': {
        const cur = repo.habits().find((h) => h.id === v.id);
        // Keep later app rate changes when replacing an imported definition.
        const keep =
          cur?.rates.filter(
            (r) => r.origin === 'app' && !v.rates.some((x: any) => x.effectiveDate === r.effectiveDate),
          ) ?? [];
        repo.putHabit({
          ...v,
          assignedTo: v.assignedTo?.length ? v.assignedTo : (cur?.assignedTo ?? []),
          repeatMode: v.repeatMode ?? cur?.repeatMode ?? 'daily',
          weekdays: v.weekdays?.length ? v.weekdays : (cur?.weekdays ?? []),
          icon: v.icon ?? cur?.icon ?? null,
          photo: v.photo ?? cur?.photo ?? null,
          proof: v.proof ?? cur?.proof ?? 'none',
          needsReview: v.needsReview ?? cur?.needsReview ?? true,
          rates: [...v.rates, ...keep].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)),
        });
        repo.reserveId('G', v.id);
        break;
      }
      case 'reward':
        repo.putReward(v);
        repo.reserveId('R', v.id);
        break;
      case 'checkin':
        repo.putCheckin(v);
        repo.reserveId('L', v.entryId);
        break;
      case 'bonusTask':
        repo.putTask(v);
        repo.reserveId('T', v.id);
        if (v.status === 'Approved')
          repo.addAction({
            kind: 'task.approved',
            entity: 'bonusTask',
            entityId: v.id,
            actor: v.approvedBy,
            effectiveDate: null,
            recordedAt: null,
            summary: `Approved (imported) for task dated ${v.date}`,
            imported: true,
          });
        break;
      case 'purchase':
        repo.putPurchase(v);
        repo.reserveId('X', v.id);
        importedMilestones(repo, v);
        break;
    }
    repo.db.insert(
      'import_records',
      { workspace: repo.ws, entity: it.entity, business_key: it.key, source_hash: it.hash },
      'INSERT OR REPLACE',
    );
  }
  // Remember identical records so later local edits are not treated as new conflicts.
  const now = currentMap(repo.load());
  for (const it of items(n)) {
    const cur = now.get(`${it.entity}:${it.key}`);
    if (cur && hashOf(it.entity, cur) === it.hash)
      repo.db.insert(
        'import_records',
        { workspace: repo.ws, entity: it.entity, business_key: it.key, source_hash: it.hash },
        'INSERT OR REPLACE',
      );
  }
  const perfectRates = repo.perfectRates();
  if (chosen.some((c) => c.entity === 'perfectRate'))
    for (const d of repo.days()) {
      const next = perfectRateOn({ perfectRates }, d.date);
      if (next !== perfectRateOn({ perfectRates: ratesBefore }, d.date))
        repo.putDay({ ...d, perfectRate: next }, true);
    }
  for (const date of new Set(chosen.filter((c) => c.entity === 'checkin').map((c) => c.value.date as string)))
    repo.putDay({ dayId: dayKey(date), date, perfectRate: perfectRateOn({ perfectRates }, date) });
  if (chosen.length || fresh) for (const r of n.rejected) repo.addQuarantine(r);
  if (fresh) repo.updateSettings({ initialized: true, selectedRewardId: n.selectedRewardId });
  else if (!repo.settings().selectedRewardId && n.selectedRewardId)
    repo.updateSettings({ selectedRewardId: n.selectedRewardId });
  return chosen.length;
}
