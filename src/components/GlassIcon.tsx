import type { LucideIcon } from 'lucide-react';
import {
  Briefcase,
  Compass,
  CreditCard,
  FileCheck,
  Headset,
  Sparkles,
  Ticket,
} from 'lucide-react';

interface GlassIconProps {
  icon: LucideIcon;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'forest' | 'ochre' | 'sage' | 'terracotta';
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-9 h-9 rounded-xl', icon: 'w-4 h-4' },
  md: { box: 'w-11 h-11 rounded-2xl', icon: 'w-5 h-5' },
  lg: { box: 'w-14 h-14 rounded-2xl', icon: 'w-6 h-6' },
};

const TONE_MAP = {
  forest: 'text-[#1D6B48] dark:text-[#78B892]',
  ochre: 'text-[#B7791F] dark:text-[#E2B055]',
  sage: 'text-[#4A6152] dark:text-[#9FB0A5]',
  terracotta: 'text-[#C05621] dark:text-[#E07D4B]',
};

export function GlassIcon({
  icon: Icon,
  size = 'md',
  tone = 'forest',
  className = '',
}: GlassIconProps) {
  const s = SIZE_MAP[size];
  const t = TONE_MAP[tone];

  return (
    <span
      aria-hidden="true"
      className={`relative overflow-hidden inline-flex items-center justify-center shrink-0 backdrop-blur-xl bg-white/45 dark:bg-white/10 border border-white/60 dark:border-white/15 shadow-[0_8px_30px_rgba(26,46,34,0.08)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.35)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 ${s.box} ${className}`}
    >
      {/* 1px top-edge inner specular highlight */}
      <span className="pointer-events-none absolute inset-x-2 top-0 h-px bg-white/90 dark:bg-white/30" />
      {/* Specular sheen sweep on hover */}
      <span className="glass-sheen pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/70 dark:via-white/25 to-transparent opacity-0" />
      <Icon
        className={`relative z-10 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-110 group-hover:-rotate-3 ${s.icon} ${t}`}
        strokeWidth={1.75}
      />
    </span>
  );
}

export function getQueueCategoryIcon(prefix: string, isPriority: boolean): LucideIcon {
  if (isPriority) return Sparkles;
  const p = prefix.toUpperCase();
  if (p.startsWith('A')) return Compass;
  if (p.startsWith('B')) return CreditCard;
  if (p.startsWith('C')) return Sparkles;
  if (p.startsWith('D')) return FileCheck;
  if (p.startsWith('E')) return Briefcase;
  if (p.startsWith('F')) return Headset;
  return Ticket;
}
