import { QueueBackend, runBackendDiagnostics } from '../backend/queueBackend.ts';
import {
  createSeedStateV2,
  LEGACY_STORAGE_KEY_V1,
  migrateOrSeedState,
  STORAGE_KEY_V2,
} from '../backend/seed.ts';
import type {
  BackendResult,
  CounterStatus,
  CreateCounterInput,
  CreateQueueInput,
  DiagnosticsReport,
  IssueTokenInput,
  QueueStateV2,
  QueueToken,
  ServiceCounter,
  ServiceQueue,
  UpdateCounterInput,
  UpdateQueueInput,
} from '../backend/types.ts';

const BROADCAST_CHANNEL_NAME = 'queueless_sync_v2';

type StateListener = (state: QueueStateV2) => void;

function readLocalStorageState(): QueueStateV2 {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createSeedStateV2();
  }

  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const migrated = migrateOrSeedState(JSON.parse(rawV2));
      window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(migrated));
      return migrated;
    }

    const rawV1 = window.localStorage.getItem(LEGACY_STORAGE_KEY_V1);
    if (rawV1) {
      const migrated = migrateOrSeedState(JSON.parse(rawV1));
      window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    // Corrupted JSON falls back cleanly to seeded default
  }

  const seed = createSeedStateV2();
  try {
    window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(seed));
  } catch {
    // Ignore storage quota errors
  }
  return seed;
}

function writeLocalStorageState(state: QueueStateV2): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

class QueueClientService {
  private mode: 'unknown' | 'express' | 'local' = 'unknown';
  private detectPromise: Promise<'express' | 'local'> | null = null;
  private localBackend: QueueBackend;
  private listeners = new Set<StateListener>();
  private channel: BroadcastChannel | null = null;
  private lastKnownState: QueueStateV2;

