export type TokenStatus = 'WAITING' | 'SERVING' | 'SERVED' | 'SKIPPED' | 'CANCELLED';

export type CounterStatus = 'ONLINE' | 'PAUSED';

export interface ServiceQueue {
  id: string;
  name: string;
  prefix: string;
  isPriority: boolean;
  defaultServiceSeconds: number;
  nextSequence: number;
  isActive: boolean;
  createdAt: number;
}

export interface ServiceCounter {
  id: string;
  name: string;
  status: CounterStatus;
  assignedQueueIds: string[];
  currentTokenId: string | null;
  servedCount: number;
  totalServiceSeconds: number;
  rollingAvgServiceSeconds: number;
  createdAt: number;
}

export interface QueueToken {
  id: string;
  tokenNumber: string;
  queueId: string;
  customerName: string;
  status: TokenStatus;
  counterId: string | null;
  issuedAt: number;
  calledAt: number | null;
  completedAt: number | null;
  waitDurationSeconds: number | null;
  serviceDurationSeconds: number | null;
  version: number;
}

export interface QueueStateV2 {
  schemaVersion: 2;
  queues: ServiceQueue[];
  counters: ServiceCounter[];
  tokens: QueueToken[];
  kioskTokenIds: string[];
  rushIndex: number;
  lastUpdatedAt: number;
}

export interface TokenWaitEstimate {
  status: 'AVAILABLE' | 'COUNTERS_PAUSED' | 'NOT_WAITING';
  estimatedWaitSeconds: number | null;
  positionAhead: number;
  activeCounterCount: number;
  avgServiceSeconds: number | null;
  label: string;
}

export interface QueueWaitEstimate {
  status: 'AVAILABLE' | 'COUNTERS_PAUSED';
  estimatedWaitSeconds: number | null;
  waitingCount: number;
  activeCounterCount: number;
  avgServiceSeconds: number | null;
  label: string;
}

export interface QueueAnalytics {
  totalServed: number;
  currentlyWaiting: number;
  currentlyServing: number;
  skippedCount: number;
  cancelledCount: number;
  avgWaitSeconds: number | null;
  avgServiceSeconds: number | null;
  onlineCounters: number;
  totalCounters: number;
  activeQueues: number;
}

export type BackendErrorCode =
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'INVALID_TRANSITION'
  | 'NOT_FOUND'
  | 'VERSION_MISMATCH'
  | 'COUNTER_BUSY'
  | 'COUNTER_PAUSED'
  | 'QUEUE_INACTIVE'
  | 'QUEUE_HAS_ACTIVE_TOKENS'
  | 'NO_WAITING_TOKENS';

export type BackendResult<T = undefined> =
  | {
      ok: true;
      data: T;
      state: QueueStateV2;
    }
  | {
      ok: false;
      code: BackendErrorCode;
      message: string;
      state?: QueueStateV2;
    };

export interface CreateQueueInput {
  name: string;
  prefix: string;
  isPriority: boolean;
  defaultServiceSeconds: number;
}

export interface UpdateQueueInput {
  id: string;
  name: string;
  prefix: string;
  isPriority: boolean;
  defaultServiceSeconds: number;
  isActive?: boolean;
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

export interface DiagnosticCheck {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

export interface DiagnosticsReport {
  passedAll: boolean;
  ranAt: number;
  checks: DiagnosticCheck[];
}
