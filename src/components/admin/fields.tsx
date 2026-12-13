'use client';

import type { ReactNode, SelectHTMLAttributes } from 'react';

import { Label } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="mt-1 text-xs text-subtle">{hint}</p> : null}
    </div>
  );
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'h-10 w-full cursor-pointer rounded-lg border border-border bg-background/60 px-3 text-sm text-foreground outline-none transition focus:border-cyan/60 focus:ring-2 focus:ring-cyan/20',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

/** On/off switch with an accessible label. */
export function Toggle({ checked, onChange, label, disabled, tone = 'cyan' }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; tone?: 'cyan' | 'warning' }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition disabled:cursor-not-allowed disabled:opacity-40',
        checked ? (tone === 'warning' ? 'border-warning/50 bg-warning/30' : 'border-cyan/50 bg-cyan/30') : 'border-border bg-surface-2',
      )}
    >
      <span
        className={cn(
          'inline-block size-4 rounded-full transition-transform',
          checked ? (tone === 'warning' ? 'translate-x-6 bg-warning' : 'translate-x-6 bg-cyan') : 'translate-x-1 bg-muted',
        )}
      />
    </button>
  );
}

/** Toggleable pill for multi-select lists (days, platforms, games). */
export function Chip({ active, onClick, children, disabled }: { active: boolean; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40',
        active ? 'border-cyan/50 bg-cyan/15 text-cyan' : 'border-border bg-background/40 text-muted hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

export function CheckRow({ checked, onChange, children, muted }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; muted?: boolean }) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition',
        checked ? 'border-cyan/40 bg-cyan/5' : 'border-border hover:border-zinc-600',
        muted && !checked && 'opacity-60',
      )}
    >
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 cursor-pointer accent-cyan-500" />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

export const numOrNull = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));