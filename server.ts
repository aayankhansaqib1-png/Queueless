import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getAnalytics,
  getQueueWaitEstimate,
  QueueBackend,
  runBackendDiagnostics,
} from './src/backend/queueBackend.ts';
import { createSeedStateV2, migrateOrSeedState } from './src/backend/seed.ts';
import type { BackendResult, QueueStateV2 } from './src/backend/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_FILE = path.join(__dirname, '.queueless-data.json');

function loadFileState(): QueueStateV2 {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      const seed = createSeedStateV2();
      fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2), 'utf8');
      return seed;
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return migrateOrSeedState(JSON.parse(raw));
  } catch {
    return createSeedStateV2();
  }
}

function saveFileState(state: QueueStateV2): void {
  try {
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch {
    // Fallback to in-memory state if filesystem is read-only
  }
}

function statusFromErrorCode(code: string): number {
  switch (code) {
    case 'VALIDATION_ERROR':
      return 400;
    case 'NOT_FOUND':
      return 404;
    case 'CONFLICT':
    case 'INVALID_TRANSITION':
    case 'VERSION_MISMATCH':
    case 'COUNTER_BUSY':
    case 'COUNTER_PAUSED':
    case 'QUEUE_INACTIVE':
    case 'QUEUE_HAS_ACTIVE_TOKENS':
    case 'NO_WAITING_TOKENS':
      return 409;
    default:
      return 400;
  }
}

function sendResult<T>(res: Response, result: BackendResult<T>, okStatus: number = 200) {
  if (result.ok) {
    return res.status(okStatus).json(result);
  }
  return res.status(statusFromErrorCode(result.code)).json(result);
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json());

  const backend = new QueueBackend(undefined, {
    load: loadFileState,
    save: saveFileState,
  });

  // Health & State
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, mode: 'express', timestamp: Date.now() });
  });

  app.get('/api/state', async (_req: Request, res: Response) => {
    const state = await backend.getState();
    res.json({ ok: true, data: state, state });
  });

  // Queues
  app.get('/api/queues', async (_req: Request, res: Response) => {
    const state = await backend.getState();
    const data = state.queues.map((q) => ({
      ...q,
      estimate: getQueueWaitEstimate(state, q.id),
    }));
    res.json({ ok: true, data, state });
  });

  app.post('/api/queues', async (req: Request, res: Response) => {
    const result = await backend.createQueue({
      name: String(req.body?.name ?? ''),
      prefix: String(req.body?.prefix ?? ''),
      isPriority: Boolean(req.body?.isPriority),
      defaultServiceSeconds: Number(req.body?.defaultServiceSeconds ?? 180),
    });
    return sendResult(res, result, 201);
  });

  app.patch('/api/queues/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (req.body && Object.keys(req.body).length === 1 && 'isActive' in req.body) {
      const result = await backend.toggleQueueActive(id, Boolean(req.body.isActive));
      return sendResult(res, result);
    }
    const result = await backend.updateQueue({
      id,
      name: String(req.body?.name ?? ''),
      prefix: String(req.body?.prefix ?? ''),
      isPriority: Boolean(req.body?.isPriority),
      defaultServiceSeconds: Number(req.body?.defaultServiceSeconds ?? 180),
      isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : undefined,
    });
    return sendResult(res, result);
  });

  app.delete('/api/queues/:id', async (req: Request, res: Response) => {
    const result = await backend.deleteQueue(String(req.params.id));
    return sendResult(res, result);
  });

  // Counters
  app.get('/api/counters', async (_req: Request, res: Response) => {
    const state = await backend.getState();
    res.json({ ok: true, data: state.counters, state });
  });

  app.post('/api/counters', async (req: Request, res: Response) => {
    const result = await backend.createCounter({
      name: String(req.body?.name ?? ''),
      status: req.body?.status === 'PAUSED' ? 'PAUSED' : 'ONLINE',
      assignedQueueIds: Array.isArray(req.body?.assignedQueueIds)
        ? req.body.assignedQueueIds.map(String)
        : [],
    });
    return sendResult(res, result, 201);
  });

  app.patch('/api/counters/:id', async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (req.body && Object.keys(req.body).length <= 1 && !('name' in req.body)) {
      const nextStatus =
        req.body?.status === 'ONLINE' || req.body?.status === 'PAUSED'
          ? req.body.status
          : undefined;
      const result = await backend.toggleCounterStatus(id, nextStatus);
      return sendResult(res, result);
    }
    const result = await backend.updateCounter({
      id,
      name: String(req.body?.name ?? ''),
      status: req.body?.status === 'PAUSED' ? 'PAUSED' : 'ONLINE',
      assignedQueueIds: Array.isArray(req.body?.assignedQueueIds)
        ? req.body.assignedQueueIds.map(String)
        : [],
    });
    return sendResult(res, result);
  });

  app.post('/api/counters/:id/call-next', async (req: Request, res: Response) => {
    const result = await backend.callNext(String(req.params.id));
    return sendResult(res, result);
  });

  // Tokens
  app.get('/api/tokens', async (_req: Request, res: Response) => {
    const state = await backend.getState();
    res.json({ ok: true, data: state.tokens, state });
  });

  app.post('/api/tokens', async (req: Request, res: Response) => {
    const result = await backend.issueToken({
      queueId: String(req.body?.queueId ?? ''),
      customerName:
        typeof req.body?.customerName === 'string' ? req.body.customerName : undefined,
      fromKiosk: Boolean(req.body?.fromKiosk),
    });
    return sendResult(res, result, 201);
  });

  app.post('/api/tokens/:id/serve', async (req: Request, res: Response) => {
    const expectedVersion =
      typeof req.body?.version === 'number' ? req.body.version : undefined;
    const result = await backend.markServed(String(req.params.id), expectedVersion);
    return sendResult(res, result);
  });

  app.post('/api/tokens/:id/skip', async (req: Request, res: Response) => {
    const expectedVersion =
      typeof req.body?.version === 'number' ? req.body.version : undefined;
    const result = await backend.skipToken(String(req.params.id), expectedVersion);
    return sendResult(res, result);
  });

  app.post('/api/tokens/:id/cancel', async (req: Request, res: Response) => {
    const expectedVersion =
      typeof req.body?.version === 'number' ? req.body.version : undefined;
    const result = await backend.cancelToken(String(req.params.id), expectedVersion);
    return sendResult(res, result);
  });

  app.post('/api/tokens/:id/requeue', async (req: Request, res: Response) => {
    const expectedVersion =
      typeof req.body?.version === 'number' ? req.body.version : undefined;
    const result = await backend.requeueToken(String(req.params.id), expectedVersion);
    return sendResult(res, result);
  });

  // Analytics, Demo & Diagnostics
  app.get('/api/analytics', async (_req: Request, res: Response) => {
    const state = await backend.getState();
    res.json({ ok: true, data: getAnalytics(state), state });
  });

  app.post('/api/demo/rush', async (_req: Request, res: Response) => {
    const result = await backend.simulateRush();
    return sendResult(res, result);
  });

  app.post('/api/demo/reset', async (_req: Request, res: Response) => {
    const result = await backend.resetDemo();
    return sendResult(res, result);
  });

  app.post('/api/diagnostics', async (_req: Request, res: Response) => {
    const report = await runBackendDiagnostics();
    res.json({ ok: true, data: report });
  });

  // Vite middleware in dev; built static files in prod
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`QueueLess server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
