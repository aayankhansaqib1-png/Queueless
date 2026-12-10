import { createSeedStateV2 } from './seed.ts';
import type {
  BackendResult,
  CounterStatus,
  CreateCounterInput,
  CreateQueueInput,
  DiagnosticCheck,
  DiagnosticsReport,
  IssueTokenInput,
  QueueAnalytics,
  QueueStateV2,
  QueueToken,
  QueueWaitEstimate,
  ServiceCounter,
  ServiceQueue,
  TokenStatus,
  TokenWaitEstimate,
  UpdateCounterInput,
  UpdateQueueInput,
} from './types.ts';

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

export interface StatePersistenceAdapter {
  load: () => QueueStateV2;
  save: (state: QueueStateV2) => void;
}

class AsyncMutex {
  private chain: Promise<void> = Promise.resolve();

  runExclusive<T>(fn: () => Promise<T> | T): Promise<T> {
    const next = this.chain.then(() => fn());
    this.chain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

export function normalizePrefix(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
}

export function canTransition(from: TokenStatus, to: TokenStatus): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

function makeId(prefix: string, state: QueueStateV2, now: number): string {
  const count = state.tokens.length + state.queues.length + state.counters.length;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${now}-${count}-${rand}`;
}

export function getWaitingQueueTokens(state: QueueStateV2, queueId: string): QueueToken[] {
  return state.tokens
    .filter((t) => t.queueId === queueId && t.status === 'WAITING')
    .sort((a, b) => {
      if (a.issuedAt !== b.issuedAt) return a.issuedAt - b.issuedAt;
      return a.tokenNumber.localeCompare(b.tokenNumber);
    });
}

export function getOrderedWaitingTokens(state: QueueStateV2): QueueToken[] {
  const queueMap = new Map(state.queues.map((q) => [q.id, q]));
  return state.tokens
    .filter((t) => t.status === 'WAITING')
    .sort((a, b) => {
      const qa = queueMap.get(a.queueId);
      const qb = queueMap.get(b.queueId);
      const pa = qa?.isPriority ? 1 : 0;
      const pb = qb?.isPriority ? 1 : 0;
      if (pa !== pb) return pb - pa;
      if (a.issuedAt !== b.issuedAt) return a.issuedAt - b.issuedAt;
      return a.tokenNumber.localeCompare(b.tokenNumber);
    });
}

function formatWaitLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Next up';
  if (seconds < 60) return '< 1 min';
  const mins = Math.max(1, Math.round(seconds / 60));
  return `~${mins} min`;
}

function getSharedPriorityAhead(
  state: QueueStateV2,
  queue: ServiceQueue,
  activeCounters: ServiceCounter[]
): number {
  if (queue.isPriority || activeCounters.length === 0) return 0;
  const queueMap = new Map(state.queues.map((q) => [q.id, q]));
  const sharedPriorityQueueIds = new Set<string>();

  for (const counter of activeCounters) {
    for (const qId of counter.assignedQueueIds) {
      const assignedQueue = queueMap.get(qId);
      if (assignedQueue && assignedQueue.isPriority && assignedQueue.id !== queue.id) {
        sharedPriorityQueueIds.add(assignedQueue.id);
      }
    }
  }

  if (sharedPriorityQueueIds.size === 0) return 0;
  return state.tokens.filter(
    (t) => t.status === 'WAITING' && sharedPriorityQueueIds.has(t.queueId)
  ).length;
}

function getAverageServiceSeconds(
  activeCounters: ServiceCounter[],
  fallbackSeconds: number
): number {
  const safeFallback =
    Number.isFinite(fallbackSeconds) && fallbackSeconds > 0 ? fallbackSeconds : 180;
  if (activeCounters.length === 0) return safeFallback;

  const perCounter = activeCounters.map((c) =>
    c.servedCount > 0 &&
    Number.isFinite(c.rollingAvgServiceSeconds) &&
    c.rollingAvgServiceSeconds > 0
      ? c.rollingAvgServiceSeconds
      : safeFallback
  );

  const sum = perCounter.reduce((acc, v) => acc + v, 0);
  const avg = sum / activeCounters.length;
  return Number.isFinite(avg) && avg > 0 ? avg : safeFallback;
}

export function getTokenWaitEstimate(
  state: QueueStateV2,
  tokenId: string
): TokenWaitEstimate {
  const token = state.tokens.find((t) => t.id === tokenId);
  if (!token || token.status !== 'WAITING') {
    return {
      status: 'NOT_WAITING',
      estimatedWaitSeconds: null,
      positionAhead: 0,
      activeCounterCount: 0,
      avgServiceSeconds: null,
      label: 'Not waiting',
    };
  }

  const queue = state.queues.find((q) => q.id === token.queueId);
  if (!queue) {
    return {
      status: 'COUNTERS_PAUSED',
      estimatedWaitSeconds: null,
      positionAhead: 0,
      activeCounterCount: 0,
      avgServiceSeconds: null,
      label: 'Counters paused',
    };
  }

  const waitingInQueue = getWaitingQueueTokens(state, queue.id);
  const idx = waitingInQueue.findIndex((t) => t.id === token.id);
  const sameQueueAhead = idx >= 0 ? idx : 0;

  const activeCounters = state.counters.filter(
    (c) => c.status === 'ONLINE' && c.assignedQueueIds.includes(queue.id)
  );

  const priorityAhead = getSharedPriorityAhead(state, queue, activeCounters);
  const positionAhead = Math.max(0, sameQueueAhead + priorityAhead);

  if (activeCounters.length === 0) {
    return {
      status: 'COUNTERS_PAUSED',
      estimatedWaitSeconds: null,
      positionAhead,
      activeCounterCount: 0,
      avgServiceSeconds: null,
      label: 'Counters paused',
    };
  }

  const avgServiceSeconds = getAverageServiceSeconds(
    activeCounters,
    queue.defaultServiceSeconds
  );
  const hasIdleCounter = activeCounters.some((c) => !c.currentTokenId);

  let estimatedWaitSeconds: number;
  if (positionAhead === 0 && hasIdleCounter) {
    estimatedWaitSeconds = 0;
  } else {
    const raw = ((positionAhead + 1) / activeCounters.length) * avgServiceSeconds;
    estimatedWaitSeconds =
      Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
  }

  return {
    status: 'AVAILABLE',
    estimatedWaitSeconds,
    positionAhead,
    activeCounterCount: activeCounters.length,
    avgServiceSeconds: Math.round(avgServiceSeconds),
    label: formatWaitLabel(estimatedWaitSeconds),
  };
}

export function getQueueWaitEstimate(
  state: QueueStateV2,
  queueId: string
): QueueWaitEstimate {
  const queue = state.queues.find((q) => q.id === queueId);
  if (!queue) {
    return {
      status: 'COUNTERS_PAUSED',
      estimatedWaitSeconds: null,
      waitingCount: 0,
      activeCounterCount: 0,
      avgServiceSeconds: null,
      label: 'Counters paused',
    };
  }

  const waitingCount = getWaitingQueueTokens(state, queue.id).length;
  const activeCounters = state.counters.filter(
    (c) => c.status === 'ONLINE' && c.assignedQueueIds.includes(queue.id)
  );

  if (activeCounters.length === 0) {
    return {
      status: 'COUNTERS_PAUSED',
      estimatedWaitSeconds: null,
      waitingCount,
      activeCounterCount: 0,
      avgServiceSeconds: null,
      label: 'Counters paused',
    };
  }

  const priorityAhead = getSharedPriorityAhead(state, queue, activeCounters);
  const effectiveAhead = Math.max(0, waitingCount + priorityAhead);
  const avgServiceSeconds = getAverageServiceSeconds(
    activeCounters,
    queue.defaultServiceSeconds
  );
  const hasIdleCounter = activeCounters.some((c) => !c.currentTokenId);

  let estimatedWaitSeconds: number;
  if (effectiveAhead === 0 && hasIdleCounter) {
    estimatedWaitSeconds = 0;
  } else {
    const raw = ((effectiveAhead + 1) / activeCounters.length) * avgServiceSeconds;
    estimatedWaitSeconds =
      Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
  }

  return {
    status: 'AVAILABLE',
    estimatedWaitSeconds,
    waitingCount,
    activeCounterCount: activeCounters.length,
    avgServiceSeconds: Math.round(avgServiceSeconds),
    label: formatWaitLabel(estimatedWaitSeconds),
  };
}

export function getAnalytics(state: QueueStateV2): QueueAnalytics {
  const servedTokens = state.tokens.filter((t) => t.status === 'SERVED');
  const waitingTokens = state.tokens.filter((t) => t.status === 'WAITING');
  const servingTokens = state.tokens.filter((t) => t.status === 'SERVING');
  const skippedTokens = state.tokens.filter((t) => t.status === 'SKIPPED');
  const cancelledTokens = state.tokens.filter((t) => t.status === 'CANCELLED');

  const validWaits = state.tokens
    .map((t) => t.waitDurationSeconds)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);

  const validServices = servedTokens
    .map((t) => t.serviceDurationSeconds)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);

  const avgWaitSeconds =
    validWaits.length > 0
      ? Math.round(validWaits.reduce((sum, v) => sum + v, 0) / validWaits.length)
      : null;

  const avgServiceSeconds =
    validServices.length > 0
      ? Math.round(validServices.reduce((sum, v) => sum + v, 0) / validServices.length)
      : null;

  return {
    totalServed: servedTokens.length,
    currentlyWaiting: waitingTokens.length,
    currentlyServing: servingTokens.length,
    skippedCount: skippedTokens.length,
    cancelledCount: cancelledTokens.length,
    avgWaitSeconds,
    avgServiceSeconds,
    onlineCounters: state.counters.filter((c) => c.status === 'ONLINE').length,
    totalCounters: state.counters.length,
    activeQueues: state.queues.filter((q) => q.isActive).length,
  };
}

export class QueueBackend {
  private state: QueueStateV2;
  private readonly mutex = new AsyncMutex();
  private readonly persistence?: StatePersistenceAdapter;

  constructor(initialState?: QueueStateV2, persistence?: StatePersistenceAdapter) {
    this.persistence = persistence;
    this.state = initialState ?? (persistence ? persistence.load() : createSeedStateV2());
  }

  private commit(nextState: QueueStateV2): QueueStateV2 {
    this.state = nextState;
    if (this.persistence) {
      this.persistence.save(nextState);
    }
    return nextState;
  }

  async getState(): Promise<QueueStateV2> {
    if (this.persistence) {
      this.state = this.persistence.load();
    }
    return this.state;
  }

  async getAnalytics(): Promise<QueueAnalytics> {
    const s = await this.getState();
    return getAnalytics(s);
  }

  async createQueue(
    input: CreateQueueInput,
    now: number = Date.now()
  ): Promise<BackendResult<ServiceQueue>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const name = input.name.trim();
      const prefix = normalizePrefix(input.prefix);
      const defaultServiceSeconds = Math.round(Number(input.defaultServiceSeconds));

      if (!name) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Queue name is required.',
          state,
        };
      }
      if (!prefix || !/^[A-Z0-9]{1,3}$/.test(prefix)) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Queue prefix must be 1–3 uppercase alphanumeric characters.',
          state,
        };
      }
      if (
        !Number.isFinite(defaultServiceSeconds) ||
        defaultServiceSeconds < 30 ||
        defaultServiceSeconds > 7200
      ) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Baseline service duration must be between 1 and 120 minutes.',
          state,
        };
      }
      if (state.queues.some((q) => q.name.toLowerCase() === name.toLowerCase())) {
        return {
          ok: false,
          code: 'CONFLICT',
          message: `A queue named "${name}" already exists.`,
          state,
        };
      }
      if (state.queues.some((q) => q.prefix.toUpperCase() === prefix)) {
        return {
          ok: false,
          code: 'CONFLICT',
          message: `Prefix "${prefix}" is already in use by another queue.`,
          state,
        };
      }

      const newQueue: ServiceQueue = {
        id: makeId('q', state, now),
        name,
        prefix,
        isPriority: Boolean(input.isPriority),
        defaultServiceSeconds,
        nextSequence: 101,
        isActive: true,
        createdAt: now,
      };

      const nextState = this.commit({
        ...state,
        queues: [...state.queues, newQueue],
        lastUpdatedAt: now,
      });

      return { ok: true, data: newQueue, state: nextState };
    });
  }

  async updateQueue(
    input: UpdateQueueInput,
    now: number = Date.now()
  ): Promise<BackendResult<ServiceQueue>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const existing = state.queues.find((q) => q.id === input.id);
      if (!existing) {
        return { ok: false, code: 'NOT_FOUND', message: 'Queue not found.', state };
      }

      const name = input.name.trim();
      const prefix = normalizePrefix(input.prefix);
      const defaultServiceSeconds = Math.round(Number(input.defaultServiceSeconds));

      if (!name) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Queue name is required.',
          state,
        };
      }
      if (!prefix || !/^[A-Z0-9]{1,3}$/.test(prefix)) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Queue prefix must be 1–3 uppercase alphanumeric characters.',
          state,
        };
      }
      if (
        !Number.isFinite(defaultServiceSeconds) ||
        defaultServiceSeconds < 30 ||
        defaultServiceSeconds > 7200
      ) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Baseline service duration must be between 1 and 120 minutes.',
          state,
        };
      }
      if (
        state.queues.some(
          (q) => q.id !== input.id && q.name.toLowerCase() === name.toLowerCase()
        )
      ) {
        return {
          ok: false,
          code: 'CONFLICT',
          message: `A queue named "${name}" already exists.`,
          state,
        };
      }
      if (
        state.queues.some(
          (q) => q.id !== input.id && q.prefix.toUpperCase() === prefix
        )
      ) {
        return {
          ok: false,
          code: 'CONFLICT',
          message: `Prefix "${prefix}" is already in use by another queue.`,
          state,
        };
      }

      const updated: ServiceQueue = {
        ...existing,
        name,
        prefix,
        isPriority: Boolean(input.isPriority),
        defaultServiceSeconds,
        isActive: input.isActive !== undefined ? Boolean(input.isActive) : existing.isActive,
      };

      const nextState = this.commit({
        ...state,
        queues: state.queues.map((q) => (q.id === input.id ? updated : q)),
        lastUpdatedAt: now,
      });

      return { ok: true, data: updated, state: nextState };
    });
  }

  async toggleQueueActive(
    queueId: string,
    isActive?: boolean,
    now: number = Date.now()
  ): Promise<BackendResult<ServiceQueue>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const existing = state.queues.find((q) => q.id === queueId);
      if (!existing) {
        return { ok: false, code: 'NOT_FOUND', message: 'Queue not found.', state };
      }

      const updated: ServiceQueue = {
        ...existing,
        isActive: isActive !== undefined ? isActive : !existing.isActive,
      };

      const nextState = this.commit({
        ...state,
        queues: state.queues.map((q) => (q.id === queueId ? updated : q)),
        lastUpdatedAt: now,
      });

      return { ok: true, data: updated, state: nextState };
    });
  }

  async deleteQueue(
    queueId: string,
    now: number = Date.now()
  ): Promise<BackendResult<{ deletedId: string }>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const existing = state.queues.find((q) => q.id === queueId);
      if (!existing) {
        return { ok: false, code: 'NOT_FOUND', message: 'Queue not found.', state };
      }

      const hasActiveTokens = state.tokens.some(
        (t) =>
          t.queueId === queueId && (t.status === 'WAITING' || t.status === 'SERVING')
      );
      if (hasActiveTokens) {
        return {
          ok: false,
          code: 'QUEUE_HAS_ACTIVE_TOKENS',
          message: `Cannot delete "${existing.name}" while tokens are WAITING or SERVING. Archive it instead.`,
          state,
        };
      }

      const nextState = this.commit({
        ...state,
        queues: state.queues.filter((q) => q.id !== queueId),
        counters: state.counters.map((c) => ({
          ...c,
          assignedQueueIds: c.assignedQueueIds.filter((id) => id !== queueId),
        })),
        lastUpdatedAt: now,
      });

      return { ok: true, data: { deletedId: queueId }, state: nextState };
    });
  }

  async createCounter(
    input: CreateCounterInput,
    now: number = Date.now()
  ): Promise<BackendResult<ServiceCounter>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const name = input.name.trim();
      if (!name) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Counter name is required.',
          state,
        };
      }

      const validQueueIds = new Set(state.queues.map((q) => q.id));
      const assignedQueueIds = Array.from(
        new Set(input.assignedQueueIds.filter((id) => validQueueIds.has(id)))
      );

      if (assignedQueueIds.length === 0) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Assign at least one service queue to this counter.',
          state,
        };
      }

      const firstQueue = state.queues.find((q) => q.id === assignedQueueIds[0]);
      const newCounter: ServiceCounter = {
        id: makeId('c', state, now),
        name,
        status: input.status ?? 'ONLINE',
        assignedQueueIds,
        currentTokenId: null,
        servedCount: 0,
        totalServiceSeconds: 0,
        rollingAvgServiceSeconds: firstQueue?.defaultServiceSeconds ?? 180,
        createdAt: now,
      };

      const nextState = this.commit({
        ...state,
        counters: [...state.counters, newCounter],
        lastUpdatedAt: now,
      });

      return { ok: true, data: newCounter, state: nextState };
    });
  }

  async updateCounter(
    input: UpdateCounterInput,
    now: number = Date.now()
  ): Promise<BackendResult<ServiceCounter>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const existing = state.counters.find((c) => c.id === input.id);
      if (!existing) {
        return { ok: false, code: 'NOT_FOUND', message: 'Counter not found.', state };
      }

      const name = input.name.trim();
      if (!name) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Counter name is required.',
          state,
        };
      }

      const validQueueIds = new Set(state.queues.map((q) => q.id));
      const assignedQueueIds = Array.from(
        new Set(input.assignedQueueIds.filter((id) => validQueueIds.has(id)))
      );

      if (assignedQueueIds.length === 0) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Assign at least one service queue to this counter.',
          state,
        };
      }

      const updated: ServiceCounter = {
        ...existing,
        name,
        status: input.status,
        assignedQueueIds,
      };

      const nextState = this.commit({
        ...state,
        counters: state.counters.map((c) => (c.id === input.id ? updated : c)),
        lastUpdatedAt: now,
      });

      return { ok: true, data: updated, state: nextState };
    });
  }

  async toggleCounterStatus(
    counterId: string,
    nextStatus?: CounterStatus,
    now: number = Date.now()
  ): Promise<BackendResult<ServiceCounter>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const counter = state.counters.find((c) => c.id === counterId);
      if (!counter) {
        return { ok: false, code: 'NOT_FOUND', message: 'Counter not found.', state };
      }

      const status: CounterStatus =
        nextStatus ?? (counter.status === 'ONLINE' ? 'PAUSED' : 'ONLINE');
      const updated: ServiceCounter = { ...counter, status };

      const nextState = this.commit({
        ...state,
        counters: state.counters.map((c) => (c.id === counterId ? updated : c)),
        lastUpdatedAt: now,
      });

      return { ok: true, data: updated, state: nextState };
    });
  }

  async issueToken(
    input: IssueTokenInput,
    now: number = Date.now()
  ): Promise<BackendResult<QueueToken>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const queue = state.queues.find((q) => q.id === input.queueId);
      if (!queue) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          message: 'Selected service queue does not exist.',
          state,
        };
      }
      if (!queue.isActive) {
        return {
          ok: false,
          code: 'QUEUE_INACTIVE',
          message: `${queue.name} is archived and cannot issue new tokens.`,
          state,
        };
      }

      const sequence = queue.nextSequence;
      const tokenNumber = `${queue.prefix}-${sequence}`;
      const customerName = input.customerName?.trim() || 'Walk-in Guest';

      const newToken: QueueToken = {
        id: makeId('tok', state, now),
        tokenNumber,
        queueId: queue.id,
        customerName,
        status: 'WAITING',
        counterId: null,
        issuedAt: now,
        calledAt: null,
        completedAt: null,
        waitDurationSeconds: null,
        serviceDurationSeconds: null,
        version: 1,
      };

      const updatedQueues = state.queues.map((q) =>
        q.id === queue.id ? { ...q, nextSequence: sequence + 1 } : q
      );

      const kioskTokenIds = input.fromKiosk
        ? [newToken.id, ...state.kioskTokenIds.filter((id) => id !== newToken.id)].slice(0, 10)
        : state.kioskTokenIds;

      const nextState = this.commit({
        ...state,
        queues: updatedQueues,
        tokens: [...state.tokens, newToken],
        kioskTokenIds,
        lastUpdatedAt: now,
      });

      return { ok: true, data: newToken, state: nextState };
    });
  }

  async callNext(
    counterId: string,
    now: number = Date.now()
  ): Promise<BackendResult<QueueToken>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const counter = state.counters.find((c) => c.id === counterId);
      if (!counter) {
        return { ok: false, code: 'NOT_FOUND', message: 'Counter not found.', state };
      }
      if (counter.status !== 'ONLINE') {
        return {
          ok: false,
          code: 'COUNTER_PAUSED',
          message: `${counter.name} is paused. Switch it Online before calling next.`,
          state,
        };
      }
      if (counter.assignedQueueIds.length === 0) {
        return {
          ok: false,
          code: 'VALIDATION_ERROR',
          message: `${counter.name} has no assigned queues.`,
          state,
        };
      }

      const activeToken = state.tokens.find(
        (t) =>
          t.status === 'SERVING' &&
          (t.id === counter.currentTokenId || t.counterId === counter.id)
      );
      if (counter.currentTokenId || activeToken) {
        return {
          ok: false,
          code: 'COUNTER_BUSY',
          message: `${counter.name} is already serving ${activeToken?.tokenNumber ?? 'a customer'}. Finish, skip, or cancel first.`,
          state,
        };
      }

      const assignedSet = new Set(counter.assignedQueueIds);
      const queueMap = new Map(state.queues.map((q) => [q.id, q]));

      const candidates = state.tokens
        .filter((t) => t.status === 'WAITING' && assignedSet.has(t.queueId))
        .sort((a, b) => {
          const qa = queueMap.get(a.queueId);
          const qb = queueMap.get(b.queueId);
          const pa = qa?.isPriority ? 1 : 0;
          const pb = qb?.isPriority ? 1 : 0;
          if (pa !== pb) return pb - pa;
          if (a.issuedAt !== b.issuedAt) return a.issuedAt - b.issuedAt;
          return a.tokenNumber.localeCompare(b.tokenNumber);
        });

      const nextToken = candidates[0];
      if (!nextToken) {
        return {
          ok: false,
          code: 'NO_WAITING_TOKENS',
          message: `No waiting customers in ${counter.name}'s assigned queues.`,
          state,
        };
      }

