import { useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  CheckCircle2,
  Clock,
  Headset,
  Hourglass,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  getAnalytics,
  getQueueWaitEstimate,
  getWaitingQueueTokens,
} from '../backend/queueBackend.ts';
import type {
  CounterStatus,
  DiagnosticsReport,
  QueueStateV2,
  ServiceCounter,
  ServiceQueue,
  TokenStatus,
} from '../backend/types.ts';
import { formatClockTime, formatSecondsCompact } from '../utils/formatters.ts';
import { CounterFormModal, QueueFormModal } from './AdminModals.tsx';
import { getQueueCategoryIcon, GlassIcon } from './GlassIcon.tsx';
import { StatusBadge } from './StatusBadge.tsx';

interface AdminAnalyticsViewProps {
  state: QueueStateV2;
  isBusy: boolean;
  onSaveQueue: (data: {
    id?: string;
    name: string;
    prefix: string;
    defaultServiceSeconds: number;
    isPriority: boolean;
  }) => Promise<string | null>;
  onToggleQueueActive: (queueId: string) => Promise<void>;
  onDeleteQueue: (queueId: string) => Promise<void>;
  onSaveCounter: (data: {
    id?: string;
    name: string;
    status: CounterStatus;
    assignedQueueIds: string[];
  }) => Promise<string | null>;
  onToggleCounterStatus: (counterId: string) => Promise<void>;
  onRequeueToken: (tokenId: string, version?: number) => Promise<void>;
  onCancelToken: (tokenId: string, version?: number) => Promise<void>;
  onRunDiagnostics: () => Promise<DiagnosticsReport>;
}

const STATUS_FILTERS: { id: 'ALL' | TokenStatus; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'WAITING', label: 'Waiting' },
  { id: 'SERVING', label: 'Serving' },
  { id: 'SERVED', label: 'Served' },
  { id: 'SKIPPED', label: 'Skipped' },
  { id: 'CANCELLED', label: 'Cancelled' },
];

