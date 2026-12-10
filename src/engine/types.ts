export type TokenStatus = 'WAITING' | 'SERVING' | 'SERVED' | 'SKIPPED' | 'CANCELLED';

export type CounterStatus = 'ONLINE' | 'PAUSED';

export interface ServiceQueue {
  id: string;
  name: string;
  prefix: string;
  isPriority: boolean;
  baselineMinutes: number;
  nextSequence: number;
  createdAt: number;
}

export interface Counter {
  id: string;
  name: string;
  status: CounterStatus;
  assignedQueueIds: string[];
  currentTokenId: string | null;
  createdAt: number;
}

export interface Token {
  id: string;
  tokenNumber: string;
  sequence: number;
  queueId: string;
  customerName: string;
  status: TokenStatus;
  counterId: string | null;
  issuedAt: number;
  queuedAt: number;
  calledAt: number | null;
  servedAt: number | null;
  skippedAt: number | null;
  cancelledAt: number | null;
  waitDurationMs: number | null;
  serviceDurationMs: number | null;
}

export interface QueueState {
  version: number;
  queues: ServiceQueue[];
  counters: Counter[];
  tokens: Token[];
  kioskTokenIds: string[];
  rushIndex: number;
}

export interface WaitEstimate {
  available: boolean;
  estimatedMinutes: number | null;
  estimatedMs: number | null;
  customersAhead: number;
  activeCounterCount: number;
  avgServiceTimeMs: number | null;
  label: string;
}

export interface QueueAnalytics {
  totalServed: number;
  currentlyWaiting: number;
  currentlyServing: number;
  skippedCount: number;
  cancelledCount: number;
  avgWaitMs: number | null;
  avgServiceMs: number | null;
  onlineCounters: number;
  totalCounters: number;
  activeQueues: number;
}

export type EngineResult<T = undefined> =
  | {
      ok: true;
      state: QueueState;
      data: T;
    }
  | {
      ok: false;
      error: string;
      state: QueueState;
    };

export interface CreateQueueInput {
  name: string;
  prefix: string;
  isPriority: boolean;
  baselineMinutes: number;
}

export interface UpdateQueueInput {
  id: string;
  name: string;
  prefix: string;
  isPriority: boolean;
  baselineMinutes: number;
}

export interface CreateCounterInput {
  name: string;
  status?: CounterStatus;
  assignedQueueIds: string[];
}

export interface UpdateCounterInput {
  id: string;
  name: string;
  status: CounterStatus;
  assignedQueueIds: string[];
}

export interface IssueTokenInput {
  queueId: string;
  customerName?: string;
  fromKiosk?: boolean;
}
