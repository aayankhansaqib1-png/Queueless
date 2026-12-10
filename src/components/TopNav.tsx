import { Moon, RotateCcw, Sun, Zap } from 'lucide-react';
import type { QueueAnalytics } from '../backend/types.ts';

export type AppView = 'lobby' | 'kiosk' | 'staff' | 'admin';

interface TopNavProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  analytics: QueueAnalytics;
  isBusy: boolean;
  onSimulateRush: () => void;
  onResetDemo: () => void;
}

const NAV_ITEMS: { id: AppView; label: string; shortLabel: string }[] = [
  { id: 'lobby', label: 'Lobby Board', shortLabel: 'Lobby' },
  { id: 'kiosk', label: 'Kiosk', shortLabel: 'Kiosk' },
  { id: 'staff', label: 'Counter Console', shortLabel: 'Console' },
  { id: 'admin', label: 'Admin', shortLabel: 'Admin' },
];

export function TopNav({
  activeView,
  onSelectView,
  theme,
  onToggleTheme,
  analytics,
  isBusy,
  onSimulateRush,
  onResetDemo,
}: TopNavProps) {
  return (
    <div className="relative z-20 border-b border-[#1A2E22]/12 dark:border-[#E9E5DC]/12 bg-[#FBF9F5]/75 dark:bg-[#111915]/80 backdrop-blur-xl">
      <header className="max-w-7xl mx-auto px-4 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-4 sm:gap-8">
        {/* Left: Clean serif wordmark */}
        <a
          href="#lobby"
          onClick={(e) => {
            e.preventDefault();
            onSelectView('lobby');
          }}
          className="font-serif text-2xl font-semibold tracking-tight text-[#1A2E22] dark:text-[#E9E5DC] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48] dark:focus-visible:ring-[#78B892] rounded-md"
        >
          Queue<span className="italic font-normal">Less</span>
        </a>

        {/* Center: Airy text navigation */}
        <nav
          aria-label="Primary views"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 text-sm font-medium transition-colors duration-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48] dark:focus-visible:ring-[#78B892] rounded-sm ${
                  isActive
                    ? 'text-[#1A2E22] dark:text-[#E9E5DC]'
                    : 'text-[#4A6152] dark:text-[#9FB0A5] hover:text-[#1A2E22] dark:hover:text-[#E9E5DC]'
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full bg-[#1A2E22] dark:bg-[#78B892]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Pill controls & Theme toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={onSimulateRush}
            className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#1A2E22] text-[#F4F1EA] hover:bg-[#243F2F] dark:bg-[#78B892] dark:text-[#111915] dark:hover:bg-[#8CC8A4] disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48] dark:focus-visible:ring-[#78B892]"
          >
            <Zap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Simulate Rush</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={onResetDemo}
            aria-label="Reset Demo"
            className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium border border-[#1A2E22]/20 dark:border-[#E9E5DC]/20 text-[#1A2E22] dark:text-[#E9E5DC] hover:bg-[#1A2E22]/5 dark:hover:bg-[#E9E5DC]/10 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48] dark:focus-visible:ring-[#78B892]"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-[#1A2E22]/15 dark:border-[#E9E5DC]/15 bg-white/50 dark:bg-white/5 text-[#1A2E22] dark:text-[#E9E5DC] hover:bg-white/80 dark:hover:bg-white/10 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D6B48] dark:focus-visible:ring-[#78B892]"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Mobile navigation strip */}
      <nav
        aria-label="Mobile views"
        className="md:hidden border-t border-[#1A2E22]/10 dark:border-[#E9E5DC]/10 px-3 py-2 flex items-center gap-1 overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex-1 inline-flex items-center justify-center px-3 py-2 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                isActive
                  ? 'bg-[#1A2E22] text-[#F4F1EA] dark:bg-[#78B892] dark:text-[#111915]'
                  : 'text-[#4A6152] dark:text-[#9FB0A5] hover:bg-[#1A2E22]/5 dark:hover:bg-white/5'
              }`}
            >
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Compact editorial telemetry strip */}
      <div className="border-t border-[#1A2E22]/8 dark:border-[#E9E5DC]/10 bg-[#EDE9DF]/65 dark:bg-[#16201B]/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] tracking-[0.14em] uppercase text-[#4A6152] dark:text-[#9FB0A5]">
            <span className="whitespace-nowrap">
              Queues{' '}
              <strong className="font-mono tabular-nums font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                {analytics.activeQueues}
              </strong>
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#1A2E22]/20 dark:text-[#E9E5DC]/20">
              ·
            </span>
            <span className="whitespace-nowrap">
              Online Desks{' '}
              <strong className="font-mono tabular-nums font-semibold text-[#1A2E22] dark:text-[#E9E5DC]">
                {analytics.onlineCounters}/{analytics.totalCounters}
              </strong>
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#1A2E22]/20 dark:text-[#E9E5DC]/20">
              ·
            </span>
            <span className="whitespace-nowrap">
              Waiting{' '}
              <strong className="font-mono tabular-nums font-semibold text-[#9A6315] dark:text-[#E2B055]">
                {analytics.currentlyWaiting}
              </strong>
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#1A2E22]/20 dark:text-[#E9E5DC]/20">
              ·
            </span>
            <span className="whitespace-nowrap">
              Served{' '}
              <strong className="font-mono tabular-nums font-semibold text-[#1D6B48] dark:text-[#78B892]">
                {analytics.totalServed}
              </strong>
            </span>
          </div>

          {/* Mobile quick demo controls */}
          <div className="flex sm:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={onSimulateRush}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#1A2E22] text-[#F4F1EA] dark:bg-[#78B892] dark:text-[#111915] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Simulate Rush</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={onResetDemo}
              aria-label="Reset Demo"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-[#1A2E22]/20 dark:border-[#E9E5DC]/20 text-[#1A2E22] dark:text-[#E9E5DC] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