      if (!canTransition(nextToken.status, 'SERVING')) {
        return {
          ok: false,
          code: 'INVALID_TRANSITION',
          message: `Invalid state transition for ${nextToken.tokenNumber}.`,
          state,
        };
      }

      const calledToken: QueueToken = {
        ...nextToken,
        status: 'SERVING',
        counterId: counter.id,
        calledAt: now,
        waitDurationSeconds: Math.max(0, Math.round((now - nextToken.issuedAt) / 1000)),
        version: nextToken.version + 1,
      };

      const nextState = this.commit({
        ...state,
        tokens: state.tokens.map((t) => (t.id === calledToken.id ? calledToken : t)),
        counters: state.counters.map((c) =>
          c.id === counter.id ? { ...c, currentTokenId: calledToken.id } : c
        ),
        lastUpdatedAt: now,
      });

      return { ok: true, data: calledToken, state: nextState };
    });
  }

  async markServed(
    tokenId: string,
    expectedVersion?: number,
    now: number = Date.now()
  ): Promise<BackendResult<QueueToken>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const token = state.tokens.find((t) => t.id === tokenId);
      if (!token) {
        return { ok: false, code: 'NOT_FOUND', message: 'Token not found.', state };
      }
      if (expectedVersion !== undefined && token.version !== expectedVersion) {
        return {
          ok: false,
          code: 'VERSION_MISMATCH',
          message: `${token.tokenNumber} was already updated in another session.`,
          state,
        };
      }
      if (!canTransition(token.status, 'SERVED')) {
        return {
          ok: false,
          code: 'INVALID_TRANSITION',
          message: `Cannot mark ${token.tokenNumber} as served from ${token.status} state.`,
          state,
        };
      }

      const serviceDurationSeconds = Math.max(
        5,
        Math.round((now - (token.calledAt ?? now)) / 1000)
      );

      const updatedToken: QueueToken = {
        ...token,
        status: 'SERVED',
        completedAt: now,
        serviceDurationSeconds,
        version: token.version + 1,
      };

      const updatedCounters = state.counters.map((c) => {
        const isBoundCounter = c.id === token.counterId || c.currentTokenId === token.id;
        if (!isBoundCounter) return c;

        const nextServedCount = c.servedCount + 1;
        const nextTotalSeconds = c.totalServiceSeconds + serviceDurationSeconds;
        let nextRollingAvg: number;

        if (nextServedCount === 1) {
          nextRollingAvg = serviceDurationSeconds;
        } else {
          const historicalMean = nextTotalSeconds / nextServedCount;
          const ema = 0.35 * serviceDurationSeconds + 0.65 * c.rollingAvgServiceSeconds;
          nextRollingAvg = Math.max(5, Math.round(0.5 * ema + 0.5 * historicalMean));
        }

        return {
          ...c,
          currentTokenId: null,
          servedCount: nextServedCount,
          totalServiceSeconds: nextTotalSeconds,
          rollingAvgServiceSeconds: nextRollingAvg,
        };
      });

      const nextState = this.commit({
        ...state,
        tokens: state.tokens.map((t) => (t.id === token.id ? updatedToken : t)),
        counters: updatedCounters,
        lastUpdatedAt: now,
      });

      return { ok: true, data: updatedToken, state: nextState };
    });
  }

  async skipToken(
    tokenId: string,
    expectedVersion?: number,
    now: number = Date.now()
  ): Promise<BackendResult<QueueToken>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const token = state.tokens.find((t) => t.id === tokenId);
      if (!token) {
        return { ok: false, code: 'NOT_FOUND', message: 'Token not found.', state };
      }
      if (expectedVersion !== undefined && token.version !== expectedVersion) {
        return {
          ok: false,
          code: 'VERSION_MISMATCH',
          message: `${token.tokenNumber} was already updated in another session.`,
          state,
        };
      }
      if (!canTransition(token.status, 'SKIPPED')) {
        return {
          ok: false,
          code: 'INVALID_TRANSITION',
          message: `Cannot skip ${token.tokenNumber} from ${token.status} state.`,
          state,
        };
      }

      const updatedToken: QueueToken = {
        ...token,
        status: 'SKIPPED',
        completedAt: now,
        version: token.version + 1,
      };

      const nextState = this.commit({
        ...state,
        tokens: state.tokens.map((t) => (t.id === token.id ? updatedToken : t)),
        counters: state.counters.map((c) =>
          c.currentTokenId === token.id || c.id === token.counterId
            ? { ...c, currentTokenId: null }
            : c
        ),
        lastUpdatedAt: now,
      });

      return { ok: true, data: updatedToken, state: nextState };
    });
  }

  async cancelToken(
    tokenId: string,
    expectedVersion?: number,
    now: number = Date.now()
  ): Promise<BackendResult<QueueToken>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const token = state.tokens.find((t) => t.id === tokenId);
      if (!token) {
        return { ok: false, code: 'NOT_FOUND', message: 'Token not found.', state };
      }
      if (expectedVersion !== undefined && token.version !== expectedVersion) {
        return {
          ok: false,
          code: 'VERSION_MISMATCH',
          message: `${token.tokenNumber} was already updated in another session.`,
          state,
        };
      }
      if (!canTransition(token.status, 'CANCELLED')) {
        return {
          ok: false,
          code: 'INVALID_TRANSITION',
          message: `${token.tokenNumber} is already ${token.status.toLowerCase()} and cannot be cancelled.`,
          state,
        };
      }

      const updatedToken: QueueToken = {
        ...token,
        status: 'CANCELLED',
        completedAt: now,
        version: token.version + 1,
      };

      const nextState = this.commit({
        ...state,
        tokens: state.tokens.map((t) => (t.id === token.id ? updatedToken : t)),
        counters: state.counters.map((c) =>
          c.currentTokenId === token.id ? { ...c, currentTokenId: null } : c
        ),
        lastUpdatedAt: now,
      });

      return { ok: true, data: updatedToken, state: nextState };
    });
  }

  async requeueToken(
    tokenId: string,
    expectedVersion?: number,
    now: number = Date.now()
  ): Promise<BackendResult<QueueToken>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const token = state.tokens.find((t) => t.id === tokenId);
      if (!token) {
        return { ok: false, code: 'NOT_FOUND', message: 'Token not found.', state };
      }
      if (expectedVersion !== undefined && token.version !== expectedVersion) {
        return {
          ok: false,
          code: 'VERSION_MISMATCH',
          message: `${token.tokenNumber} was already updated in another session.`,
          state,
        };
      }
      if (!canTransition(token.status, 'WAITING')) {
        return {
          ok: false,
          code: 'INVALID_TRANSITION',
          message: `Only skipped tokens can be re-queued (${token.tokenNumber} is ${token.status}).`,
          state,
        };
      }

      const updatedToken: QueueToken = {
        ...token,
        status: 'WAITING',
        counterId: null,
        calledAt: null,
        completedAt: null,
        issuedAt: now,
        version: token.version + 1,
      };

      const nextState = this.commit({
        ...state,
        tokens: state.tokens.map((t) => (t.id === token.id ? updatedToken : t)),
        lastUpdatedAt: now,
      });

      return { ok: true, data: updatedToken, state: nextState };
    });
  }

  async simulateRush(now: number = Date.now()): Promise<BackendResult<QueueToken[]>> {
    return this.mutex.runExclusive(() => {
      const state = this.persistence ? this.persistence.load() : this.state;
      const activeQueues = state.queues.filter((q) => q.isActive);
      if (activeQueues.length === 0) {
        return {
          ok: false,
          code: 'QUEUE_INACTIVE',
          message: 'No active queues available for simulating a rush.',
          state,
        };
      }

      const batchCount = 7;
      let currentQueues = [...state.queues];
      const newTokens: QueueToken[] = [];

      for (let i = 0; i < batchCount; i++) {
        const targetQueue = activeQueues[(state.rushIndex + i) % activeQueues.length];
        const qIdx = currentQueues.findIndex((q) => q.id === targetQueue.id);
        const q = currentQueues[qIdx];
        const sequence = q.nextSequence;
        currentQueues[qIdx] = { ...q, nextSequence: sequence + 1 };

        const customerName = RUSH_NAMES[(state.rushIndex + i) % RUSH_NAMES.length];
        newTokens.push({
          id: makeId('tok-rush', state, now + i),
          tokenNumber: `${q.prefix}-${sequence}`,
          queueId: q.id,
          customerName,
          status: 'WAITING',
          counterId: null,
          issuedAt: now + i,
          calledAt: null,
          completedAt: null,
          waitDurationSeconds: null,
          serviceDurationSeconds: null,
          version: 1,
        });
      }

      const nextState = this.commit({
        ...state,
        queues: currentQueues,
        tokens: [...state.tokens, ...newTokens],
        rushIndex: state.rushIndex + batchCount,
        lastUpdatedAt: now,
      });

      return { ok: true, data: newTokens, state: nextState };
    });
  }

  async resetDemo(now: number = Date.now()): Promise<BackendResult<QueueStateV2>> {
    return this.mutex.runExclusive(() => {
      const fresh = this.commit(createSeedStateV2(now));
      return { ok: true, data: fresh, state: fresh };
    });
  }
}

