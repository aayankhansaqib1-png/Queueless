import { createSeedState, STATE_VERSION } from './seed';
import type {
  Counter,
  CounterStatus,
  CreateCounterInput,
  CreateQueueInput,
  EngineResult,
  IssueTokenInput,
  QueueAnalytics,
  QueueState,
  ServiceQueue,
  Token,
  TokenStatus,
  UpdateCounterInput,
  UpdateQueueInput,
  WaitEstimate,
} from './types';

export const STORAGE_KEY = 'queueless_state_v1';

const VALID_TRANSITIONS: Record<TokenStatus, TokenStatus[]> = {
  WAITING: ['SERVING', 'CANCELLED'],
  SERVING: ['SERVED', 'SKIPPED', 'CANCELLED'],
  SKIPPED: ['WAITING', 'CANCELLED'],
  SERVED: [],
  CANCELLED: [],
};

const RUSH_NAMES = [
  'Olivia Bennett',
  'Noah Takahashi',
  'Amara Okafor',
  'Lucas Lindqvist',
  'Zara Mansour',
  'Mateo Silva',
  'Chloe Dubois',
  'Ethan Gallagher',
  'Nadia Kowalski',
  'Samir Haddad',
  'Grace Thornton',
  'Isaac Romero',
];

function makeId(prefix: string, state: QueueState, now: number): string {
  const count = state.tokens.length + state.queues.length + state.counters.length;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${now}-${count}-${rand}`;
}

export function canTransition(from: TokenStatus, to: TokenStatus): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

export function normalizePrefix(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
}

export function getWaitingQueueTokens(state: QueueState, queueId: string): Token[] {
  return state.tokens
    .filter((t) => t.queueId === queueId && t.status === 'WAITING')
    .sort((a, b) => {
      if (a.queuedAt !== b.queuedAt) return a.queuedAt - b.queuedAt;
      if (a.issuedAt !== b.issuedAt) return a.issuedAt - b.issuedAt;
      return a.sequence - b.sequence;
    });
}

export function getOrderedWaitingTokens(state: QueueState): Token[] {
  const queueMap = new Map(state.queues.map((q) => [q.id, q]));
  return state.tokens
    .filter((t) => t.status === 'WAITING')
    .sort((a, b) => {
      const qa = queueMap.get(a.queueId);
      const qb = queueMap.get(b.queueId);
      const pa = qa?.isPriority ? 1 : 0;
      const pb = qb?.isPriority ? 1 : 0;
      if (pa !== pb) return pb - pa;
      if (a.queuedAt !== b.queuedAt) return a.queuedAt - b.queuedAt;
      if (a.issuedAt !== b.issuedAt) return a.issuedAt - b.issuedAt;
      return a.sequence - b.sequence;
    });
}

export function getCounterAverageServiceMs(
  state: QueueState,
  counterId: string,
  fallbackMinutes: number
): number {
  const safeFallbackMs = Math.max(1, Number.isFinite(fallbackMinutes) ? fallbackMinutes : 3) * 60_000;
  const servedByCounter = state.tokens
    .filter(
      (t) =>
        t.status === 'SERVED' &&
        t.counterId === counterId &&
        typeof t.serviceDurationMs === 'number' &&
        Number.isFinite(t.serviceDurationMs) &&
        t.serviceDurationMs > 0
    )
    .sort((a, b) => (b.servedAt ?? 0) - (a.servedAt ?? 0))
    .slice(0, 10);

  if (servedByCounter.length === 0) {
    return safeFallbackMs;
  }

  const total = servedByCounter.reduce((acc, t) => acc + (t.serviceDurationMs ?? 0), 0);
  const avg = total / servedByCounter.length;
  return Number.isFinite(avg) && avg > 0 ? avg : safeFallbackMs;
}

export function getWaitEstimate(
  state: QueueState,
  queueId: string,
  tokenId?: string
): WaitEstimate {
  const queue = state.queues.find((q) => q.id === queueId);
  if (!queue) {
    return {
      available: false,
      estimatedMinutes: null,
      estimatedMs: null,
      customersAhead: 0,
      activeCounterCount: 0,
      avgServiceTimeMs: null,
      label: 'Queue unavailable',
    };
  }

  const waitingInQueue = getWaitingQueueTokens(state, queueId);
  let customersAhead = waitingInQueue.length;
  if (tokenId) {
    const idx = waitingInQueue.findIndex((t) => t.id === tokenId);
    if (idx >= 0) {
      customersAhead = idx;
    }
  }

  const activeCounters = state.counters.filter(
    (c) => c.status === 'ONLINE' && c.assignedQueueIds.includes(queueId)
  );

  if (activeCounters.length === 0) {
    return {
      available: false,
      estimatedMinutes: null,
      estimatedMs: null,
      customersAhead,
      activeCounterCount: 0,
      avgServiceTimeMs: null,
      label: 'Counters paused — wait unavailable',
    };
  }

  const counterAverages = activeCounters.map((c) =>
    getCounterAverageServiceMs(state, c.id, queue.baselineMinutes)
  );
  const avgServiceTimeMs =
    counterAverages.reduce((sum, val) => sum + val, 0) / activeCounters.length;

  const rawEstimatedMs = (customersAhead / activeCounters.length) * avgServiceTimeMs;
  const estimatedMs =
    Number.isFinite(rawEstimatedMs) && rawEstimatedMs >= 0 ? rawEstimatedMs : 0;
  const estimatedMinutes = Math.max(0, Math.round(estimatedMs / 60_000));

  let label: string;
  if (customersAhead === 0) {
    label = 'Next up (< 1 min)';
  } else if (estimatedMinutes < 1) {
    label = '< 1 min';
  } else {
    label = `~${estimatedMinutes} min`;
  }

  return {
    available: true,
    estimatedMinutes,
    estimatedMs,
    customersAhead,
    activeCounterCount: activeCounters.length,
    avgServiceTimeMs,
    label,
  };
}

export function createQueue(
  state: QueueState,
  input: CreateQueueInput,
  now: number = Date.now()
): EngineResult<ServiceQueue> {
  const name = input.name.trim();
  const prefix = normalizePrefix(input.prefix);
  const baselineMinutes = Math.round(Number(input.baselineMinutes));

  if (!name) {
    return { ok: false, error: 'Queue name is required.', state };
  }
  if (!prefix) {
    return { ok: false, error: 'Queue prefix must be 1–3 alphanumeric characters.', state };
  }
  if (!Number.isFinite(baselineMinutes) || baselineMinutes < 1 || baselineMinutes > 120) {
    return { ok: false, error: 'Baseline service duration must be between 1 and 120 minutes.', state };
  }
  if (state.queues.some((q) => q.prefix.toUpperCase() === prefix)) {
    return { ok: false, error: `Prefix "${prefix}" is already in use by another queue.`, state };
  }

  const newQueue: ServiceQueue = {
    id: makeId('q', state, now),
    name,
    prefix,
    isPriority: Boolean(input.isPriority),
    baselineMinutes,
    nextSequence: 101,
    createdAt: now,
  };

  return {
    ok: true,
    data: newQueue,
    state: {
      ...state,
      queues: [...state.queues, newQueue],
    },
  };
}

export function updateQueue(
  state: QueueState,
  input: UpdateQueueInput
): EngineResult<ServiceQueue> {
  const existing = state.queues.find((q) => q.id === input.id);
  if (!existing) {
    return { ok: false, error: 'Queue not found.', state };
  }

  const name = input.name.trim();
  const prefix = normalizePrefix(input.prefix);
  const baselineMinutes = Math.round(Number(input.baselineMinutes));

  if (!name) {
    return { ok: false, error: 'Queue name is required.', state };
  }
  if (!prefix) {
    return { ok: false, error: 'Queue prefix must be 1–3 alphanumeric characters.', state };
  }
  if (!Number.isFinite(baselineMinutes) || baselineMinutes < 1 || baselineMinutes > 120) {
    return { ok: false, error: 'Baseline service duration must be between 1 and 120 minutes.', state };
  }
  if (state.queues.some((q) => q.id !== input.id && q.prefix.toUpperCase() === prefix)) {
    return { ok: false, error: `Prefix "${prefix}" is already in use by another queue.`, state };
  }

  const updated: ServiceQueue = {
    ...existing,
    name,
    prefix,
    isPriority: Boolean(input.isPriority),
    baselineMinutes,
  };

  return {
    ok: true,
    data: updated,
    state: {
      ...state,
      queues: state.queues.map((q) => (q.id === input.id ? updated : q)),
    },
  };
}

export function createCounter(
  state: QueueState,
  input: CreateCounterInput,
  now: number = Date.now()
): EngineResult<Counter> {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: 'Counter name is required.', state };
  }

  const validQueueIds = new Set(state.queues.map((q) => q.id));
  const assignedQueueIds = Array.from(
    new Set(input.assignedQueueIds.filter((id) => validQueueIds.has(id)))
  );

  if (assignedQueueIds.length === 0) {
    return { ok: false, error: 'Assign at least one service queue to this counter.', state };
  }

  const newCounter: Counter = {
    id: makeId('c', state, now),
    name,
    status: input.status ?? 'ONLINE',
    assignedQueueIds,
    currentTokenId: null,
    createdAt: now,
  };

  return {
    ok: true,
    data: newCounter,
    state: {
      ...state,
      counters: [...state.counters, newCounter],
    },
  };
}

export function updateCounter(
  state: QueueState,
  input: UpdateCounterInput
): EngineResult<Counter> {
  const existing = state.counters.find((c) => c.id === input.id);
  if (!existing) {
    return { ok: false, error: 'Counter not found.', state };
  }

  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: 'Counter name is required.', state };
  }

  const validQueueIds = new Set(state.queues.map((q) => q.id));
  const assignedQueueIds = Array.from(
    new Set(input.assignedQueueIds.filter((id) => validQueueIds.has(id)))
  );

  if (assignedQueueIds.length === 0) {
    return { ok: false, error: 'Assign at least one service queue to this counter.', state };
  }

  const updated: Counter = {
    ...existing,
    name,
    status: input.status,
    assignedQueueIds,
  };

  return {
    ok: true,
    data: updated,
    state: {
      ...state,
      counters: state.counters.map((c) => (c.id === input.id ? updated : c)),
    },
  };
}

export function toggleCounterStatus(
  state: QueueState,
  counterId: string,
  nextStatus?: CounterStatus
): EngineResult<Counter> {
  const counter = state.counters.find((c) => c.id === counterId);
  if (!counter) {
    return { ok: false, error: 'Counter not found.', state };
  }

  const status: CounterStatus =
    nextStatus ?? (counter.status === 'ONLINE' ? 'PAUSED' : 'ONLINE');
  const updated: Counter = { ...counter, status };

  return {
    ok: true,
    data: updated,
    state: {
      ...state,
      counters: state.counters.map((c) => (c.id === counterId ? updated : c)),
    },
  };
}

export function issueToken(
  state: QueueState,
  input: IssueTokenInput,
  now: number = Date.now()
): EngineResult<Token> {
  const queue = state.queues.find((q) => q.id === input.queueId);
  if (!queue) {
    return { ok: false, error: 'Selected service queue does not exist.', state };
  }

  const sequence = queue.nextSequence;
  const tokenNumber = `${queue.prefix}-${sequence}`;
  const customerName = input.customerName?.trim() || 'Walk-in Guest';

  const newToken: Token = {
    id: makeId('tok', state, now),
    tokenNumber,
    sequence,
    queueId: queue.id,
    customerName,
    status: 'WAITING',
    counterId: null,
    issuedAt: now,
    queuedAt: now,
    calledAt: null,
    servedAt: null,
    skippedAt: null,
    cancelledAt: null,
    waitDurationMs: null,
    serviceDurationMs: null,
  };

  const updatedQueues = state.queues.map((q) =>
    q.id === queue.id ? { ...q, nextSequence: sequence + 1 } : q
  );

  const kioskTokenIds = input.fromKiosk
    ? [newToken.id, ...state.kioskTokenIds.filter((id) => id !== newToken.id)].slice(0, 10)
    : state.kioskTokenIds;

  return {
    ok: true,
    data: newToken,
    state: {
      ...state,
      queues: updatedQueues,
      tokens: [...state.tokens, newToken],
      kioskTokenIds,
    },
  };
}

export function callNext(
  state: QueueState,
  counterId: string,
  now: number = Date.now()
): EngineResult<Token> {
  const counter = state.counters.find((c) => c.id === counterId);
  if (!counter) {
    return { ok: false, error: 'Counter not found.', state };
  }

  if (counter.status !== 'ONLINE') {
    return { ok: false, error: `${counter.name} is paused. Set it Online to call the next customer.`, state };
  }

  const activeTokenOnCounter = state.tokens.find(
    (t) => t.status === 'SERVING' && (t.id === counter.currentTokenId || t.counterId === counter.id)
  );
  if (activeTokenOnCounter) {
    return {
      ok: false,
      error: `${counter.name} is currently serving ${activeTokenOnCounter.tokenNumber}. Complete, skip, or cancel first.`,
      state,
    };
  }

  if (counter.assignedQueueIds.length === 0) {
    return { ok: false, error: `${counter.name} has no assigned queues.`, state };
  }

  const assignedSet = new Set(counter.assignedQueueIds);
  const queueMap = new Map(state.queues.map((q) => [q.id, q]));

  const candidates = state.tokens
    .filter((t) => t.status === 'WAITING' && assignedSet.has(t.queueId))
    .sort((a, b) => {
      const qa = queueMap.get(a.queueId);
      const qb = queueMap.get(b.queueId);
      const priorityA = qa?.isPriority ? 1 : 0;
      const priorityB = qb?.isPriority ? 1 : 0;
      if (priorityA !== priorityB) return priorityB - priorityA;
      if (a.queuedAt !== b.queuedAt) return a.queuedAt - b.queuedAt;
      if (a.issuedAt !== b.issuedAt) return a.issuedAt - b.issuedAt;
      return a.sequence - b.sequence;
    });

  const nextToken = candidates[0];
  if (!nextToken) {
    return { ok: false, error: `No waiting customers in ${counter.name}'s assigned queues.`, state };
  }

  if (!canTransition(nextToken.status, 'SERVING')) {
    return { ok: false, error: `Invalid state transition for ${nextToken.tokenNumber}.`, state };
  }

  const calledToken: Token = {
    ...nextToken,
    status: 'SERVING',
    counterId: counter.id,
    calledAt: now,
    waitDurationMs: Math.max(0, now - nextToken.issuedAt),
  };

  return {
    ok: true,
    data: calledToken,
    state: {
      ...state,
      tokens: state.tokens.map((t) => (t.id === calledToken.id ? calledToken : t)),
      counters: state.counters.map((c) =>
        c.id === counter.id ? { ...c, currentTokenId: calledToken.id } : c
      ),
    },
  };
}

