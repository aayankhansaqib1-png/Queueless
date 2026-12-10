import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { getAnalytics } from './backend/queueBackend.ts';
import type {
  CounterStatus,
  DiagnosticsReport,
  QueueStateV2,
  QueueToken,
} from './backend/types.ts';
import { AdminAnalyticsView } from './components/AdminAnalyticsView.tsx';
import { CustomerKioskView } from './components/CustomerKioskView.tsx';
import { LobbyDisplayView } from './components/LobbyDisplayView.tsx';
import { StaffConsoleView } from './components/StaffConsoleView.tsx';
import { type AppView, TopNav } from './components/TopNav.tsx';
import { queueClient } from './services/queueClient.ts';

const THEME_STORAGE_KEY = 'queueless_editorial_theme_v1';
const EASE = [0.22, 1, 0.36, 1] as const;

interface FeedbackBanner {
  id: number;
  kind: 'success' | 'error';
  message: string;
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'light';
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'dark' ? 'dark' : 'light';
  });

  const [activeView, setActiveView] = useState<AppView>('lobby');
  const [state, setState] = useState<QueueStateV2>(() => queueClient.getSnapshotSync());
  const [lastCalledTokenId, setLastCalledTokenId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [pendingOps, setPendingOps] = useState<number>(0);
  const mountedRef = useRef(true);

  const isBusy = pendingOps > 0;

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = queueClient.subscribe((nextState) => {
      if (mountedRef.current) {
        setState(nextState);
      }
    });

    queueClient.init().then((initial) => {
      if (mountedRef.current) {
        setState(initial);
      }
    });

    // Periodic sync for Express multi-tab updates without stale state
    const syncTimer = window.setInterval(async () => {
      if (queueClient.getTransportMode() === 'express') {
        const latest = await queueClient.getState();
        if (mountedRef.current) {
          setState((prev) =>
            latest.lastUpdatedAt !== prev.lastUpdatedAt ? latest : prev
          );
        }
      }
    }, 3000);

    return () => {
      mountedRef.current = false;
      unsubscribe();
      window.clearInterval(syncTimer);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => {
      setFeedback(null);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const notify = useCallback((kind: 'success' | 'error', message: string) => {
    if (mountedRef.current) {
      setFeedback({ id: Date.now(), kind, message });
    }
  }, []);

  const runAction = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    if (mountedRef.current) setPendingOps((n) => n + 1);
    try {
      return await fn();
    } finally {
      if (mountedRef.current) setPendingOps((n) => Math.max(0, n - 1));
    }
  }, []);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleIssueToken = async (
    queueId: string,
    customerName: string
  ): Promise<QueueToken | null> => {
    return runAction(async () => {
      const res = await queueClient.issueToken({
        queueId,
        customerName,
        fromKiosk: true,
      });
      if (!res.ok) {
        notify('error', res.message);
        return null;
      }
      setState(res.state);
      notify('success', `Issued ticket ${res.data.tokenNumber}`);
      return res.data;
    });
  };

  const handleCallNext = async (counterId: string) => {
    await runAction(async () => {
      const res = await queueClient.callNext(counterId);
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      setLastCalledTokenId(res.data.id);
      notify('success', `Called ${res.data.tokenNumber}`);
    });
  };

  const handleMarkServed = async (tokenId: string, version?: number) => {
    await runAction(async () => {
      const res = await queueClient.markServed(tokenId, version);
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      notify('success', `Marked ${res.data.tokenNumber} as served`);
    });
  };

  const handleSkipToken = async (tokenId: string, version?: number) => {
    await runAction(async () => {
      const res = await queueClient.skipToken(tokenId, version);
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      notify('success', `Skipped ${res.data.tokenNumber}`);
    });
  };

  const handleCancelToken = async (tokenId: string, version?: number) => {
    await runAction(async () => {
      const res = await queueClient.cancelToken(tokenId, version);
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      notify('success', `Cancelled ${res.data.tokenNumber}`);
    });
  };

  const handleRequeueToken = async (tokenId: string, version?: number) => {
    await runAction(async () => {
      const res = await queueClient.requeueToken(tokenId, version);
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      notify('success', `Re-queued ${res.data.tokenNumber}`);
    });
  };

  const handleToggleCounterStatus = async (counterId: string) => {
    await runAction(async () => {
      const res = await queueClient.toggleCounterStatus(counterId);
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      notify(
        'success',
        `${res.data.name} is now ${res.data.status === 'ONLINE' ? 'Online' : 'Paused'}`
      );
    });
  };

  const handleSaveQueue = async (data: {
    id?: string;
    name: string;
    prefix: string;
    defaultServiceSeconds: number;
    isPriority: boolean;
  }): Promise<string | null> => {
    return runAction(async () => {
      const res = data.id
        ? await queueClient.updateQueue({
            id: data.id,
            name: data.name,
            prefix: data.prefix,
            defaultServiceSeconds: data.defaultServiceSeconds,
            isPriority: data.isPriority,
          })
        : await queueClient.createQueue({
            name: data.name,
            prefix: data.prefix,
            defaultServiceSeconds: data.defaultServiceSeconds,
            isPriority: data.isPriority,
          });

      if (!res.ok) {
        return res.message;
      }
      setState(res.state);
      notify('success', `${data.id ? 'Updated' : 'Created'} queue ${res.data.name}`);
      return null;
    });
  };

  const handleToggleQueueActive = async (queueId: string) => {
    await runAction(async () => {
      const target = state.queues.find((q) => q.id === queueId);
      const res = await queueClient.toggleQueueActive(
        queueId,
        target ? !target.isActive : undefined
      );
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      notify(
        'success',
        `${res.data.name} ${res.data.isActive ? 'restored' : 'archived'}`
      );
    });
  };

  const handleDeleteQueue = async (queueId: string) => {
    await runAction(async () => {
      const res = await queueClient.deleteQueue(queueId);
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      notify('success', 'Queue deleted');
    });
  };

  const handleSaveCounter = async (data: {
    id?: string;
    name: string;
    status: CounterStatus;
    assignedQueueIds: string[];
  }): Promise<string | null> => {
    return runAction(async () => {
      const res = data.id
        ? await queueClient.updateCounter({
            id: data.id,
            name: data.name,
            status: data.status,
            assignedQueueIds: data.assignedQueueIds,
          })
        : await queueClient.createCounter({
            name: data.name,
            status: data.status,
            assignedQueueIds: data.assignedQueueIds,
          });

      if (!res.ok) {
        return res.message;
      }
      setState(res.state);
      notify('success', `${data.id ? 'Updated' : 'Added'} ${res.data.name}`);
      return null;
    });
  };

  const handleSimulateRush = async () => {
    await runAction(async () => {
      const res = await queueClient.simulateRush();
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      notify('success', `Added ${res.data.length} rush visitors across queues`);
    });
  };

  const handleResetDemo = async () => {
    await runAction(async () => {
      const res = await queueClient.resetDemo();
      if (!res.ok) {
        notify('error', res.message);
        return;
      }
      setState(res.state);
      setLastCalledTokenId(null);
      notify('success', 'Demo data reset to initial state');
    });
  };

  const handleRunDiagnostics = async (): Promise<DiagnosticsReport> => {
    const report = await queueClient.runDiagnostics();
    notify(
      report.passedAll ? 'success' : 'error',
      report.passedAll
        ? 'All 4 backend integrity checks passed'
        : 'One or more backend integrity checks failed'
    );
    return report;
  };

  const analytics = getAnalytics(state);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen overflow-x-clip bg-[#F4F1EA] dark:bg-[#111915] text-[#1A2E22] dark:text-[#E9E5DC]">
        {/* Organic Radial Backdrop Blobs for Frosted Glass Depth */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -top-36 -left-24 w-[36rem] h-[36rem] rounded-full bg-[#DED8CB] dark:bg-[#1E2E24] opacity-75 dark:opacity-55 blur-3xl" />
          <div className="absolute top-32 right-[-8rem] w-[32rem] h-[32rem] rounded-full bg-[#D5DDD4] dark:bg-[#1C3026] opacity-80 dark:opacity-50 blur-3xl" />
          <div className="absolute -bottom-40 left-1/3 w-[34rem] h-[34rem] rounded-full bg-[#DED8CB] dark:bg-[#19251F] opacity-60 dark:opacity-45 blur-3xl" />
        </div>

        <TopNav
          activeView={activeView}
          onSelectView={setActiveView}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          analytics={analytics}
          isBusy={isBusy}
          onSimulateRush={handleSimulateRush}
          onResetDemo={handleResetDemo}
        />

        <main className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 pb-24">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE }}
            >
              {activeView === 'lobby' && (
                <LobbyDisplayView state={state} lastCalledTokenId={lastCalledTokenId} />
              )}
              {activeView === 'kiosk' && (
                <CustomerKioskView
                  state={state}
                  isBusy={isBusy}
                  onIssueToken={handleIssueToken}
                  onCancelToken={handleCancelToken}
                />
              )}
              {activeView === 'staff' && (
                <StaffConsoleView
                  state={state}
                  isBusy={isBusy}
                  onToggleCounterStatus={handleToggleCounterStatus}
                  onCallNext={handleCallNext}
                  onMarkServed={handleMarkServed}
                  onSkipToken={handleSkipToken}
                  onCancelToken={handleCancelToken}
                  onRequeueToken={handleRequeueToken}
                />
              )}
              {activeView === 'admin' && (
                <AdminAnalyticsView
                  state={state}
                  isBusy={isBusy}
                  onSaveQueue={handleSaveQueue}
                  onToggleQueueActive={handleToggleQueueActive}
                  onDeleteQueue={handleDeleteQueue}
                  onSaveCounter={handleSaveCounter}
                  onToggleCounterStatus={handleToggleCounterStatus}
                  onRequeueToken={handleRequeueToken}
                  onCancelToken={handleCancelToken}
                  onRunDiagnostics={handleRunDiagnostics}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <AnimatePresence>
          {feedback && (
            <motion.div
              key={feedback.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.22, ease: EASE }}
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-full border px-5 py-3 shadow-xl backdrop-blur-xl flex items-center gap-3 text-xs font-medium ${
                feedback.kind === 'error'
                  ? 'border-[#9B2C2C]/40 bg-[#9B2C2C] text-[#F4F1EA]'
                  : 'border-[#1A2E22]/20 dark:border-[#78B892]/30 bg-[#1A2E22] text-[#F4F1EA] dark:bg-[#1E2E24] dark:text-[#E9E5DC]'
              }`}
            >
              <span className="flex-1">{feedback.message}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Dismiss notification"
                className="p-1 rounded-full opacity-75 hover:opacity-100 transition-opacity"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
