import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { CounterStatus, ServiceCounter, ServiceQueue } from '../backend/types.ts';

interface QueueModalProps {
  initialQueue: ServiceQueue | null;
  onClose: () => void;
  onSubmit: (data: {
    id?: string;
    name: string;
    prefix: string;
    defaultServiceSeconds: number;
    isPriority: boolean;
  }) => Promise<string | null>;
}

export function QueueFormModal({ initialQueue, onClose, onSubmit }: QueueModalProps) {
  const [name, setName] = useState(initialQueue?.name ?? '');
  const [prefix, setPrefix] = useState(initialQueue?.prefix ?? '');
  const [baselineMinutes, setBaselineMinutes] = useState(
    String(
      initialQueue ? Math.max(1, Math.round(initialQueue.defaultServiceSeconds / 60)) : 3
    )
  );
  const [isPriority, setIsPriority] = useState(initialQueue?.isPriority ?? false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const err = await onSubmit({
      id: initialQueue?.id,
      name,
      prefix,
      defaultServiceSeconds: Math.round(Number(baselineMinutes) * 60),
      isPriority,
    });
    setSubmitting(false);
    if (err) {
      setError(err);
    } else {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A2E22]/55 dark:bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="queue-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-[#FBF9F5] dark:bg-[#18241E] p-7 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between gap-4">
          <h2
            id="queue-modal-title"
            className="font-serif text-2xl font-semibold text-[#1A2E22] dark:text-[#E9E5DC]"
          >
            {initialQueue ? 'Edit Service Queue' : 'Create Service Queue'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-full text-[#4A6152] dark:text-[#9FB0A5] hover:bg-[#1A2E22]/5 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[#9B2C2C]/30 bg-[#9B2C2C]/10 px-4 py-3 text-xs text-[#8F2424] dark:text-[#E07070]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="queue-name-input"
              className="block text-[11px] tracking-[0.16em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]"
            >
              Queue Name
            </label>
            <input
              id="queue-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Document Verification"
              required
              className="w-full px-4 py-2.5 rounded-2xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-white/80 dark:bg-[#111915] text-sm text-[#1A2E22] dark:text-[#E9E5DC] focus:outline-none focus:ring-2 focus:ring-[#1D6B48] dark:focus:ring-[#78B892]"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="queue-prefix-input"
                className="block text-[11px] tracking-[0.16em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]"
              >
                Token Prefix
              </label>
              <input
                id="queue-prefix-input"
                type="text"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value.toUpperCase())}
                maxLength={3}
                placeholder="D"
                required
                className="w-full px-4 py-2.5 rounded-2xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-white/80 dark:bg-[#111915] font-mono text-sm uppercase text-[#1A2E22] dark:text-[#E9E5DC] focus:outline-none focus:ring-2 focus:ring-[#1D6B48] dark:focus:ring-[#78B892]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="queue-baseline-input"
                className="block text-[11px] tracking-[0.16em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]"
              >
                Baseline Duration (min)
              </label>
              <input
                id="queue-baseline-input"
                type="number"
                min={1}
                max={120}
                value={baselineMinutes}
                onChange={(e) => setBaselineMinutes(e.target.value)}
                required
                className="w-full px-4 py-2.5 rounded-2xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-white/80 dark:bg-[#111915] font-mono tabular-nums text-sm text-[#1A2E22] dark:text-[#E9E5DC] focus:outline-none focus:ring-2 focus:ring-[#1D6B48] dark:focus:ring-[#78B892]"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={isPriority}
              onChange={(e) => setIsPriority(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#1A2E22]/30 text-[#1D6B48] focus:ring-[#1D6B48]"
            />
            <span className="text-xs text-[#4A6152] dark:text-[#9FB0A5]">
              <strong className="block font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                Priority Queue
              </strong>
              Dispatched ahead of standard FIFO queues when counters handle multiple queues.
            </span>
          </label>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-full text-xs font-medium border border-[#1A2E22]/20 dark:border-[#E9E5DC]/20 text-[#1A2E22] dark:text-[#E9E5DC] hover:bg-[#1A2E22]/5 dark:hover:bg-white/5 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-full text-xs font-semibold bg-[#1A2E22] text-[#F4F1EA] hover:bg-[#243F2F] dark:bg-[#78B892] dark:text-[#111915] dark:hover:bg-[#8CC8A4] disabled:opacity-45 transition-colors"
            >
              {initialQueue ? 'Save Queue' : 'Create Queue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CounterModalProps {
  initialCounter: ServiceCounter | null;
  queues: ServiceQueue[];
  onClose: () => void;
  onSubmit: (data: {
    id?: string;
    name: string;
    status: CounterStatus;
    assignedQueueIds: string[];
  }) => Promise<string | null>;
}

export function CounterFormModal({
  initialCounter,
  queues,
  onClose,
  onSubmit,
}: CounterModalProps) {
  const [name, setName] = useState(initialCounter?.name ?? '');
  const [status, setStatus] = useState<CounterStatus>(initialCounter?.status ?? 'ONLINE');
  const [assignedQueueIds, setAssignedQueueIds] = useState<string[]>(
    initialCounter?.assignedQueueIds ?? (queues[0] ? [queues[0].id] : [])
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const toggleQueue = (queueId: string) => {
    setAssignedQueueIds((prev) =>
      prev.includes(queueId) ? prev.filter((id) => id !== queueId) : [...prev, queueId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const err = await onSubmit({
      id: initialCounter?.id,
      name,
      status,
      assignedQueueIds,
    });
    setSubmitting(false);
    if (err) {
      setError(err);
    } else {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A2E22]/55 dark:bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="counter-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-[#FBF9F5] dark:bg-[#18241E] p-7 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between gap-4">
          <h2
            id="counter-modal-title"
            className="font-serif text-2xl font-semibold text-[#1A2E22] dark:text-[#E9E5DC]"
          >
            {initialCounter ? 'Edit Service Counter' : 'Add Service Counter'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-full text-[#4A6152] dark:text-[#9FB0A5] hover:bg-[#1A2E22]/5 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[#9B2C2C]/30 bg-[#9B2C2C]/10 px-4 py-3 text-xs text-[#8F2424] dark:text-[#E07070]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="counter-name-input"
              className="block text-[11px] tracking-[0.16em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]"
            >
              Counter Name
            </label>
            <input
              id="counter-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Counter 4"
              required
              className="w-full px-4 py-2.5 rounded-2xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-white/80 dark:bg-[#111915] text-sm text-[#1A2E22] dark:text-[#E9E5DC] focus:outline-none focus:ring-2 focus:ring-[#1D6B48] dark:focus:ring-[#78B892]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="counter-status-select"
              className="block text-[11px] tracking-[0.16em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]"
            >
              Initial Status
            </label>
            <select
              id="counter-status-select"
              value={status}
              onChange={(e) => setStatus(e.target.value as CounterStatus)}
              className="w-full px-4 py-2.5 rounded-2xl border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-white/80 dark:bg-[#111915] text-sm text-[#1A2E22] dark:text-[#E9E5DC] focus:outline-none focus:ring-2 focus:ring-[#1D6B48] dark:focus:ring-[#78B892]"
            >
              <option value="ONLINE">Online</option>
              <option value="PAUSED">Paused</option>
            </select>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-[11px] tracking-[0.16em] uppercase font-semibold text-[#4A6152] dark:text-[#9FB0A5]">
              Assigned Queues
            </legend>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {queues.map((q) => {
                const checked = assignedQueueIds.includes(q.id);
                return (
                  <label
                    key={q.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 cursor-pointer hover:bg-[#1A2E22]/[0.03] dark:hover:bg-white/[0.03]"
                  >
                    <span className="flex items-center gap-2.5 text-sm text-[#1A2E22] dark:text-[#E9E5DC]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleQueue(q.id)}
                        className="h-4 w-4 rounded border-[#1A2E22]/30 text-[#1D6B48] focus:ring-[#1D6B48]"
                      />
                      <span>{q.name}</span>
                    </span>
                    <span className="font-mono text-xs text-[#4A6152] dark:text-[#9FB0A5]">
                      {q.prefix}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-full text-xs font-medium border border-[#1A2E22]/20 dark:border-[#E9E5DC]/20 text-[#1A2E22] dark:text-[#E9E5DC] hover:bg-[#1A2E22]/5 dark:hover:bg-white/5 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-full text-xs font-semibold bg-[#1A2E22] text-[#F4F1EA] hover:bg-[#243F2F] dark:bg-[#78B892] dark:text-[#111915] dark:hover:bg-[#8CC8A4] disabled:opacity-45 transition-colors"
            >
              {initialCounter ? 'Save Counter' : 'Add Counter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
