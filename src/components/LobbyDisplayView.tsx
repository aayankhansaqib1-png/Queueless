import { useEffect, useState } from 'react';
import { ArrowRight, Clock, Monitor } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getOrderedWaitingTokens, getTokenWaitEstimate } from '../backend/queueBackend.ts';
import type { QueueStateV2 } from '../backend/types.ts';
import { getQueueCategoryIcon, GlassIcon } from './GlassIcon.tsx';
import { StatusBadge } from './StatusBadge.tsx';

interface LobbyDisplayViewProps {
  state: QueueStateV2;
  lastCalledTokenId: string | null;
}

const EASE = [0.22, 1, 0.36, 1] as const;

export function LobbyDisplayView({ state, lastCalledTokenId }: LobbyDisplayViewProps) {
  const [selectedQueueId, setSelectedQueueId] = useState<string>('ALL');
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const queueMap = new Map(state.queues.map((q) => [q.id, q]));
  const counterMap = new Map(state.counters.map((c) => [c.id, c]));

  const servingTokens = state.tokens
    .filter((t) => t.status === 'SERVING')
    .sort((a, b) => (b.calledAt ?? 0) - (a.calledAt ?? 0));

  const allWaiting = getOrderedWaitingTokens(state);
  const filteredWaiting =
    selectedQueueId === 'ALL'
      ? allWaiting
      : allWaiting.filter((t) => t.queueId === selectedQueueId);

  return (
    <div className="space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
            Live Concierge Dispatch
          </p>
          <h1 className="mt-1.5 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1A2E22] dark:text-[#E9E5DC]">
            Lobby Display <span className="italic font-normal">Board</span>
          </h1>
          <p className="mt-1.5 text-sm text-[#4A6152] dark:text-[#9FB0A5]">
            Active counter assignments and real-time queue turns across all service desks.
          </p>
        </div>
        <div className="font-mono tabular-nums text-xs tracking-[0.12em] uppercase text-[#4A6152] dark:text-[#9FB0A5] px-3.5 py-2 rounded-full border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/70 dark:bg-[#18241E]/70 backdrop-blur-md self-start sm:self-auto">
          {new Date(now).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </div>
      </div>

      {/* Now Serving Hero Section */}
      <section aria-labelledby="now-serving-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2
            id="now-serving-heading"
            className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]"
          >
            Now Serving
          </h2>
          <span className="text-xs font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5]">
            {servingTokens.length} active {servingTokens.length === 1 ? 'desk' : 'desks'}
          </span>
        </div>

        {servingTokens.length === 0 ? (
          <div className="group rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/75 dark:bg-[#18241E]/75 backdrop-blur-md p-12 text-center">
            <div className="flex justify-center">
              <GlassIcon icon={Monitor} size="lg" tone="sage" />
            </div>
            <p className="mt-4 font-serif text-xl font-medium text-[#1A2E22] dark:text-[#E9E5DC]">
              No tokens currently at counters
            </p>
            <p className="mt-1.5 text-sm text-[#4A6152] dark:text-[#9FB0A5] max-w-md mx-auto">
              Waiting guests will spotlight here as soon as a staff counter calls the next ticket.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <AnimatePresence mode="popLayout">
              {servingTokens.map((token) => {
                const queue = queueMap.get(token.queueId);
                const counter = token.counterId ? counterMap.get(token.counterId) : undefined;
                const isRecentlyCalled =
                  token.id === lastCalledTokenId ||
                  (token.calledAt !== null && now - token.calledAt < 6000);
                const CategoryIcon = getQueueCategoryIcon(
                  queue?.prefix ?? 'A',
                  Boolean(queue?.isPriority)
                );

                return (
                  <motion.article
                    key={`${token.id}-${token.calledAt ?? 0}`}
                    layout
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.97 }}
                    transition={{ duration: 0.28, ease: EASE }}
                    data-testid="now-serving-card"
                    className={`group rounded-3xl border bg-[#FBF9F5]/80 dark:bg-[#18241E]/80 backdrop-blur-md p-6 shadow-[0_12px_36px_rgba(26,46,34,0.06)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.3)] ${
                      isRecentlyCalled
                        ? 'animate-call-highlight border-[#1D6B48]/60 dark:border-[#78B892]/60'
                        : 'border-[#1A2E22]/12 dark:border-[#E9E5DC]/12'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <GlassIcon
                          icon={CategoryIcon}
                          size="sm"
                          tone={queue?.isPriority ? 'ochre' : 'forest'}
                        />
                        <div className="min-w-0">
                          <span className="block text-[11px] tracking-[0.16em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5] truncate">
                            {queue?.name ?? 'Service Queue'}
                          </span>
                          {queue?.isPriority && (
                            <span className="block text-[10px] tracking-[0.14em] uppercase text-[#B7791F] dark:text-[#E2B055]">
                              Priority Lane
                            </span>
                          )}
                        </div>
                      </div>
                      <StatusBadge status={token.status} />
                    </div>

                    <div className="mt-6 flex items-center justify-between gap-3">
                      <span className="font-serif tabular-nums text-5xl font-semibold tracking-tight text-[#1A2E22] dark:text-[#E9E5DC]">
                        {token.tokenNumber}
                      </span>
                      <ArrowRight
                        className="w-5 h-5 text-[#1D6B48] dark:text-[#78B892] shrink-0"
                        aria-hidden="true"
                      />
                      <div className="text-right">
                        <div className="text-[10px] tracking-[0.18em] uppercase text-[#4A6152] dark:text-[#9FB0A5]">
                          Proceed to
                        </div>
                        <div className="mt-0.5 font-serif text-xl font-semibold text-[#1D6B48] dark:text-[#78B892] whitespace-nowrap">
                          {counter?.name ?? 'Counter'}
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-dashed border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 flex items-center justify-between gap-3 text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                      <span className="truncate font-medium text-[#1A2E22] dark:text-[#E9E5DC]">
                        {token.customerName}
                      </span>
                      <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                        Called{' '}
                        {token.calledAt
                          ? new Date(token.calledAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </span>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </section>

      {/* Up Next Section */}
      <section aria-labelledby="up-next-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2
              id="up-next-heading"
              className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]"
            >
              Up Next
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5]">
              {filteredWaiting.length} waiting
            </span>
          </div>

          <div
            role="group"
            aria-label="Filter waiting queue"
            className="flex items-center gap-1.5 p-1 rounded-full bg-[#EAE5DA]/80 dark:bg-[#18241E]/90 border border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => setSelectedQueueId('ALL')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                selectedQueueId === 'ALL'
                  ? 'bg-[#1A2E22] text-[#F4F1EA] dark:bg-[#78B892] dark:text-[#111915]'
                  : 'text-[#4A6152] dark:text-[#9FB0A5] hover:text-[#1A2E22] dark:hover:text-[#E9E5DC]'
              }`}
            >
              All Queues
            </button>
            {state.queues
              .filter((q) => q.isActive)
              .map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setSelectedQueueId(q.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    selectedQueueId === q.id
                      ? 'bg-[#1A2E22] text-[#F4F1EA] dark:bg-[#78B892] dark:text-[#111915]'
                      : 'text-[#4A6152] dark:text-[#9FB0A5] hover:text-[#1A2E22] dark:hover:text-[#E9E5DC]'
                  }`}
                >
                  {q.name}
                </button>
              ))}
          </div>
        </div>

        <div className="rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/75 dark:bg-[#18241E]/75 backdrop-blur-md overflow-hidden shadow-[0_12px_36px_rgba(26,46,34,0.04)]">
          {filteredWaiting.length === 0 ? (
            <div className="p-12 text-center">
              <p className="font-serif text-lg font-medium text-[#1A2E22] dark:text-[#E9E5DC]">
                No visitors currently waiting
              </p>
              <p className="mt-1 text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                Issue a ticket from the Kiosk or tap Simulate Rush to populate the queue.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#1A2E22]/10 dark:divide-[#E9E5DC]/10">
              <AnimatePresence initial={false}>
                {filteredWaiting.map((token, idx) => {
                  const queue = queueMap.get(token.queueId);
                  const estimate = getTokenWaitEstimate(state, token.id);
                  return (
                    <motion.div
                      key={token.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -12 }}
                      transition={{ duration: 0.22, ease: EASE }}
                      data-testid="up-next-row"
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#1A2E22]/[0.03] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <span className="w-6 text-xs font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5] shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="font-serif tabular-nums text-xl font-semibold text-[#1A2E22] dark:text-[#E9E5DC] w-20 shrink-0">
                          {token.tokenNumber}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#1A2E22] dark:text-[#E9E5DC] truncate">
                            {token.customerName}
                          </div>
                          <div className="text-xs text-[#4A6152] dark:text-[#9FB0A5] truncate">
                            {queue?.name ?? 'Queue'}
                            {queue?.isPriority ? ' · Priority Queue' : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 pl-10 sm:pl-0">
                        <div
                          className={`inline-flex items-center gap-1.5 text-xs font-mono tabular-nums ${
                            estimate.status === 'COUNTERS_PAUSED'
                              ? 'text-[#9A6315] dark:text-[#E2B055]'
                              : 'text-[#4A6152] dark:text-[#9FB0A5]'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{estimate.label}</span>
                        </div>
                        <StatusBadge status={token.status} />
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
