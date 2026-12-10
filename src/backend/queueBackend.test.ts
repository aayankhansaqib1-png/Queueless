import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAnalytics,
  getQueueWaitEstimate,
  getTokenWaitEstimate,
  QueueBackend,
  runBackendDiagnostics,
} from './queueBackend.ts';
import { createSeedStateV2, migrateOrSeedState } from './seed.ts';

test('enforces unique queue names/prefixes and prevents deleting active queues', async () => {
  const base = 1_700_000_000_000;
  const backend = new QueueBackend(createSeedStateV2(base));

  // Duplicate name rejected
  const dupName = await backend.createQueue(
    { name: 'general inquiry', prefix: 'Z', isPriority: false, defaultServiceSeconds: 180 },
    base + 1
  );
  assert.equal(dupName.ok, false);
  if (!dupName.ok) assert.equal(dupName.code, 'CONFLICT');

  // Cannot delete queue with WAITING or SERVING tokens
  const delActive = await backend.deleteQueue('q-general', base + 2);
  assert.equal(delActive.ok, false);
  if (!delActive.ok) assert.equal(delActive.code, 'QUEUE_HAS_ACTIVE_TOKENS');

  // Can archive/deactivate queue instead, and archived queue rejects issueToken
  const arch = await backend.toggleQueueActive('q-general', false, base + 3);
  assert.equal(arch.ok, true);
  const issueArchived = await backend.issueToken(
    { queueId: 'q-general', customerName: 'Blocked' },
    base + 4
  );
  assert.equal(issueArchived.ok, false);
  if (!issueArchived.ok) assert.equal(issueArchived.code, 'QUEUE_INACTIVE');

  // Can delete a newly created queue with no active tokens
  const qNew = await backend.createQueue(
    { name: 'Temp Queue', prefix: 'TQ', isPriority: false, defaultServiceSeconds: 120 },
    base + 5
  );
  assert.equal(qNew.ok, true);
  if (qNew.ok) {
    const delEmpty = await backend.deleteQueue(qNew.data.id, base + 6);
    assert.equal(delEmpty.ok, true);
  }
});

test('concurrent callNext calls never claim the same token', async () => {
  const base = 1_700_000_000_000;
  const seed = createSeedStateV2(base);
  // Free Counter 1 so both Counter 1 and Counter 3 race for C-102 and A-103
  seed.counters[0] = { ...seed.counters[0], currentTokenId: null };
  seed.tokens = seed.tokens.map((t) =>
    t.id === 'tok-a-102' ? { ...t, status: 'SERVED', completedAt: base } : t
  );

  const backend = new QueueBackend(seed);
  const [res1, res3] = await Promise.all([
    backend.callNext('c-1', base + 100),
    backend.callNext('c-3', base + 100),
  ]);

  assert.equal(res1.ok, true);
  assert.equal(res3.ok, true);
  if (res1.ok && res3.ok) {
    assert.notEqual(res1.data.id, res3.data.id);
    assert.equal(res1.data.tokenNumber, 'C-102');
    assert.equal(res3.data.tokenNumber, 'A-103');
  }
});

test('rejects duplicate terminal transitions and optimistic version mismatches', async () => {
  const base = 1_700_000_000_000;
  const backend = new QueueBackend(createSeedStateV2(base));

  // Stale version rejected
  const staleServe = await backend.markServed('tok-a-102', 999, base + 50_000);
  assert.equal(staleServe.ok, false);
  if (!staleServe.ok) assert.equal(staleServe.code, 'VERSION_MISMATCH');

  // Valid serve updates counter EMA & clears currentTokenId
  const served = await backend.markServed('tok-a-102', 2, base + 120_000);
  assert.equal(served.ok, true);
  if (served.ok) {
    assert.equal(served.data.status, 'SERVED');
    assert.equal(served.data.version, 3);
    const c1 = served.state.counters.find((c) => c.id === 'c-1');
    assert.equal(c1?.currentTokenId, null);
    assert.equal(c1?.servedCount, 2);
    assert.ok((c1?.rollingAvgServiceSeconds ?? 0) > 0);
  }

  // Duplicate serve, skip, or cancel rejected with INVALID_TRANSITION
  const dupServe = await backend.markServed('tok-a-102', undefined, base + 121_000);
  assert.equal(dupServe.ok, false);
  if (!dupServe.ok) assert.equal(dupServe.code, 'INVALID_TRANSITION');

  const dupSkip = await backend.skipToken('tok-a-102', undefined, base + 122_000);
  assert.equal(dupSkip.ok, false);
  if (!dupSkip.ok) assert.equal(dupSkip.code, 'INVALID_TRANSITION');

  const dupCancel = await backend.cancelToken('tok-a-102', undefined, base + 123_000);
  assert.equal(dupCancel.ok, false);
  if (!dupCancel.ok) assert.equal(dupCancel.code, 'INVALID_TRANSITION');
});