  constructor() {
    this.localBackend = new QueueBackend(undefined, {
      load: readLocalStorageState,
      save: writeLocalStorageState,
    });
    this.lastKnownState = readLocalStorageState();

    if (typeof window !== 'undefined') {
      if ('BroadcastChannel' in window) {
        try {
          this.channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
          this.channel.onmessage = (event) => {
            const payload = event.data as
              | { type?: string; state?: QueueStateV2 }
              | undefined;
            if (payload?.type === 'STATE_UPDATED' && payload.state) {
              const safeState = migrateOrSeedState(payload.state);
              this.lastKnownState = safeState;
              if (this.mode === 'local') {
                writeLocalStorageState(safeState);
              }
              this.emit(safeState);
            }
          };
        } catch {
          this.channel = null;
        }
      }

      window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY_V2 && e.newValue) {
          try {
            const parsed = migrateOrSeedState(JSON.parse(e.newValue));
            this.lastKnownState = parsed;
            this.emit(parsed);
          } catch {
            // Ignore malformed cross-tab storage event
          }
        }
      });
    }
  }

  private emit(state: QueueStateV2): void {
    for (const listener of this.listeners) {
      listener(state);
    }
  }

  private broadcastState(state: QueueStateV2): void {
    this.lastKnownState = state;
    this.emit(state);
    if (this.channel) {
      try {
        this.channel.postMessage({ type: 'STATE_UPDATED', state });
      } catch {
        // Ignore closed channel errors
      }
    }
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getTransportMode(): 'express' | 'local' {
    return this.mode === 'express' ? 'express' : 'local';
  }

  getSnapshotSync(): QueueStateV2 {
    return this.lastKnownState;
  }

  async detectTransport(): Promise<'express' | 'local'> {
    if (this.mode !== 'unknown') return this.mode;
    if (this.detectPromise) return this.detectPromise;

    this.detectPromise = (async () => {
      if (typeof window === 'undefined' || typeof fetch === 'undefined') {
        this.mode = 'local';
        return 'local';
      }
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 1200);
      try {
        const res = await fetch('/api/health', {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        const contentType = res.headers.get('content-type') ?? '';
        if (res.ok && contentType.includes('application/json')) {
          const json = (await res.json()) as { ok?: boolean; mode?: string };
          if (json?.ok && json.mode === 'express') {
            this.mode = 'express';
            return 'express';
          }
        }
      } catch {
        // API unavailable in browser-only preview sandbox
      } finally {
        window.clearTimeout(timeoutId);
      }

      this.mode = 'local';
      return 'local';
    })();

    return this.detectPromise;
  }

  private async requestApi<T>(
    url: string,
    options?: RequestInit
  ): Promise<BackendResult<T> | null> {
    try {
      const res = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(options?.headers ?? {}),
        },
      });
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        return null;
      }
      return (await res.json()) as BackendResult<T>;
    } catch {
      return null;
    }
  }

  private async runWithAdapter<T>(
    apiCall: () => Promise<BackendResult<T> | null>,
    localCall: () => Promise<BackendResult<T>>
  ): Promise<BackendResult<T>> {
    const transport = await this.detectTransport();
    if (transport === 'express') {
      const apiRes = await apiCall();
      if (apiRes) {
        if (apiRes.state) {
          this.broadcastState(apiRes.state);
        }
        return apiRes;
      }
      // If Express became unreachable mid-session, fall back safely
      this.mode = 'local';
    }

    const localRes = await localCall();
    if (localRes.state) {
      this.broadcastState(localRes.state);
    }
    return localRes;
  }

  async init(): Promise<QueueStateV2> {
    const state = await this.getState();
    this.broadcastState(state);
    return state;
  }

  async getState(): Promise<QueueStateV2> {
    const transport = await this.detectTransport();
    if (transport === 'express') {
      const apiRes = await this.requestApi<QueueStateV2>('/api/state');
      if (apiRes && apiRes.ok && apiRes.state) {
        // Keep kioskTokenIds preserved per browser tab/session
        const merged: QueueStateV2 = {
          ...apiRes.state,
          kioskTokenIds:
            apiRes.state.kioskTokenIds.length > 0
              ? apiRes.state.kioskTokenIds
              : this.lastKnownState.kioskTokenIds.filter((id) =>
                  apiRes.state.tokens.some((t) => t.id === id)
                ),
        };
        this.lastKnownState = merged;
        return merged;
      }
      this.mode = 'local';
    }
    const localState = await this.localBackend.getState();
    this.lastKnownState = localState;
    return localState;
  }

  async createQueue(input: CreateQueueInput): Promise<BackendResult<ServiceQueue>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<ServiceQueue>('/api/queues', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      () => this.localBackend.createQueue(input)
    );
  }

  async updateQueue(input: UpdateQueueInput): Promise<BackendResult<ServiceQueue>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<ServiceQueue>(`/api/queues/${encodeURIComponent(input.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      () => this.localBackend.updateQueue(input)
    );
  }

  async toggleQueueActive(
    queueId: string,
    isActive?: boolean
  ): Promise<BackendResult<ServiceQueue>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<ServiceQueue>(`/api/queues/${encodeURIComponent(queueId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ isActive }),
        }),
      () => this.localBackend.toggleQueueActive(queueId, isActive)
    );
  }

  async deleteQueue(queueId: string): Promise<BackendResult<{ deletedId: string }>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<{ deletedId: string }>(
          `/api/queues/${encodeURIComponent(queueId)}`,
          { method: 'DELETE' }
        ),
      () => this.localBackend.deleteQueue(queueId)
    );
  }

  async createCounter(input: CreateCounterInput): Promise<BackendResult<ServiceCounter>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<ServiceCounter>('/api/counters', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      () => this.localBackend.createCounter(input)
    );
  }

  async updateCounter(input: UpdateCounterInput): Promise<BackendResult<ServiceCounter>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<ServiceCounter>(`/api/counters/${encodeURIComponent(input.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(input),
        }),
      () => this.localBackend.updateCounter(input)
    );
  }

  async toggleCounterStatus(
    counterId: string,
    nextStatus?: CounterStatus
  ): Promise<BackendResult<ServiceCounter>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<ServiceCounter>(`/api/counters/${encodeURIComponent(counterId)}`, {
          method: 'PATCH',
          body: JSON.stringify(nextStatus ? { status: nextStatus } : {}),
        }),
      () => this.localBackend.toggleCounterStatus(counterId, nextStatus)
    );
  }

  async issueToken(input: IssueTokenInput): Promise<BackendResult<QueueToken>> {
    const res = await this.runWithAdapter(
      () =>
        this.requestApi<QueueToken>('/api/tokens', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
      () => this.localBackend.issueToken(input)
    );
    if (res.ok && input.fromKiosk) {
      const updatedKioskIds = [
        res.data.id,
        ...this.lastKnownState.kioskTokenIds.filter((id) => id !== res.data.id),
      ].slice(0, 10);
      const next = { ...res.state, kioskTokenIds: updatedKioskIds };
      this.broadcastState(next);
      return { ...res, state: next };
    }
    return res;
  }

  async callNext(counterId: string): Promise<BackendResult<QueueToken>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<QueueToken>(
          `/api/counters/${encodeURIComponent(counterId)}/call-next`,
          { method: 'POST' }
        ),
      () => this.localBackend.callNext(counterId)
    );
  }

  async markServed(
    tokenId: string,
    expectedVersion?: number
  ): Promise<BackendResult<QueueToken>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<QueueToken>(`/api/tokens/${encodeURIComponent(tokenId)}/serve`, {
          method: 'POST',
          body: JSON.stringify({ version: expectedVersion }),
        }),
      () => this.localBackend.markServed(tokenId, expectedVersion)
    );
  }

  async skipToken(
    tokenId: string,
    expectedVersion?: number
  ): Promise<BackendResult<QueueToken>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<QueueToken>(`/api/tokens/${encodeURIComponent(tokenId)}/skip`, {
          method: 'POST',
          body: JSON.stringify({ version: expectedVersion }),
        }),
      () => this.localBackend.skipToken(tokenId, expectedVersion)
    );
  }

  async cancelToken(
    tokenId: string,
    expectedVersion?: number
  ): Promise<BackendResult<QueueToken>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<QueueToken>(`/api/tokens/${encodeURIComponent(tokenId)}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ version: expectedVersion }),
        }),
      () => this.localBackend.cancelToken(tokenId, expectedVersion)
    );
  }

  async requeueToken(
    tokenId: string,
    expectedVersion?: number
  ): Promise<BackendResult<QueueToken>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<QueueToken>(`/api/tokens/${encodeURIComponent(tokenId)}/requeue`, {
          method: 'POST',
          body: JSON.stringify({ version: expectedVersion }),
        }),
      () => this.localBackend.requeueToken(tokenId, expectedVersion)
    );
  }

  async simulateRush(): Promise<BackendResult<QueueToken[]>> {
    return this.runWithAdapter(
      () =>
        this.requestApi<QueueToken[]>('/api/demo/rush', {
          method: 'POST',
        }),
      () => this.localBackend.simulateRush()
    );
  }

  async resetDemo(): Promise<BackendResult<QueueStateV2>> {
    const res = await this.runWithAdapter(
      () =>
        this.requestApi<QueueStateV2>('/api/demo/reset', {
          method: 'POST',
        }),
      () => this.localBackend.resetDemo()
    );
    if (res.ok) {
      writeLocalStorageState(res.state);
    }
    return res;
  }

  async runDiagnostics(): Promise<DiagnosticsReport> {
    const transport = await this.detectTransport();
    if (transport === 'express') {
      try {
        const res = await fetch('/api/diagnostics', {
          method: 'POST',
          headers: { Accept: 'application/json' },
        });
        const contentType = res.headers.get('content-type') ?? '';
        if (res.ok && contentType.includes('application/json')) {
          const json = (await res.json()) as { ok?: boolean; data?: DiagnosticsReport };
          if (json?.ok && json.data) {
            return json.data;
          }
        }
      } catch {
        // Fall through to local diagnostics runner
      }
    }
    return runBackendDiagnostics();
  }
}

export const queueClient = new QueueClientService();
