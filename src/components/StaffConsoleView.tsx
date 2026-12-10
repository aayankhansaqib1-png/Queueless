import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Headset,
  PauseCircle,
  PhoneCall,
  PlayCircle,
  RotateCcw,
  SkipForward,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { getTokenWaitEstimate } from '../backend/queueBackend.ts';
import type { QueueStateV2 } from '../backend/types.ts';
import { formatElapsedMMSS } from '../utils/formatters.ts';
import { GlassIcon } from './GlassIcon.tsx';
import { StatusBadge } from './StatusBadge.tsx';

interface StaffConsoleViewProps {
  state: QueueStateV2;
  isBusy: boolean;
  onToggleCounterStatus: (counterId: string) => Promise<void>;
  onCallNext: (counterId: string) => Promise<void>;
  onMarkServed: (tokenId: string, version?: number) => Promise<void>;
  onSkipToken: (tokenId: string, version?: number) => Promise<void>;
  onCancelToken: (tokenId: string, version?: number) => Promise<void>;
  onRequeueToken: (tokenId: string, version?: number) => Promise<void>;
}

const EASE = [0.22, 1, 0.36, 1] as const;

export function StaffConsoleView({
  state,
  isBusy,
  onToggleCounterStatus,
  onCallNext,
  onMarkServed,
  onSkipToken,
  onCancelToken,
  onRequeueToken,
}: StaffConsoleViewProps) {
  const [selectedCounterId, setSelectedCounterId] = useState<string>(
    () => state.counters[0]?.id ?? ''
  );
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!state.counters.some((c) => c.id === selectedCounterId)) {
      setSelectedCounterId(state.counters[0]?.id ?? '');
    }
  }, [state.counters, selectedCounterId]);

  const queueMap = new Map(state.queues.map((q) => [q.id, q]));
  const selectedCounter = state.counters.find((c) => c.id === selectedCounterId);

  const currentToken = selectedCounter
    ? state.tokens.find(
        (t) =>
          t.status === 'SERVING' &&
          (t.id === selectedCounter.currentTokenId || t.counterId === selectedCounter.id)
      )
    : undefined;

  const assignedSet = new Set(selectedCounter?.assignedQueueIds ?? []);
  const waitingForCounter = state.tokens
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

  const skippedTokens = state.tokens
    .filter((t) => t.status === 'SKIPPED')
    .sort((a, b) => (b.completedAt ?? b.issuedAt) - (a.completedAt ?? a.issuedAt));

  const nextCandidate = waitingForCounter[0] ?? null;
  const canCallNext =
    !isBusy &&
    Boolean(selectedCounter) &&
    selectedCounter?.status === 'ONLINE' &&
    !currentToken &&
    Boolean(nextCandidate);

  const elapsedMs =
    currentToken && currentToken.calledAt ? Math.max(0, now - currentToken.calledAt) : 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
            Desk Operations
          </p>
          <h1 className="mt-1.5 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1A2E22] dark:text-[#E9E5DC]">
            Staff Counter <span className="italic font-normal">Console</span>
          </h1>
          <p className="mt-1.5 text-sm text-[#4A6152] dark:text-[#9FB0A5]">
            Control counter availability, dispatch priority-ordered tickets, and track service duration.
          </p>
        </div>

        {/* Counter Switcher */}
        <div
          role="tablist"
          aria-label="Select counter desk"
          className="flex items-center gap-1 p-1 rounded-full bg-[#EAE5DA]/80 dark:bg-[#18241E]/90 border border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 overflow-x-auto self-start sm:self-auto"
        >
          {state.counters.map((counter) => {
            const isSelected = counter.id === selectedCounter?.id;
            const isServing = Boolean(
              state.tokens.find(
                (t) =>
                  t.status === 'SERVING' &&
                  (t.id === counter.currentTokenId || t.counterId === counter.id)
              )
            );
            return (
              <button
                key={counter.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedCounterId(counter.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48] dark:focus-visible:ring-[#78B892] ${
                  isSelected
                    ? 'bg-[#1A2E22] text-[#F4F1EA] dark:bg-[#78B892] dark:text-[#111915]'
                    : 'text-[#4A6152] dark:text-[#9FB0A5] hover:text-[#1A2E22] dark:hover:text-[#E9E5DC]'
                }`}
              >
                <span>{counter.name}</span>
                <span
                  className={`text-[10px] tracking-[0.1em] uppercase font-mono ${
                    isSelected
                      ? 'opacity-80'
                      : counter.status === 'ONLINE'
                      ? isServing
                        ? 'text-[#1D6B48] dark:text-[#78B892]'
                        : 'opacity-70'
                      : 'text-[#B7791F] dark:text-[#E2B055]'
                  }`}
                >
                  {counter.status === 'PAUSED' ? 'Paused' : isServing ? 'Busy' : 'Ready'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {!selectedCounter ? (
        <div className="rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/75 dark:bg-[#18241E]/75 p-10 text-center text-sm text-[#4A6152] dark:text-[#9FB0A5]">
          No counters configured. Create a counter in Admin.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Desk Card */}
          <section className="group rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/80 dark:bg-[#18241E]/80 backdrop-blur-md p-6 sm:p-8 space-y-6 shadow-[0_12px_36px_rgba(26,46,34,0.06)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-dashed border-[#1A2E22]/15 dark:border-[#E9E5DC]/15">
              <div className="flex items-start gap-4">
                <GlassIcon
                  icon={Headset}
                  size="md"
                  tone={selectedCounter.status === 'ONLINE' ? 'forest' : 'ochre'}
                />
                <div>
                  <div className="flex items-center gap-3">
                    <h2 className="font-serif text-2xl font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                      {selectedCounter.name}
                    </h2>
                    <span
                      className={`inline-flex items-center px-3 py-0.5 rounded-full border text-[10px] tracking-[0.16em] uppercase font-semibold ${
                        selectedCounter.status === 'ONLINE'
                          ? 'bg-[#1D6B48]/12 text-[#1D6B48] border-[#1D6B48]/30 dark:bg-[#78B892]/15 dark:text-[#78B892] dark:border-[#78B892]/30'
                          : 'bg-[#B7791F]/12 text-[#9A6315] border-[#B7791F]/30 dark:bg-[#E2B055]/15 dark:text-[#E2B055] dark:border-[#E2B055]/30'
                      }`}
                    >
                      {selectedCounter.status === 'ONLINE' ? 'Online' : 'Paused'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                    Assigned Queues:{' '}
                    <span className="text-[#1A2E22] dark:text-[#E9E5DC] font-medium">
                      {selectedCounter.assignedQueueIds
                        .map((id) => queueMap.get(id)?.name)
                        .filter(Boolean)
                        .join(' · ') || 'None'}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => onToggleCounterStatus(selectedCounter.id)}
                className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48] dark:focus-visible:ring-[#78B892] ${
                  selectedCounter.status === 'ONLINE'
                    ? 'border-[#B7791F]/35 bg-[#B7791F]/10 text-[#9A6315] dark:text-[#E2B055] hover:bg-[#B7791F]/20'
                    : 'border-[#1D6B48]/35 bg-[#1D6B48]/10 text-[#1D6B48] dark:text-[#78B892] hover:bg-[#1D6B48]/20'
                }`}
              >
                {selectedCounter.status === 'ONLINE' ? (
                  <>
                    <PauseCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Pause Counter</span>
                  </>
                ) : (
                  <>
                    <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Go Online</span>
                  </>
                )}
              </button>
            </div>

            <AnimatePresence mode="wait">
              {currentToken ? (
                <motion.div
                  key={currentToken.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24, ease: EASE }}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
                >
                  <div className="lg:col-span-6 space-y-2">
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
                        Currently Serving
                      </span>
                      <StatusBadge status={currentToken.status} />
                    </div>
                    <div className="font-serif tabular-nums text-5xl font-semibold tracking-tight text-[#1A2E22] dark:text-[#E9E5DC]">
                      {currentToken.tokenNumber}
                    </div>
                    <div className="text-sm text-[#4A6152] dark:text-[#9FB0A5]">
                      <span className="font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                        {currentToken.customerName}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{queueMap.get(currentToken.queueId)?.name ?? 'Service'}</span>
                    </div>
                  </div>

                  <div className="lg:col-span-2">
                    <div className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
                      Elapsed
                    </div>
                    <div
                      data-testid="staff-stopwatch"
                      className="mt-1 font-mono tabular-nums text-3xl font-bold text-[#1D6B48] dark:text-[#78B892]"
                    >
                      {formatElapsedMMSS(elapsedMs)}
                    </div>
                  </div>

                  <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onMarkServed(currentToken.id, currentToken.version)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full text-sm font-semibold bg-[#1A2E22] text-[#F4F1EA] hover:bg-[#243F2F] dark:bg-[#78B892] dark:text-[#111915] dark:hover:bg-[#8CC8A4] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48]"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Mark Served</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onSkipToken(currentToken.id, currentToken.version)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-sm font-medium border border-[#C05621]/35 bg-[#C05621]/10 text-[#A64516] dark:text-[#E07D4B] hover:bg-[#C05621]/20 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C05621]"
                    >
                      <SkipForward className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Skip</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onCancelToken(currentToken.id, currentToken.version)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-sm font-medium border border-[#9B2C2C]/35 bg-[#9B2C2C]/10 text-[#8F2424] dark:text-[#E07070] hover:bg-[#9B2C2C]/20 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B2C2C]"
                    >
                      <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="idle-desk"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22, ease: EASE }}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2"
                >
                  <div className="space-y-1">
                    <div className="font-serif text-xl font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                      {selectedCounter.status === 'PAUSED'
                        ? 'Counter is paused'
                        : nextCandidate
                        ? `Ready to call ${nextCandidate.tokenNumber}`
                        : 'No waiting visitors in assigned queues'}
                    </div>
                    <p className="text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                      {selectedCounter.status === 'PAUSED'
                        ? 'Switch this counter to Online to dispatch the next waiting token.'
                        : nextCandidate
                        ? `${nextCandidate.customerName} · ${
                            queueMap.get(nextCandidate.queueId)?.name ?? 'Queue'
                          }${queueMap.get(nextCandidate.queueId)?.isPriority ? ' (Priority)' : ''}`
                        : 'New visitors from the Kiosk or Simulate Rush will appear here.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCallNext(selectedCounter.id)}
                    disabled={!canCallNext}
                    className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold bg-[#1A2E22] text-[#F4F1EA] hover:bg-[#243F2F] dark:bg-[#78B892] dark:text-[#111915] dark:hover:bg-[#8CC8A4] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48]"
                  >
                    <PhoneCall className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Call Next</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </section>

          {/* Lower 2-Column Split: Assigned Queue & Skipped Re-queue */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Assigned Waiting Queue */}
            <section className="rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/75 dark:bg-[#18241E]/75 backdrop-blur-md overflow-hidden">
              <div className="px-6 py-4 border-b border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 flex items-center justify-between">
                <h3 className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
                  Waiting for {selectedCounter.name}
                </h3>
                <span className="text-xs font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5]">
                  {waitingForCounter.length} in line
                </span>
              </div>

              {waitingForCounter.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                  Assigned queues are currently clear.
                </div>
              ) : (
                <div className="divide-y divide-[#1A2E22]/10 dark:divide-[#E9E5DC]/10 max-h-96 overflow-y-auto">
                  {waitingForCounter.map((token, idx) => {
                    const queue = queueMap.get(token.queueId);
                    const estimate = getTokenWaitEstimate(state, token.id);
                    return (
                      <div
                        key={token.id}
                        className="px-6 py-4 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-xs font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5] w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="font-serif tabular-nums text-lg font-semibold text-[#1A2E22] dark:text-[#E9E5DC] shrink-0">
                            {token.tokenNumber}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#1A2E22] dark:text-[#E9E5DC] truncate">
                              {token.customerName}
                            </div>
                            <div className="text-xs text-[#4A6152] dark:text-[#9FB0A5] truncate">
                              {queue?.name}
                              {queue?.isPriority ? ' · Priority' : ''}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5] shrink-0">
                          {estimate.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Skipped Tokens Recovery */}
            <section className="rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/75 dark:bg-[#18241E]/75 backdrop-blur-md overflow-hidden">
              <div className="px-6 py-4 border-b border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 flex items-center justify-between">
                <h3 className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
                  Skipped Tokens
                </h3>
                <span className="text-xs font-mono tabular-nums text-[#A64516] dark:text-[#E07D4B]">
                  {skippedTokens.length} skipped
                </span>
              </div>

              {skippedTokens.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                  No skipped visitors awaiting re-queue.
                </div>
              ) : (
                <div className="divide-y divide-[#1A2E22]/10 dark:divide-[#E9E5DC]/10 max-h-96 overflow-y-auto">
                  {skippedTokens.map((token) => {
                    const queue = queueMap.get(token.queueId);
                    return (
                      <div
                        key={token.id}
                        className="px-6 py-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5">
                            <span className="font-serif tabular-nums text-lg font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                              {token.tokenNumber}
                            </span>
                            <StatusBadge status={token.status} />
                          </div>
                          <div className="mt-1 text-xs text-[#4A6152] dark:text-[#9FB0A5] truncate">
                            {token.customerName} · {queue?.name ?? 'Queue'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onRequeueToken(token.id, token.version)}
                            aria-label={`Re-queue ${token.tokenNumber}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#B7791F]/15 text-[#9A6315] dark:text-[#E2B055] border border-[#B7791F]/30 hover:bg-[#B7791F]/25 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Re-queue</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onCancelToken(token.id, token.version)}
                            aria-label={`Cancel ${token.tokenNumber}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-[#8F2424] dark:text-[#E07070] hover:bg-[#9B2C2C]/10 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
