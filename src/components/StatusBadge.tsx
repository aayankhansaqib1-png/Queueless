import type { TokenStatus } from '../engine/types';

interface StatusBadgeProps {
  status: TokenStatus;
  size?: 'sm' | 'md';
}

const STATUS_STYLES: Record<
  TokenStatus,
  {
    label: string;
    classes: string;
  }
> = {
  SERVING: {
    label: 'Serving',
    classes:
      'bg-[#1D6B48]/12 text-[#1D6B48] border-[#1D6B48]/30 dark:bg-[#78B892]/15 dark:text-[#78B892] dark:border-[#78B892]/30',
  },
  WAITING: {
    label: 'Waiting',
    classes:
      'bg-[#B7791F]/12 text-[#9A6315] border-[#B7791F]/30 dark:bg-[#E2B055]/15 dark:text-[#E2B055] dark:border-[#E2B055]/30',
  },
  SERVED: {
    label: 'Served',
    classes:
      'bg-[#5C6B62]/12 text-[#4A5950] border-[#5C6B62]/25 dark:bg-[#9FB0A5]/15 dark:text-[#9FB0A5] dark:border-[#9FB0A5]/25',
  },
  SKIPPED: {
    label: 'Skipped',
    classes:
      'bg-[#C05621]/12 text-[#A64516] border-[#C05621]/30 dark:bg-[#E07D4B]/15 dark:text-[#E07D4B] dark:border-[#E07D4B]/30',
  },
  CANCELLED: {
    label: 'Cancelled',
    classes:
      'bg-[#9B2C2C]/12 text-[#8F2424] border-[#9B2C2C]/30 dark:bg-[#E07070]/15 dark:text-[#E07070] dark:border-[#E07070]/30',
  },
};

export function StatusBadge({ status, size = 'sm' }: StatusBadgeProps) {
  const cfg = STATUS_STYLES[status];
  const sizeClasses =
    size === 'md' ? 'px-3.5 py-1 text-[11px] gap-2' : 'px-2.5 py-0.5 text-[11px] gap-1.5';

  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold tracking-[0.12em] uppercase whitespace-nowrap shrink-0 ${sizeClasses} ${cfg.classes}`}
    >
      {status === 'SERVING' && (
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#1D6B48] dark:bg-[#78B892] opacity-60" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-[#1D6B48] dark:bg-[#78B892]" />
        </span>
      )}
      <span>{cfg.label}</span>
    </span>
  );
}
