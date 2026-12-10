import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Ticket, Users, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  getQueueWaitEstimate,
  getTokenWaitEstimate,
  getWaitingQueueTokens,
} from '../backend/queueBackend.ts';
import type { QueueStateV2, QueueToken } from '../backend/types.ts';
import { formatClockTime } from '../utils/formatters.ts';
import { getQueueCategoryIcon, GlassIcon } from './GlassIcon.tsx';
import { StatusBadge } from './StatusBadge.tsx';

interface CustomerKioskViewProps {
  state: QueueStateV2;
  isBusy: boolean;
  onIssueToken: (queueId: string, customerName: string) => Promise<QueueToken | null>;
  onCancelToken: (tokenId: string, version?: number) => Promise<void>;
}

const EASE = [0.22, 1, 0.36, 1] as const;

export function CustomerKioskView({
  state,
  isBusy,
  onIssueToken,
  onCancelToken,
}: CustomerKioskViewProps) {
  const activeQueues = state.queues.filter((q) => q.isActive);
  const [selectedQueueId, setSelectedQueueId] = useState<string>(
    () => activeQueues[0]?.id ?? ''
  );
  const [customerName, setCustomerName] = useState('');
  const [activeTicketId, setActiveTicketId] = useState<string | null>(
    () => state.kioskTokenIds[0] ?? null
  );

  useEffect(() => {
    if (!activeQueues.some((q) => q.id === selectedQueueId)) {
      setSelectedQueueId(activeQueues[0]?.id ?? '');
    }
  }, [activeQueues, selectedQueueId]);

  useEffect(() => {
    if (activeTicketId && !state.tokens.some((t) => t.id === activeTicketId)) {
      setActiveTicketId(state.kioskTokenIds[0] ?? null);
    } else if (!activeTicketId && state.kioskTokenIds.length > 0) {
      setActiveTicketId(state.kioskTokenIds[0]);
    }
  }, [state.tokens, state.kioskTokenIds, activeTicketId]);

  const queueMap = new Map(state.queues.map((q) => [q.id, q]));
  const counterMap = new Map(state.counters.map((c) => [c.id, c]));

  const kioskTokens = state.kioskTokenIds
    .map((id) => state.tokens.find((t) => t.id === id))
    .filter((t): t is QueueToken => Boolean(t));

  const activeTicket =
    (activeTicketId ? state.tokens.find((t) => t.id === activeTicketId) : null) ??
    kioskTokens[0] ??
    null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQueueId || isBusy) return;
    const issued = await onIssueToken(selectedQueueId, customerName);
    if (issued) {
      setActiveTicketId(issued.id);
      setCustomerName('');
    }
  };

  const activeQueue = activeTicket ? queueMap.get(activeTicket.queueId) : undefined;
  const activeCounter = activeTicket?.counterId
    ? counterMap.get(activeTicket.counterId)
    : undefined;
  const activeEstimate =
    activeTicket && activeTicket.status === 'WAITING'
      ? getTokenWaitEstimate(state, activeTicket.id)
      : null;

  const ActiveIcon = activeQueue
    ? getQueueCategoryIcon(activeQueue.prefix, activeQueue.isPriority)
    : Ticket;

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
          Guest Check-In
        </p>
        <h1 className="mt-1.5 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1A2E22] dark:text-[#E9E5DC]">
          Self-Service <span className="italic font-normal">Kiosk</span>
        </h1>
        <p className="mt-1.5 text-sm text-[#4A6152] dark:text-[#9FB0A5]">
          Select a service desk below to receive your numbered digital boarding pass and wait estimate.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left: Service selection & check-in form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/80 dark:bg-[#18241E]/80 backdrop-blur-md p-6 sm:p-8 space-y-7 shadow-[0_12px_36px_rgba(26,46,34,0.05)]"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
                01 · Select Service Queue
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5]">
                {activeQueues.length} available
              </span>
            </div>

            {activeQueues.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#1A2E22]/20 dark:border-[#E9E5DC]/20 p-6 text-center text-sm text-[#4A6152] dark:text-[#9FB0A5]">
                No active service queues are available. Activate or create a queue in Admin.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {activeQueues.map((queue) => {
                  const waitingCount = getWaitingQueueTokens(state, queue.id).length;
                  const estimate = getQueueWaitEstimate(state, queue.id);
                  const isSelected = selectedQueueId === queue.id;
                  const Icon = getQueueCategoryIcon(queue.prefix, queue.isPriority);

                  return (
                    <button
                      key={queue.id}
                      type="button"
                      onClick={() => setSelectedQueueId(queue.id)}
                      aria-pressed={isSelected}
                      className={`group text-left rounded-2xl border p-4 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48] dark:focus-visible:ring-[#78B892] ${
                        isSelected
                          ? 'border-[#1A2E22] dark:border-[#78B892] bg-[#1A2E22]/[0.05] dark:bg-[#78B892]/10 shadow-sm'
                          : 'border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-white/50 dark:bg-white/[0.03] hover:border-[#1A2E22]/30 dark:hover:border-[#E9E5DC]/30'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <GlassIcon
                          icon={Icon}
                          size="sm"
                          tone={queue.isPriority ? 'ochre' : 'forest'}
                        />
                        <div className="text-right">
                          <span className="font-mono tabular-nums text-[11px] tracking-[0.14em] uppercase font-semibold text-[#1D6B48] dark:text-[#78B892]">
                            Prefix {queue.prefix}
                          </span>
                          {queue.isPriority && (
                            <span className="block text-[10px] tracking-[0.14em] uppercase font-semibold text-[#B7791F] dark:text-[#E2B055]">
                              Priority
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3.5 font-serif text-lg font-semibold text-[#1A2E22] dark:text-[#E9E5DC] truncate">
                        {queue.name}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Users className="w-3.5 h-3.5" aria-hidden="true" />
                          {waitingCount} waiting
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-mono tabular-nums ${
                            estimate.status === 'COUNTERS_PAUSED'
                              ? 'text-[#B7791F] dark:text-[#E2B055]'
                              : ''
                          }`}
                        >
                          {estimate.label}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="kiosk-visitor-name"
              className="block text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]"
            >
              02 · Visitor Name{' '}
              <span className="normal-case tracking-normal font-normal opacity-75">
                (Optional)
              </span>
            </label>
            <input
              id="kiosk-visitor-name"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              maxLength={60}
              placeholder="Enter your name or leave blank for Walk-in Guest"
              className="w-full px-4 py-3 rounded-2xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-white/70 dark:bg-[#111915]/70 text-sm text-[#1A2E22] dark:text-[#E9E5DC] placeholder:text-[#4A6152]/60 dark:placeholder:text-[#9FB0A5]/50 focus:outline-none focus:ring-2 focus:ring-[#1D6B48] dark:focus:ring-[#78B892]"
            />
          </div>

          <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-[#4A6152] dark:text-[#9FB0A5]">
              Sequential tokens are reserved atomically with live wait tracking.
            </p>
            <button
              type="submit"
              disabled={isBusy || !selectedQueueId || activeQueues.length === 0}
              className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full text-sm font-semibold bg-[#1A2E22] text-[#F4F1EA] hover:bg-[#243F2F] dark:bg-[#78B892] dark:text-[#111915] dark:hover:bg-[#8CC8A4] disabled:opacity-45 disabled:cursor-not-allowed transition-colors duration-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48] dark:focus-visible:ring-[#78B892]"
            >
              <Ticket className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Get Ticket</span>
            </button>
          </div>
        </form>

        {/* Right: Boutique Boarding Pass Digital Ticket */}
        <div className="lg:col-span-5 space-y-4">
          <AnimatePresence mode="wait">
            {!activeTicket ? (
              <motion.div
                key="empty-ticket"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24, ease: EASE }}
                className="group rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/75 dark:bg-[#18241E]/75 backdrop-blur-md p-10 text-center"
              >
                <div className="flex justify-center">
                  <GlassIcon icon={Ticket} size="lg" tone="forest" />
                </div>
                <h2 className="mt-4 font-serif text-xl font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                  Your Digital <span className="italic font-normal">Pass</span>
                </h2>
                <p className="mt-1.5 text-sm text-[#4A6152] dark:text-[#9FB0A5]">
                  Choose a service desk and tap Get Ticket to mint your live boarding pass.
                </p>
              </motion.div>
            ) : (
              <motion.article
                key={activeTicket.id}
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.98 }}
                transition={{ duration: 0.28, ease: EASE }}
                data-testid="kiosk-ticket-card"
                className="group relative rounded-3xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-[#FBF9F5]/90 dark:bg-[#18241E]/85 backdrop-blur-md overflow-hidden shadow-[0_16px_44px_rgba(26,46,34,0.08)] dark:shadow-[0_16px_44px_rgba(0,0,0,0.4)]"
              >
                {/* Ticket Header */}
                <div className="p-6 pb-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <GlassIcon
                        icon={ActiveIcon}
                        size="md"
                        tone={activeQueue?.isPriority ? 'ochre' : 'forest'}
                      />
                      <div>
                        <div className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
                          {activeQueue?.name ?? 'Service Queue'}
                        </div>
                        <div className="mt-1 font-serif tabular-nums text-5xl font-semibold tracking-tight text-[#1A2E22] dark:text-[#E9E5DC]">
                          {activeTicket.tokenNumber}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={activeTicket.status} size="md" />
                  </div>
                </div>

                {/* Perforated Boarding Pass Divider */}
                <div className="relative flex items-center" aria-hidden="true">
                  <span className="-ml-3 w-6 h-6 rounded-full bg-[#F4F1EA] dark:bg-[#111915] border-r border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 shrink-0" />
                  <div className="w-full border-t border-dashed border-[#1A2E22]/20 dark:border-[#E9E5DC]/20" />
                  <span className="-mr-3 w-6 h-6 rounded-full bg-[#F4F1EA] dark:bg-[#111915] border-l border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 shrink-0" />
                </div>

                {/* Ticket Stub Details */}
                <div className="p-6 pt-5 space-y-5">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <div className="text-[10px] tracking-[0.18em] uppercase text-[#4A6152] dark:text-[#9FB0A5]">
                        Visitor
                      </div>
                      <div className="mt-1 font-semibold text-[#1A2E22] dark:text-[#E9E5DC] truncate">
                        {activeTicket.customerName}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] tracking-[0.18em] uppercase text-[#4A6152] dark:text-[#9FB0A5]">
                        Issued At
                      </div>
                      <div className="mt-1 font-mono tabular-nums font-medium text-[#1A2E22] dark:text-[#E9E5DC]">
                        {formatClockTime(activeTicket.issuedAt)}
                      </div>
                    </div>

                    {activeTicket.status === 'WAITING' && activeEstimate && (
                      <>
                        <div>
                          <div className="text-[10px] tracking-[0.18em] uppercase text-[#4A6152] dark:text-[#9FB0A5]">
                            Position Ahead
                          </div>
                          <div className="mt-1 font-mono tabular-nums font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                            {activeEstimate.positionAhead === 0
                              ? 'Next in line'
                              : `${activeEstimate.positionAhead} ahead`}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] tracking-[0.18em] uppercase text-[#4A6152] dark:text-[#9FB0A5]">
                            Estimated Wait
                          </div>
                          <div className="mt-1 font-mono tabular-nums font-semibold text-[#9A6315] dark:text-[#E2B055] inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{activeEstimate.label}</span>
                          </div>
                        </div>
                      </>
                    )}

                    {activeTicket.status === 'SERVING' && (
                      <div className="col-span-2 rounded-2xl bg-[#1D6B48]/10 dark:bg-[#78B892]/15 border border-[#1D6B48]/25 dark:border-[#78B892]/30 p-4 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[10px] tracking-[0.18em] uppercase text-[#1D6B48] dark:text-[#78B892] font-semibold">
                            Now Serving
                          </div>
                          <div className="mt-0.5 font-serif text-base font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                            Please proceed to {activeCounter?.name ?? 'assigned counter'}
                          </div>
                        </div>
                        <CheckCircle2
                          className="w-5 h-5 text-[#1D6B48] dark:text-[#78B892] shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                    )}

                    {activeTicket.status === 'SKIPPED' && (
                      <div className="col-span-2 rounded-2xl bg-[#C05621]/10 border border-[#C05621]/25 p-4 text-xs text-[#A64516] dark:text-[#E07D4B]">
                        Your number was skipped because no response was received when called. Ask staff to re-queue you or cancel below.
                      </div>
                    )}

                    {activeTicket.status === 'SERVED' && (
                      <div className="col-span-2 rounded-2xl bg-[#5C6B62]/10 border border-[#5C6B62]/20 p-4 text-xs text-[#4A5950] dark:text-[#9FB0A5]">
                        Service completed. Thank you for visiting.
                      </div>
                    )}

                    {activeTicket.status === 'CANCELLED' && (
                      <div className="col-span-2 rounded-2xl bg-[#9B2C2C]/10 border border-[#9B2C2C]/25 p-4 text-xs text-[#8F2424] dark:text-[#E07070]">
                        This ticket has been cancelled and removed from the active queue.
                      </div>
                    )}
                  </div>

                  {(activeTicket.status === 'WAITING' ||
                    activeTicket.status === 'SERVING' ||
                    activeTicket.status === 'SKIPPED') && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onCancelToken(activeTicket.id, activeTicket.version)}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold border border-[#9B2C2C]/35 dark:border-[#E07070]/35 text-[#8F2424] dark:text-[#E07070] hover:bg-[#9B2C2C]/10 disabled:opacity-45 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9B2C2C]"
                    >
                      <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Cancel My Ticket</span>
                    </button>
                  )}
                </div>
              </motion.article>
            )}
          </AnimatePresence>

          {kioskTokens.length > 1 && (
            <div className="rounded-2xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/70 dark:bg-[#18241E]/70 backdrop-blur-md p-4 space-y-2.5">
              <div className="text-[10px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
                Recent Kiosk Passes
              </div>
              <div className="flex flex-wrap gap-2">
                {kioskTokens.map((tok) => (
                  <button
                    key={tok.id}
                    type="button"
                    onClick={() => setActiveTicketId(tok.id)}
                    className={`inline-flex items-center px-3.5 py-1.5 rounded-full border text-xs font-mono tabular-nums transition-colors ${
                      activeTicket?.id === tok.id
                        ? 'bg-[#1A2E22] text-[#F4F1EA] border-[#1A2E22] dark:bg-[#78B892] dark:text-[#111915] dark:border-[#78B892]'
                        : 'border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 text-[#4A6152] dark:text-[#9FB0A5] hover:border-[#1A2E22]/35'
                    }`}
                  >
                    {tok.tokenNumber}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
