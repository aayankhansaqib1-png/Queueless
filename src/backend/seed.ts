import type { CounterStatus, QueueStateV2, QueueToken, ServiceCounter, ServiceQueue } from './types.ts';

export const SCHEMA_VERSION = 2;
export const STORAGE_KEY_V2 = 'queueless_v2';
export const LEGACY_STORAGE_KEY_V1 = 'queueless_state_v1';

export function createSeedStateV2(now: number = Date.now()): QueueStateV2 {
  const min = 60_000;
  const sec = 1_000;

  return {
    schemaVersion: SCHEMA_VERSION,
    queues: [
      {
        id: 'q-general',
        name: 'General Inquiry',
        prefix: 'A',
        isPriority: false,
        defaultServiceSeconds: 180,
        nextSequence: 105,
        isActive: true,
        createdAt: now - 45 * min,
      },
      {
        id: 'q-billing',
        name: 'Fee & Billing',
        prefix: 'B',
        isPriority: false,
        defaultServiceSeconds: 240,
        nextSequence: 104,
        isActive: true,
        createdAt: now - 45 * min,
      },
      {
        id: 'q-priority',
        name: 'Priority Desk',
        prefix: 'C',
        isPriority: true,
        defaultServiceSeconds: 120,
        nextSequence: 103,
        isActive: true,
        createdAt: now - 45 * min,
      },
    ],
    counters: [
      {
        id: 'c-1',
        name: 'Counter 1',
        status: 'ONLINE',
        assignedQueueIds: ['q-general', 'q-priority'],
        currentTokenId: 'tok-a-102',
        servedCount: 1,
        totalServiceSeconds: 160,
        rollingAvgServiceSeconds: 160,
        createdAt: now - 45 * min,
      },
      {
        id: 'c-2',
        name: 'Counter 2',
        status: 'ONLINE',
        assignedQueueIds: ['q-billing'],
        currentTokenId: 'tok-b-102',
        servedCount: 0,
        totalServiceSeconds: 0,
        rollingAvgServiceSeconds: 240,
        createdAt: now - 45 * min,
      },
      {
        id: 'c-3',
        name: 'Counter 3',
        status: 'ONLINE',
        assignedQueueIds: ['q-priority', 'q-general'],
        currentTokenId: null,
        servedCount: 1,
        totalServiceSeconds: 115,
        rollingAvgServiceSeconds: 115,
        createdAt: now - 45 * min,
      },
    ],
    tokens: [
      {
        id: 'tok-a-101',
        tokenNumber: 'A-101',
        queueId: 'q-general',
        customerName: 'Jordan Vance',
        status: 'SERVED',
        counterId: 'c-1',
        issuedAt: now - 16 * min,
        calledAt: now - 12 * min,
        completedAt: now - 9 * min - 20 * sec,
        waitDurationSeconds: 240,
        serviceDurationSeconds: 160,
        version: 3,
      },
      {
        id: 'tok-c-101',
        tokenNumber: 'C-101',
        queueId: 'q-priority',
        customerName: 'Elena Rostova',
        status: 'SERVED',
        counterId: 'c-3',
        issuedAt: now - 14 * min,
        calledAt: now - 13 * min,
        completedAt: now - 11 * min - 5 * sec,
        waitDurationSeconds: 60,
        serviceDurationSeconds: 115,
        version: 3,
      },
      {
        id: 'tok-b-101',
        tokenNumber: 'B-101',
        queueId: 'q-billing',
        customerName: 'Hannah Abbott',
        status: 'SKIPPED',
        counterId: 'c-2',
        issuedAt: now - 11 * min,
        calledAt: now - 7 * min,
        completedAt: now - 6 * min,
        waitDurationSeconds: 240,
        serviceDurationSeconds: null,
        version: 3,
      },
      {
        id: 'tok-a-102',
        tokenNumber: 'A-102',
        queueId: 'q-general',
        customerName: 'Marcus Chen',
        status: 'SERVING',
        counterId: 'c-1',
        issuedAt: now - 8 * min,
        calledAt: now - 65 * sec,
        completedAt: null,
        waitDurationSeconds: 415,
        serviceDurationSeconds: null,
        version: 2,
      },
      {
        id: 'tok-b-102',
        tokenNumber: 'B-102',
        queueId: 'q-billing',
        customerName: 'Priya Nair',
        status: 'SERVING',
        counterId: 'c-2',
        issuedAt: now - 6 * min,
        calledAt: now - 42 * sec,
        completedAt: null,
        waitDurationSeconds: 318,
        serviceDurationSeconds: null,
        version: 2,
      },
      {
        id: 'tok-c-102',
        tokenNumber: 'C-102',
        queueId: 'q-priority',
        customerName: 'Arthur Pendelton',
        status: 'WAITING',
        counterId: null,
        issuedAt: now - 3 * min,
        calledAt: null,
        completedAt: null,
        waitDurationSeconds: null,
        serviceDurationSeconds: null,
        version: 1,
      },
      {
        id: 'tok-a-103',
        tokenNumber: 'A-103',
        queueId: 'q-general',
        customerName: 'Sofia Alvarez',
        status: 'WAITING',
        counterId: null,
        issuedAt: now - 2 * min - 30 * sec,
        calledAt: null,
        completedAt: null,
        waitDurationSeconds: null,
        serviceDurationSeconds: null,
        version: 1,
      },
      {
        id: 'tok-a-104',
        tokenNumber: 'A-104',
        queueId: 'q-general',
        customerName: 'David Kim',
        status: 'WAITING',
        counterId: null,
        issuedAt: now - 1 * min - 20 * sec,
        calledAt: null,
        completedAt: null,
        waitDurationSeconds: null,
        serviceDurationSeconds: null,
        version: 1,
      },
      {
        id: 'tok-b-103',
        tokenNumber: 'B-103',
        queueId: 'q-billing',
        customerName: "Liam O'Connor",
        status: 'WAITING',
        counterId: null,
        issuedAt: now - 50 * sec,
        calledAt: null,
        completedAt: null,
        waitDurationSeconds: null,
        serviceDurationSeconds: null,
        version: 1,
      },
    ],
    kioskTokenIds: [],
    rushIndex: 0,
    lastUpdatedAt: now,
  };
}