export function AdminAnalyticsView({
  state,
  isBusy,
  onSaveQueue,
  onToggleQueueActive,
  onDeleteQueue,
  onSaveCounter,
  onToggleCounterStatus,
  onRequeueToken,
  onCancelToken,
  onRunDiagnostics,
}: AdminAnalyticsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TokenStatus>('ALL');
  const [queueFilter, setQueueFilter] = useState<string>('ALL');
  const [editingQueue, setEditingQueue] = useState<ServiceQueue | null | undefined>(
    undefined
  );
  const [editingCounter, setEditingCounter] = useState<ServiceCounter | null | undefined>(
    undefined
  );
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);

  const analytics = getAnalytics(state);
  const queueMap = new Map(state.queues.map((q) => [q.id, q]));
  const counterMap = new Map(state.counters.map((c) => [c.id, c]));

  const filteredTokens = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...state.tokens]
      .sort((a, b) => b.issuedAt - a.issuedAt)
      .filter((token) => {
        if (statusFilter !== 'ALL' && token.status !== statusFilter) return false;
        if (queueFilter !== 'ALL' && token.queueId !== queueFilter) return false;
        if (q) {
          const queueName = queueMap.get(token.queueId)?.name.toLowerCase() ?? '';
          const match =
            token.tokenNumber.toLowerCase().includes(q) ||
            token.customerName.toLowerCase().includes(q) ||
            queueName.includes(q);
          if (!match) return false;
        }
        return true;
      });
  }, [state.tokens, searchQuery, statusFilter, queueFilter, queueMap]);

  const handleDiagnosticsClick = async () => {
    if (runningDiagnostics) return;
    setRunningDiagnostics(true);
    try {
      const report = await onRunDiagnostics();
      setDiagnostics(report);
    } finally {
      setRunningDiagnostics(false);
    }
  };

  const kpis = [
    {
      label: 'Total Served',
      value: String(analytics.totalServed),
      sub: 'Completed tickets',
      icon: CheckCircle2,
      tone: 'forest' as const,
      accent: 'text-[#1D6B48] dark:text-[#78B892]',
    },
    {
      label: 'Currently Waiting',
      value: String(analytics.currentlyWaiting),
      sub: `${analytics.currentlyServing} currently serving`,
      icon: Hourglass,
      tone: 'ochre' as const,
      accent: 'text-[#9A6315] dark:text-[#E2B055]',
    },
    {
      label: 'Avg Wait Time',
      value: formatSecondsCompact(analytics.avgWaitSeconds),
      sub: 'Issued to counter call',
      icon: Clock,
      tone: 'sage' as const,
      accent: 'text-[#1A2E22] dark:text-[#E9E5DC]',
    },
    {
      label: 'Avg Service Time',
      value: formatSecondsCompact(analytics.avgServiceSeconds),
      sub: 'Rolling counter benchmark',
      icon: Activity,
      tone: 'forest' as const,
      accent: 'text-[#1A2E22] dark:text-[#E9E5DC]',
    },
  ];

  return (
    <div className="space-y-9">
      <div>
        <p className="text-[11px] tracking-[0.18em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
          Atelier Telemetry
        </p>
        <h1 className="mt-1.5 font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1A2E22] dark:text-[#E9E5DC]">
          Admin &amp; <span className="italic font-normal">Analytics</span>
        </h1>
        <p className="mt-1.5 text-sm text-[#4A6152] dark:text-[#9FB0A5]">
          Configure service queues and counters, monitor throughput metrics, and audit every token.
        </p>
      </div>

      {/* Live KPI Strip */}
      <section aria-label="Key performance metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="group rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/80 dark:bg-[#18241E]/80 backdrop-blur-md p-5 shadow-[0_8px_28px_rgba(26,46,34,0.04)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] tracking-[0.16em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
                {kpi.label}
              </span>
              <GlassIcon icon={kpi.icon} size="sm" tone={kpi.tone} />
            </div>
            <div
              className={`mt-3 font-serif tabular-nums text-3xl font-semibold tracking-tight ${kpi.accent}`}
            >
              {kpi.value}
            </div>
            <div className="mt-1 text-xs text-[#4A6152] dark:text-[#9FB0A5]">
              {kpi.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Queue & Counter Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Service Queues */}
        <section className="rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/80 dark:bg-[#18241E]/80 backdrop-blur-md overflow-hidden">
          <div className="px-6 py-5 border-b border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                Service Queues
              </h2>
              <p className="text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                Prefixes, baseline duration, and priority routing
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setEditingQueue(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#1A2E22] text-[#F4F1EA] hover:bg-[#243F2F] dark:bg-[#78B892] dark:text-[#111915] dark:hover:bg-[#8CC8A4] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>New Queue</span>
            </button>
          </div>

          <div className="divide-y divide-[#1A2E22]/10 dark:divide-[#E9E5DC]/10">
            {state.queues.map((queue) => {
              const waiting = getWaitingQueueTokens(state, queue.id).length;
              const est = getQueueWaitEstimate(state, queue.id);
              const Icon = getQueueCategoryIcon(queue.prefix, queue.isPriority);
              return (
                <div
                  key={queue.id}
                  className={`group px-6 py-4 flex items-center justify-between gap-3 ${
                    !queue.isActive ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <GlassIcon
                      icon={Icon}
                      size="sm"
                      tone={queue.isPriority ? 'ochre' : 'forest'}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums text-xs font-bold text-[#1D6B48] dark:text-[#78B892]">
                          {queue.prefix}
                        </span>
                        <span className="font-serif text-base font-semibold text-[#1A2E22] dark:text-[#E9E5DC] truncate">
                          {queue.name}
                        </span>
                        {queue.isPriority && (
                          <span className="text-[10px] tracking-[0.14em] uppercase font-semibold text-[#B7791F] dark:text-[#E2B055]">
                            · Priority
                          </span>
                        )}
                        {!queue.isActive && (
                          <span className="text-[10px] tracking-[0.14em] uppercase font-semibold text-[#5C6B62] dark:text-[#9FB0A5]">
                            · Archived
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-[#4A6152] dark:text-[#9FB0A5] font-mono tabular-nums">
                        <span>{Math.round(queue.defaultServiceSeconds / 60)}m baseline</span>
                        <span aria-hidden="true">·</span>
                        <span>{waiting} waiting</span>
                        <span aria-hidden="true">·</span>
                        <span>Next #{queue.nextSequence}</span>
                        <span aria-hidden="true">·</span>
                        <span>{est.label}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onToggleQueueActive(queue.id)}
                      aria-label={
                        queue.isActive
                          ? `Archive queue ${queue.name}`
                          : `Restore queue ${queue.name}`
                      }
                      title={queue.isActive ? 'Archive queue' : 'Restore queue'}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 text-[#4A6152] dark:text-[#9FB0A5] hover:bg-[#1A2E22]/5 dark:hover:bg-white/5 disabled:opacity-45 transition-colors"
                    >
                      <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDeleteQueue(queue.id)}
                      aria-label={`Delete queue ${queue.name}`}
                      title="Delete queue"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-[#9B2C2C]/25 text-[#8F2424] dark:text-[#E07070] hover:bg-[#9B2C2C]/10 disabled:opacity-45 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setEditingQueue(queue)}
                      aria-label={`Edit queue ${queue.name}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium border border-[#1A2E22]/20 dark:border-[#E9E5DC]/20 text-[#1A2E22] dark:text-[#E9E5DC] hover:bg-[#1A2E22]/5 dark:hover:bg-white/5 disabled:opacity-45 transition-colors shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Service Counters */}
        <section className="rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/80 dark:bg-[#18241E]/80 backdrop-blur-md overflow-hidden">
          <div className="px-6 py-5 border-b border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                Service Counters
              </h2>
              <p className="text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                Desk assignments and rolling service averages
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setEditingCounter(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#1A2E22] text-[#F4F1EA] hover:bg-[#243F2F] dark:bg-[#78B892] dark:text-[#111915] dark:hover:bg-[#8CC8A4] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>New Counter</span>
            </button>
          </div>

          <div className="divide-y divide-[#1A2E22]/10 dark:divide-[#E9E5DC]/10">
            {state.counters.map((counter) => {
              const assignedNames = counter.assignedQueueIds
                .map((id) => queueMap.get(id)?.name)
                .filter(Boolean)
                .join(' · ');
              return (
                <div
                  key={counter.id}
                  className="group px-6 py-4 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <GlassIcon
                      icon={Headset}
                      size="sm"
                      tone={counter.status === 'ONLINE' ? 'forest' : 'ochre'}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span className="font-serif text-base font-semibold text-[#1A2E22] dark:text-[#E9E5DC] truncate">
                          {counter.name}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onToggleCounterStatus(counter.id)}
                          className={`px-2.5 py-0.5 rounded-full border text-[10px] tracking-[0.14em] uppercase font-semibold transition-colors disabled:opacity-45 ${
                            counter.status === 'ONLINE'
                              ? 'bg-[#1D6B48]/12 text-[#1D6B48] border-[#1D6B48]/30 dark:bg-[#78B892]/15 dark:text-[#78B892] dark:border-[#78B892]/30 hover:bg-[#1D6B48]/20'
                              : 'bg-[#B7791F]/12 text-[#9A6315] border-[#B7791F]/30 dark:bg-[#E2B055]/15 dark:text-[#E2B055] dark:border-[#E2B055]/30 hover:bg-[#B7791F]/20'
                          }`}
                        >
                          {counter.status === 'ONLINE' ? 'Online' : 'Paused'}
                        </button>
                      </div>
                      <div className="mt-0.5 text-xs text-[#4A6152] dark:text-[#9FB0A5] truncate">
                        {assignedNames || 'No assigned queues'}
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          {counter.servedCount} served (avg{' '}
                          {formatSecondsCompact(counter.rollingAvgServiceSeconds)})
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setEditingCounter(counter)}
                    aria-label={`Edit ${counter.name}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium border border-[#1A2E22]/20 dark:border-[#E9E5DC]/20 text-[#1A2E22] dark:text-[#E9E5DC] hover:bg-[#1A2E22]/5 dark:hover:bg-white/5 disabled:opacity-45 transition-colors shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Full Activity Log */}
      <section className="rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/80 dark:bg-[#18241E]/80 backdrop-blur-md overflow-hidden">
        <div className="p-6 border-b border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                Token Activity Log
              </h2>
              <p className="text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                Showing {filteredTokens.length} of {state.tokens.length} total tokens
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#4A6152] dark:text-[#9FB0A5] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search token or visitor"
                  placeholder="Search token or visitor..."
                  className="w-full sm:w-56 pl-9 pr-4 py-2 rounded-full border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-white/80 dark:bg-[#111915] text-xs text-[#1A2E22] dark:text-[#E9E5DC] placeholder:text-[#4A6152]/60 focus:outline-none focus:ring-2 focus:ring-[#1D6B48] dark:focus:ring-[#78B892]"
                />
              </div>

              <select
                value={queueFilter}
                onChange={(e) => setQueueFilter(e.target.value)}
                aria-label="Filter by queue"
                className="px-4 py-2 rounded-full border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-white/80 dark:bg-[#111915] text-xs text-[#1A2E22] dark:text-[#E9E5DC] focus:outline-none focus:ring-2 focus:ring-[#1D6B48] dark:focus:ring-[#78B892]"
              >
                <option value="ALL">All Queues</option>
                {state.queues.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter by status"
            className="flex items-center gap-1 p-1 rounded-full bg-[#EAE5DA]/80 dark:bg-[#111915]/80 border border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 overflow-x-auto"
          >
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === f.id
                    ? 'bg-[#1A2E22] text-[#F4F1EA] dark:bg-[#78B892] dark:text-[#111915]'
                    : 'text-[#4A6152] dark:text-[#9FB0A5] hover:text-[#1A2E22] dark:hover:text-[#E9E5DC]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTokens.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="font-serif text-lg font-medium text-[#1A2E22] dark:text-[#E9E5DC]">
              No matching tokens found
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setQueueFilter('ALL');
              }}
              className="px-5 py-2 rounded-full text-xs font-medium border border-[#1A2E22]/20 dark:border-[#E9E5DC]/20 text-[#1A2E22] dark:text-[#E9E5DC] hover:bg-[#1A2E22]/5 dark:hover:bg-white/5 transition-colors"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 text-[10px] tracking-[0.16em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
                  <th className="py-3.5 px-5">Token</th>
                  <th className="py-3.5 px-4">Visitor</th>
                  <th className="py-3.5 px-4">Queue</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Counter</th>
                  <th className="py-3.5 px-4 text-right">Wait</th>
                  <th className="py-3.5 px-4 text-right">Service</th>
                  <th className="py-3.5 px-4 text-right">Issued</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A2E22]/8 dark:divide-[#E9E5DC]/8 text-xs">
                {filteredTokens.map((token) => {
                  const queue = queueMap.get(token.queueId);
                  const counter = token.counterId ? counterMap.get(token.counterId) : null;
                  const isTerminal =
                    token.status === 'SERVED' || token.status === 'CANCELLED';
                  return (
                    <tr
                      key={token.id}
                      className="hover:bg-[#1A2E22]/[0.025] dark:hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-3.5 px-5 font-serif tabular-nums text-sm font-semibold text-[#1A2E22] dark:text-[#E9E5DC] whitespace-nowrap">
                        {token.tokenNumber}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-[#1A2E22] dark:text-[#E9E5DC] max-w-[160px] truncate">
                        {token.customerName}
                      </td>
                      <td className="py-3.5 px-4 text-[#4A6152] dark:text-[#9FB0A5] whitespace-nowrap">
                        {queue?.name ?? '—'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusBadge status={token.status} />
                      </td>
                      <td className="py-3.5 px-4 text-[#4A6152] dark:text-[#9FB0A5] whitespace-nowrap">
                        {counter?.name ?? '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5] whitespace-nowrap">
                        {formatSecondsCompact(token.waitDurationSeconds)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5] whitespace-nowrap">
                        {formatSecondsCompact(token.serviceDurationSeconds)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#4A6152] dark:text-[#9FB0A5] whitespace-nowrap">
                        {formatClockTime(token.issuedAt)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        {isTerminal ? (
                          <span className="text-[11px] text-[#4A6152]/60 dark:text-[#9FB0A5]/50">
                            Locked
                          </span>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {token.status === 'SKIPPED' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => onRequeueToken(token.id, token.version)}
                                aria-label={`Re-queue ${token.tokenNumber}`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full font-semibold bg-[#B7791F]/15 text-[#9A6315] dark:text-[#E2B055] hover:bg-[#B7791F]/25 disabled:opacity-45 transition-colors"
                              >
                                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                <span>Re-queue</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => onCancelToken(token.id, token.version)}
                              aria-label={`Cancel ${token.tokenNumber}`}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded-full font-medium text-[#8F2424] dark:text-[#E07070] hover:bg-[#9B2C2C]/10 disabled:opacity-45 transition-colors"
                            >
                              <XCircle className="w-3 h-3" aria-hidden="true" />
                              <span>Cancel</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Subtle Backend Self-Diagnostics Panel */}
      <section
        aria-labelledby="diagnostics-heading"
        className="group rounded-3xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/75 dark:bg-[#18241E]/75 backdrop-blur-md p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <GlassIcon icon={ShieldCheck} size="sm" tone="forest" />
            <div>
              <h2
                id="diagnostics-heading"
                className="font-serif text-lg font-semibold text-[#1A2E22] dark:text-[#E9E5DC]"
              >
                Backend Integrity Checks
              </h2>
              <p className="text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                Verify atomic token sequencing, concurrent dispatch locking, duplicate rejection, and wait math.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={runningDiagnostics}
            onClick={handleDiagnosticsClick}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold border border-[#1A2E22]/20 dark:border-[#E9E5DC]/20 text-[#1A2E22] dark:text-[#E9E5DC] hover:bg-[#1A2E22]/5 dark:hover:bg-white/5 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {runningDiagnostics ? 'Running Checks...' : 'Run Backend Checks'}
            </span>
          </button>
        </div>

        {diagnostics && (
          <div
            data-testid="diagnostics-report"
            className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-dashed border-[#1A2E22]/12 dark:border-[#E9E5DC]/12"
          >
            {diagnostics.checks.map((check) => (
              <div
                key={check.id}
                className="rounded-2xl border border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 bg-white/50 dark:bg-white/[0.03] px-4 py-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                    {check.name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#4A6152] dark:text-[#9FB0A5]">
                    {check.detail}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full border text-[10px] tracking-[0.14em] uppercase font-semibold whitespace-nowrap shrink-0 ${
                    check.passed
                      ? 'bg-[#1D6B48]/12 text-[#1D6B48] border-[#1D6B48]/30 dark:bg-[#78B892]/15 dark:text-[#78B892] dark:border-[#78B892]/30'
                      : 'bg-[#9B2C2C]/12 text-[#8F2424] border-[#9B2C2C]/30 dark:bg-[#E07070]/15 dark:text-[#E07070] dark:border-[#E07070]/30'
                  }`}
                >
                  {check.passed ? 'Pass' : 'Fail'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {editingQueue !== undefined && (
        <QueueFormModal
          initialQueue={editingQueue}
          onClose={() => setEditingQueue(undefined)}
          onSubmit={onSaveQueue}
        />
      )}

      {editingCounter !== undefined && (
        <CounterFormModal
          initialCounter={editingCounter}
          queues={state.queues}
          onClose={() => setEditingCounter(undefined)}
          onSubmit={onSaveCounter}
        />
      )}
    </div>
  );
}
