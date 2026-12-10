import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState } from './seed';
import {
  callNext,
  cancelToken,
  createCounter,
  createQueue,
  getAnalytics,
  getWaitEstimate,
  issueToken,
  markServed,
  requeueToken,
  simulateRush,
  skipToken,
  toggleCounterStatus,
} from './queueEngine';

test('issues strictly unique monotonically increasing tokens per queue', () => {
  const base = 1_700_000_000_000;
  let state = createSeedState(base);

  const qRes = createQueue(
    state,
    { name: 'Express Permits', prefix: 'd', isPriority: false, baselineMinutes: 5 },
    base
  );
  assert.equal(qRes.ok, true);
  state = qRes.state;
  const queueId = qRes.ok ? qRes.data.id : '';

  const t1 = issueToken(state, { queueId, customerName: 'Alice' }, base + 100);
  assert.equal(t1.ok, true);
  if (t1.ok) {
    assert.equal(t1.data.tokenNumber, 'D-101');
    state = t1.state;
  }

  const t2 = issueToken(state, { queueId, customerName: 'Bob' }, base + 200);
  assert.equal(t2.ok, true);
  if (t2.ok) {
    assert.equal(t2.data.tokenNumber, 'D-102');
    state = t2.state;
  }

  // Cancelling D-102 does not reuse D-102
  if (t2.ok) {
    const cancelRes = cancelToken(state, t2.data.id, base + 300);
    assert.equal(cancelRes.ok, true);
    state = cancelRes.state;
  }

  const t3 = issueToken(state, { queueId, customerName: 'Charlie' }, base + 400);
  assert.equal(t3.ok, true);
  if (t3.ok) {
    assert.equal(t3.data.tokenNumber, 'D-103');
  }
});

test('callNext prioritizes priority-flagged queues and prevents race/double dispatch', () => {
  const base = 1_700_000_000_000;
  let state = createSeedState(base);

  // Counter 3 is idle & ONLINE, assigned to Priority Desk (q-priority) and General Inquiry (q-general).
  // Seed has C-102 waiting (priority) and A-103, A-104 waiting (general).
  const call1 = callNext(state, 'c-3', base + 1000);
  assert.equal(call1.ok, true);
  if (call1.ok) {
    assert.equal(call1.data.tokenNumber, 'C-102');
    assert.equal(call1.data.status, 'SERVING');
    assert.equal(call1.data.counterId, 'c-3');
    state = call1.state;
  }

  // Calling next again on Counter 3 while still serving C-102 must be rejected
  const duplicateCall = callNext(state, 'c-3', base + 2000);
  assert.equal(duplicateCall.ok, false);

  // Mark C-102 served -> Counter 3 becomes free and calls A-103 (FIFO)
  if (call1.ok) {
    const served = markServed(state, call1.data.id, base + 61_000);
    assert.equal(served.ok, true);
    if (served.ok) {
      assert.equal(served.data.status, 'SERVED');
      assert.equal(served.data.serviceDurationMs, 60_000);
      state = served.state;
    }
  }

  const call2 = callNext(state, 'c-3', base + 62_000);
  assert.equal(call2.ok, true);
  if (call2.ok) {
    assert.equal(call2.data.tokenNumber, 'A-103');
  }
});

test('enforces strict state machine and terminal lock on SERVED and CANCELLED', () => {
  const base = 1_700_000_000_000;
  let state = createSeedState(base);

  // Cannot mark a WAITING token as SERVED directly
  const invalidServe = markServed(state, 'tok-a-103', base + 1000);
  assert.equal(invalidServe.ok, false);

  // Cannot skip a WAITING token
  const invalidSkip = skipToken(state, 'tok-a-103', base + 1000);
  assert.equal(invalidSkip.ok, false);

  // Terminal SERVED token cannot be cancelled or re-queued or served again
  const cancelServed = cancelToken(state, 'tok-a-101', base + 1000);
  assert.equal(cancelServed.ok, false);
  const requeueServed = requeueToken(state, 'tok-a-101', base + 1000);
  assert.equal(requeueServed.ok, false);

  // SKIPPED -> WAITING via requeueToken works and clears counterId
  const req = requeueToken(state, 'tok-b-102-skipped', base + 2000);
  assert.equal(req.ok, true);
  if (req.ok) {
    assert.equal(req.data.status, 'WAITING');
    assert.equal(req.data.counterId, null);
    state = req.state;
  }

  // Cancel a WAITING token -> terminal CANCELLED
  const can = cancelToken(state, 'tok-a-104', base + 3000);
  assert.equal(can.ok, true);
  if (can.ok) {
    state = can.state;
    const retryServe = markServed(state, 'tok-a-104', base + 4000);
    assert.equal(retryServe.ok, false);
    const retryCancel = cancelToken(state, 'tok-a-104', base + 4000);
    assert.equal(retryCancel.ok, false);
  }
});

test('computes wait estimates safely and handles 0 online counters edge case', () => {
  const base = 1_700_000_000_000;
  let state = createSeedState(base);

  // Fee & Billing (q-billing) is assigned to Counter 2 (ONLINE) and has 1 waiting (B-103)
  const estOnline = getWaitEstimate(state, 'q-billing');
  assert.equal(estOnline.available, true);
  assert.equal(estOnline.activeCounterCount, 1);
  assert.equal(estOnline.customersAhead, 1);
  assert.equal(typeof estOnline.estimatedMinutes, 'number');
  assert.ok(!Number.isNaN(estOnline.estimatedMinutes));

  // Pause Counter 2 -> 0 online counters assigned to q-billing
  const paused = toggleCounterStatus(state, 'c-2', 'PAUSED');
  assert.equal(paused.ok, true);
  state = paused.state;

  const estPaused = getWaitEstimate(state, 'q-billing');
  assert.equal(estPaused.available, false);
  assert.equal(estPaused.activeCounterCount, 0);
  assert.equal(estPaused.estimatedMinutes, null);
  assert.equal(estPaused.label, 'Counters paused — wait unavailable');

  // Cannot callNext on a paused counter
  const res = markServed(state, 'tok-b-101', base + 5000);
  assert.equal(res.ok, true);
  const callPaused = callNext(res.state, 'c-2', base + 6000);
  assert.equal(callPaused.ok, false);
});

test('simulateRush adds 7 tokens and analytics reflect updated totals', () => {
  const base = 1_700_000_000_000;
  let state = createSeedState(base);
  const beforeAnalytics = getAnalytics(state);

  const rush = simulateRush(state, base + 1000);
  assert.equal(rush.ok, true);
  assert.equal(rush.ok ? rush.data.length : 0, 7);
  state = rush.state;

  const afterAnalytics = getAnalytics(state);
  assert.equal(afterAnalytics.currentlyWaiting, beforeAnalytics.currentlyWaiting + 7);
});

test('rejects duplicate queue prefixes and empty counter assignments', () => {
  const base = 1_700_000_000_000;
  const state = createSeedState(base);

  const dupQueue = createQueue(
    state,
    { name: 'Duplicate A', prefix: 'A', isPriority: false, baselineMinutes: 3 },
    base
  );
  assert.equal(dupQueue.ok, false);

  const emptyCounter = createCounter(
    state,
    { name: 'Counter 4', assignedQueueIds: [] },
    base
  );
  assert.equal(emptyCounter.ok, false);
});