export function markServed(
  state: QueueState,
  tokenId: string,
  now: number = Date.now()
): EngineResult<Token> {
  const token = state.tokens.find((t) => t.id === tokenId);
  if (!token) {
    return { ok: false, error: 'Token not found.', state };
  }
  if (!canTransition(token.status, 'SERVED')) {
    return {
      ok: false,
      error: `Cannot mark ${token.tokenNumber} as served from ${token.status} state.`,
      state,
    };
  }

  const serviceDurationMs = Math.max(1_000, now - (token.calledAt ?? now));
  const updatedToken: Token = {
    ...token,
    status: 'SERVED',
    servedAt: now,
    serviceDurationMs,
  };

  return {
    ok: true,
    data: updatedToken,
    state: {
      ...state,
      tokens: state.tokens.map((t) => (t.id === token.id ? updatedToken : t)),
      counters: state.counters.map((c) =>
        c.currentTokenId === token.id || c.id === token.counterId
          ? { ...c, currentTokenId: null }
          : c
      ),
    },
  };
}

export function skipToken(
  state: QueueState,
  tokenId: string,
  now: number = Date.now()
): EngineResult<Token> {
  const token = state.tokens.find((t) => t.id === tokenId);
  if (!token) {
    return { ok: false, error: 'Token not found.', state };
  }
  if (!canTransition(token.status, 'SKIPPED')) {
    return {
      ok: false,
      error: `Cannot skip ${token.tokenNumber} from ${token.status} state.`,
      state,
    };
  }

  const updatedToken: Token = {
    ...token,
    status: 'SKIPPED',
    skippedAt: now,
  };

  return {
    ok: true,
    data: updatedToken,
    state: {
      ...state,
      tokens: state.tokens.map((t) => (t.id === token.id ? updatedToken : t)),
      counters: state.counters.map((c) =>
        c.currentTokenId === token.id || c.id === token.counterId
          ? { ...c, currentTokenId: null }
          : c
      ),
    },
  };
}