export async function runBackendDiagnostics(): Promise<DiagnosticsReport> {
  const base = 1_700_000_000_000;
  const checks: DiagnosticCheck[] = [];

  // 1. Unique sequential token generation
  const seqBackend = new QueueBackend(createSeedStateV2(base));
  const qRes = await seqBackend.createQueue(
    { name: 'Diag Queue', prefix: 'DG', isPriority: false, defaultServiceSeconds: 120 },
    base + 1
  );
  let seqOk = false;
  let seqDetail = 'Queue creation failed';
  if (qRes.ok) {
    const t1 = await seqBackend.issueToken({ queueId: qRes.data.id, customerName: 'One' }, base + 2);
    const t2 = await seqBackend.issueToken({ queueId: qRes.data.id, customerName: 'Two' }, base + 3);
    if (t1.ok && t2.ok && t1.data.tokenNumber === 'DG-101' && t2.data.tokenNumber === 'DG-102') {
      seqOk = true;
      seqDetail = 'Issued DG-101 → DG-102 atomically with zero collisions.';
    }
  }
  checks.push({
    id: 'unique-tokens',
    name: 'Monotonic Unique Tokens',
    passed: seqOk,
    detail: seqDetail,
  });

  // 2. Concurrent callNext mutex lock check
  const lockState = createSeedStateV2(base);
  // Make Counter 1 idle so both Counter 1 and Counter 3 compete concurrently
  lockState.counters[0] = { ...lockState.counters[0], currentTokenId: null };
  lockState.tokens = lockState.tokens.map((t) =>
    t.id === 'tok-a-102' ? { ...t, status: 'SERVED', completedAt: base } : t
  );
  const lockBackend = new QueueBackend(lockState);
  const [c1, c3] = await Promise.all([
    lockBackend.callNext('c-1', base + 100),
    lockBackend.callNext('c-3', base + 100),
  ]);
  const lockPassed =
    c1.ok &&
    c3.ok &&
    c1.data.id !== c3.data.id &&
    c1.data.tokenNumber !== c3.data.tokenNumber;
  checks.push({
    id: 'concurrent-callnext',
    name: 'Concurrent Call-Next Mutex Lock',
    passed: lockPassed,
    detail: lockPassed
      ? `Counter 1 claimed ${c1.ok ? c1.data.tokenNumber : ''}, Counter 3 claimed ${c3.ok ? c3.data.tokenNumber : ''} without overlap.`
      : 'Concurrent callNext claimed duplicate or failed.',
  });

  // 3. Duplicate-processing / terminal state rejection
  const dupBackend = new QueueBackend(createSeedStateV2(base));
  const serve1 = await dupBackend.markServed('tok-a-102', undefined, base + 90_000);
  const serve2 = await dupBackend.markServed('tok-a-102', undefined, base + 91_000);
  const cancelServed = await dupBackend.cancelToken('tok-a-102', undefined, base + 92_000);
  const dupPassed =
    serve1.ok &&
    !serve2.ok &&
    serve2.code === 'INVALID_TRANSITION' &&
    !cancelServed.ok &&
    cancelServed.code === 'INVALID_TRANSITION';
  checks.push({
    id: 'duplicate-rejection',
    name: 'Terminal State & Duplicate Rejection',
    passed: dupPassed,
    detail: dupPassed
      ? 'Rejected duplicate SERVED and post-terminal CANCELLED with INVALID_TRANSITION.'
      : 'Failed to reject duplicate terminal processing.',
  });

  // 4. Wait-time estimation & paused-counter guard
  const waitBackend = new QueueBackend(createSeedStateV2(base));
  const estOnline = getQueueWaitEstimate(await waitBackend.getState(), 'q-billing');
  await waitBackend.toggleCounterStatus('c-2', 'PAUSED', base + 100);
  const estPaused = getQueueWaitEstimate(await waitBackend.getState(), 'q-billing');
  const waitPassed =
    estOnline.status === 'AVAILABLE' &&
    typeof estOnline.estimatedWaitSeconds === 'number' &&
    Number.isFinite(estOnline.estimatedWaitSeconds) &&
    estOnline.estimatedWaitSeconds >= 0 &&
    estPaused.status === 'COUNTERS_PAUSED' &&
    estPaused.estimatedWaitSeconds === null;
  checks.push({
    id: 'wait-math',
    name: 'Wait Estimation & Paused Guard',
    passed: waitPassed,
    detail: waitPassed
      ? `Online estimate ${estOnline.estimatedWaitSeconds}s; paused state returned COUNTERS_PAUSED safely.`
      : 'Wait estimator returned invalid numeric or missing paused state.',
  });

  return {
    passedAll: checks.every((c) => c.passed),
    ranAt: Date.now(),
    checks,
  };
}