function isValidTokenStatus(s: unknown): s is QueueToken['status'] {
  return (
    s === 'WAITING' ||
    s === 'SERVING' ||
    s === 'SERVED' ||
    s === 'SKIPPED' ||
    s === 'CANCELLED'
  );
}

export function migrateOrSeedState(raw: unknown, now: number = Date.now()): QueueStateV2 {
  if (!raw || typeof raw !== 'object') {
    return createSeedStateV2(now);
  }

  const obj = raw as Record<string, unknown>;

  // Direct V2 validation
  if (
    obj.schemaVersion === SCHEMA_VERSION &&
    Array.isArray(obj.queues) &&
    Array.isArray(obj.counters) &&
    Array.isArray(obj.tokens)
  ) {
    const queues: ServiceQueue[] = obj.queues
      .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
      .map((q) => ({
        id: String(q.id ?? ''),
        name: String(q.name ?? 'Queue'),
        prefix: String(q.prefix ?? 'Q'),
        isPriority: Boolean(q.isPriority),
        defaultServiceSeconds: Math.max(
          10,
          Number.isFinite(Number(q.defaultServiceSeconds))
            ? Number(q.defaultServiceSeconds)
            : 180
        ),
        nextSequence: Math.max(101, Number(q.nextSequence) || 101),
        isActive: q.isActive !== false,
        createdAt: Number(q.createdAt) || now,
      }))
      .filter((q) => q.id && q.name && q.prefix);

    if (queues.length === 0) {
      return createSeedStateV2(now);
    }

    const counters: ServiceCounter[] = obj.counters
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
      .map((c): ServiceCounter => ({
        id: String(c.id ?? ''),
        name: String(c.name ?? 'Counter'),
        status: (c.status === 'PAUSED' ? 'PAUSED' : 'ONLINE') as CounterStatus,
        assignedQueueIds: Array.isArray(c.assignedQueueIds)
          ? c.assignedQueueIds.map(String)
          : [],
        currentTokenId: c.currentTokenId ? String(c.currentTokenId) : null,
        servedCount: Math.max(0, Number(c.servedCount) || 0),
        totalServiceSeconds: Math.max(0, Number(c.totalServiceSeconds) || 0),
        rollingAvgServiceSeconds: Math.max(
          10,
          Number(c.rollingAvgServiceSeconds) || 180
        ),
        createdAt: Number(c.createdAt) || now,
      }))
      .filter((c) => c.id && c.name);

    const tokens: QueueToken[] = obj.tokens
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      .map((t) => ({
        id: String(t.id ?? ''),
        tokenNumber: String(t.tokenNumber ?? ''),
        queueId: String(t.queueId ?? ''),
        customerName: String(t.customerName ?? 'Walk-in Guest'),
        status: isValidTokenStatus(t.status) ? t.status : 'WAITING',
        counterId: t.counterId ? String(t.counterId) : null,
        issuedAt: Number(t.issuedAt) || now,
        calledAt: typeof t.calledAt === 'number' ? t.calledAt : null,
        completedAt: typeof t.completedAt === 'number' ? t.completedAt : null,
        waitDurationSeconds:
          typeof t.waitDurationSeconds === 'number' && Number.isFinite(t.waitDurationSeconds)
            ? t.waitDurationSeconds
            : null,
        serviceDurationSeconds:
          typeof t.serviceDurationSeconds === 'number' &&
          Number.isFinite(t.serviceDurationSeconds)
            ? t.serviceDurationSeconds
            : null,
        version: Math.max(1, Number(t.version) || 1),
      }))
      .filter((t) => t.id && t.tokenNumber && t.queueId);

    return {
      schemaVersion: SCHEMA_VERSION,
      queues,
      counters,
      tokens,
      kioskTokenIds: Array.isArray(obj.kioskTokenIds)
        ? obj.kioskTokenIds.map(String)
        : [],
      rushIndex: typeof obj.rushIndex === 'number' ? obj.rushIndex : 0,
      lastUpdatedAt: typeof obj.lastUpdatedAt === 'number' ? obj.lastUpdatedAt : now,
    };
  }

  // Legacy V1 migration
  if (
    obj.version === 1 &&
    Array.isArray(obj.queues) &&
    Array.isArray(obj.counters) &&
    Array.isArray(obj.tokens)
  ) {
    const queues: ServiceQueue[] = obj.queues.map((q: Record<string, unknown>) => ({
      id: String(q.id),
      name: String(q.name),
      prefix: String(q.prefix),
      isPriority: Boolean(q.isPriority),
      defaultServiceSeconds: Math.max(30, (Number(q.baselineMinutes) || 3) * 60),
      nextSequence: Math.max(101, Number(q.nextSequence) || 101),
      isActive: true,
      createdAt: Number(q.createdAt) || now,
    }));

    const tokens: QueueToken[] = obj.tokens.map((t: Record<string, unknown>) => {
      const status = isValidTokenStatus(t.status) ? t.status : 'WAITING';
      const completedAt =
        (typeof t.servedAt === 'number' ? t.servedAt : null) ??
        (typeof t.skippedAt === 'number' ? t.skippedAt : null) ??
        (typeof t.cancelledAt === 'number' ? t.cancelledAt : null);
      const serviceDurationSeconds =
        typeof t.serviceDurationMs === 'number' && Number.isFinite(t.serviceDurationMs)
          ? Math.max(5, Math.round(t.serviceDurationMs / 1000))
          : null;
      const waitDurationSeconds =
        typeof t.waitDurationMs === 'number' && Number.isFinite(t.waitDurationMs)
          ? Math.max(0, Math.round(t.waitDurationMs / 1000))
          : null;

      return {
        id: String(t.id),
        tokenNumber: String(t.tokenNumber),
        queueId: String(t.queueId),
        customerName: String(t.customerName || 'Walk-in Guest'),
        status,
        counterId: t.counterId ? String(t.counterId) : null,
        issuedAt: Number(t.queuedAt ?? t.issuedAt) || now,
        calledAt: typeof t.calledAt === 'number' ? t.calledAt : null,
        completedAt,
        waitDurationSeconds,
        serviceDurationSeconds,
        version: 1,
      };
    });

    const counters: ServiceCounter[] = obj.counters.map((c: Record<string, unknown>) => {
      const counterId = String(c.id);
      const servedByCounter = tokens.filter(
        (t) =>
          t.status === 'SERVED' &&
          t.counterId === counterId &&
          typeof t.serviceDurationSeconds === 'number'
      );
      const servedCount = servedByCounter.length;
      const totalServiceSeconds = servedByCounter.reduce(
        (acc, t) => acc + (t.serviceDurationSeconds ?? 0),
        0
      );
      const rollingAvgServiceSeconds =
        servedCount > 0 ? Math.round(totalServiceSeconds / servedCount) : 180;

      return {
        id: counterId,
        name: String(c.name),
        status: c.status === 'PAUSED' ? 'PAUSED' : 'ONLINE',
        assignedQueueIds: Array.isArray(c.assignedQueueIds)
          ? c.assignedQueueIds.map(String)
          : [],
        currentTokenId: c.currentTokenId ? String(c.currentTokenId) : null,
        servedCount,
        totalServiceSeconds,
        rollingAvgServiceSeconds,
        createdAt: Number(c.createdAt) || now,
      };
    });

    return {
      schemaVersion: SCHEMA_VERSION,
      queues,
      counters,
      tokens,
      kioskTokenIds: Array.isArray(obj.kioskTokenIds)
        ? obj.kioskTokenIds.map(String)
        : [],
      rushIndex: typeof obj.rushIndex === 'number' ? obj.rushIndex : 0,
      lastUpdatedAt: now,
    };
  }

  return createSeedStateV2(now);
}