export function cancelToken(
  state: QueueState,
  tokenId: string,
  now: number = Date.now()
): EngineResult<Token> {
  const token = state.tokens.find((t) => t.id === tokenId);
  if (!token) {
    return { ok: false, error: 'Token not found.', state };
  }
  if (!canTransition(token.status, 'CANCELLED')) {
    return {
      ok: false,
      error: `${token.tokenNumber} is already ${token.status.toLowerCase()} and cannot be cancelled.`,
      state,
    };
  }

  const updatedToken: Token = {
    ...token,
    status: 'CANCELLED',
    cancelledAt: now,
  };

  return {
    ok: true,
    data: updatedToken,
    state: {
      ...state,
      tokens: state.tokens.map((t) => (t.id === token.id ? updatedToken : t)),
      counters: state.counters.map((c) =>
        c.currentTokenId === token.id ? { ...c, currentTokenId: null } : c
      ),
    },
  };
}

export function requeueToken(
  state: QueueState,
  tokenId: string,
  now: number = Date.now()
): EngineResult<Token> {
  const token = state.tokens.find((t) => t.id === tokenId);
  if (!token) {
    return { ok: false, error: 'Token not found.', state };
  }
  if (!canTransition(token.status, 'WAITING')) {
    return {
      ok: false,
      error: `Only skipped tokens can be re-queued (${token.tokenNumber} is ${token.status}).`,
      state,
    };
  }

  const updatedToken: Token = {
    ...token,
    status: 'WAITING',
    counterId: null,
    calledAt: null,
    skippedAt: null,
    queuedAt: now,
  };

  return {
    ok: true,
    data: updatedToken,
    state: {
      ...state,
      tokens: state.tokens.map((t) => (t.id === token.id ? updatedToken : t)),
    },
  };
}