test('computes dynamic wait estimates and handles paused counters safely', async () => {
  const base = 1_700_000_000_000;
  const backend = new QueueBackend(createSeedStateV2(base));
  const state = await backend.getState();

  // Priority token C-102 has Counter 3 idle & online -> Next up (0s)
  const tokEst = getTokenWaitEstimate(state, 'tok-c-102');
  assert.equal(tokEst.status, 'AVAILABLE');
  assert.equal(tokEst.positionAhead, 0);
  assert.equal(tokEst.estimatedWaitSeconds, 0);
  assert.equal(tokEst.label, 'Next up');

  // Pause Counter 2 -> q-billing has 0 online counters
  await backend.toggleCounterStatus('c-2', 'PAUSED', base + 100);
  const pausedState = await backend.getState();
  const qEstPaused = getQueueWaitEstimate(pausedState, 'q-billing');
  assert.equal(qEstPaused.status, 'COUNTERS_PAUSED');
  assert.equal(qEstPaused.estimatedWaitSeconds, null);
  assert.equal(qEstPaused.label, 'Counters paused');

  const tokEstPaused = getTokenWaitEstimate(pausedState, 'tok-b-103');
  assert.equal(tokEstPaused.status, 'COUNTERS_PAUSED');
  assert.equal(tokEstPaused.estimatedWaitSeconds, null);
  assert.equal(tokEstPaused.label, 'Counters paused');
});

test('safely migrates legacy v1 state and falls back cleanly on corrupted data', () => {
  const base = 1_700_000_000_000;
  const fallback = migrateOrSeedState({ corrupted: true }, base);
  assert.equal(fallback.schemaVersion, 2);
  assert.equal(fallback.queues.length, 3);

  const legacyV1 = {
    version: 1,
    queues: [
      {
        id: 'q-1',
        name: 'Legacy Queue',
        prefix: 'L',
        isPriority: false,
        baselineMinutes: 4,
        nextSequence: 102,
        createdAt: base,
      },
    ],
    counters: [
      {
        id: 'c-1',
        name: 'Counter 1',
        status: 'ONLINE',
        assignedQueueIds: ['q-1'],
        currentTokenId: null,
        createdAt: base,
      },
    ],
    tokens: [
      {
        id: 'tok-1',
        tokenNumber: 'L-101',
        sequence: 101,
        queueId: 'q-1',
        customerName: 'Legacy User',
        status: 'SERVED',
        counterId: 'c-1',
        issuedAt: base,
        queuedAt: base,
        calledAt: base + 60_000,
        servedAt: base + 180_000,
        waitDurationMs: 60_000,
        serviceDurationMs: 120_000,
      },
    ],
  };

  const migrated = migrateOrSeedState(legacyV1, base);
  assert.equal(migrated.schemaVersion, 2);
  assert.equal(migrated.queues[0].defaultServiceSeconds, 240);
  assert.equal(migrated.counters[0].servedCount, 1);
  assert.equal(migrated.counters[0].rollingAvgServiceSeconds, 120);
  assert.equal(migrated.tokens[0].serviceDurationSeconds, 120);
  assert.equal(getAnalytics(migrated).totalServed, 1);
});

test('in-app backend diagnostics runner passes all assertions', async () => {
  const report = await runBackendDiagnostics();
  assert.equal(report.passedAll, true);
  assert.equal(report.checks.length, 4);
  for (const check of report.checks) {
    assert.equal(check.passed, true, check.detail);
  }
});