export function simulateRush(
  state: QueueState,
  now: number = Date.now()
): EngineResult<Token[]> {
  if (state.queues.length === 0) {
    return { ok: false, error: 'Create at least one queue before simulating a rush.', state };
  }

  const batchCount = 7;
  let current = state;
  const created: Token[] = [];

  for (let i = 0; i < batchCount; i++) {
    const queue = current.queues[(current.rushIndex + i) % current.queues.length];
    const customerName = RUSH_NAMES[(current.rushIndex + i) % RUSH_NAMES.length];
    const res = issueToken(
      current,
      { queueId: queue.id, customerName, fromKiosk: false },
      now + i
    );
    if (res.ok) {
      current = res.state;
      created.push(res.data);
    }
  }

  current = {
    ...current,
    rushIndex: current.rushIndex + batchCount,
  };

  return {
    ok: true,
    data: created,
    state: current,
  };
}

export function resetDemo(now: number = Date.now()): EngineResult<QueueState> {
  const fresh = createSeedState(now);
  return {
    ok: true,
    data: fresh,
    state: fresh,
  };
}

export function getAnalytics(state: QueueState): QueueAnalytics {
  const servedTokens = state.tokens.filter((t) => t.status === 'SERVED');
  const waitingTokens = state.tokens.filter((t) => t.status === 'WAITING');
  const servingTokens = state.tokens.filter((t) => t.status === 'SERVING');
  const skippedTokens = state.tokens.filter((t) => t.status === 'SKIPPED');
  const cancelledTokens = state.tokens.filter((t) => t.status === 'CANCELLED');

  const validWaits = state.tokens
    .map((t) => t.waitDurationMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);

  const validServices = servedTokens
    .map((t) => t.serviceDurationMs)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);

  const avgWaitMs =
    validWaits.length > 0
      ? validWaits.reduce((sum, v) => sum + v, 0) / validWaits.length
      : null;

  const avgServiceMs =
    validServices.length > 0
      ? validServices.reduce((sum, v) => sum + v, 0) / validServices.length
      : null;

  return {
    totalServed: servedTokens.length,
    currentlyWaiting: waitingTokens.length,
    currentlyServing: servingTokens.length,
    skippedCount: skippedTokens.length,
    cancelledCount: cancelledTokens.length,
    avgWaitMs,
    avgServiceMs,
    onlineCounters: state.counters.filter((c) => c.status === 'ONLINE').length,
    totalCounters: state.counters.length,
    activeQueues: state.queues.length,
  };
}

export function loadPersistedState(now: number = Date.now()): QueueState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createSeedState(now);
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedState(now);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as QueueState;
    if (
      !parsed ||
      parsed.version !== STATE_VERSION ||
      !Array.isArray(parsed.queues) ||
      !Array.isArray(parsed.counters) ||
      !Array.isArray(parsed.tokens)
    ) {
      const seed = createSeedState(now);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return {
      ...parsed,
      kioskTokenIds: Array.isArray(parsed.kioskTokenIds) ? parsed.kioskTokenIds : [],
      rushIndex: typeof parsed.rushIndex === 'number' ? parsed.rushIndex : 0,
    };
  } catch {
    return createSeedState(now);
  }
}

export function savePersistedState(state: QueueState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export const QueueEngine = {
  loadState: loadPersistedState,
  saveState: savePersistedState,
  createQueue,
  updateQueue,
  createCounter,
  updateCounter,
  toggleCounterStatus,
  issueToken,
  callNext,
  markServed,
  skipToken,
  cancelToken,
  requeueToken,
  getWaitEstimate,
  getAnalytics,
  simulateRush,
  resetDemo,
};
