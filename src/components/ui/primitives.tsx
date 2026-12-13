import type { HTMLAttributes, InputHTMLAttributes, LabelHTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-2xl border border-border bg-surface', className)} {...props} />;
}

const badgeTones = {
  default: 'bg-surface-2 text-muted border-border',
  cyan: 'bg-cyan/10 text-cyan border-cyan/30',
  violet: 'bg-violet/10 text-violet border-violet/30',
  success: 'bg-success/10 text-success border-success/30',
  warning: 'bg-warning/10 text-warning border-warning/30',
  danger: 'bg-danger/10 text-danger border-danger/30',
};

export function Badge({
  className,
  tone = 'default',
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof badgeTones }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider',
        badgeTones[tone],
        className,
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'h-10 w-full rounded-lg border border-border bg-background/60 px-3 text-sm text-foreground placeholder:text-subtle outline-none transition focus:border-cyan/60 focus:ring-2 focus:ring-cyan/20',
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted', className)} {...props} />;
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 10,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-border bg-background/60">
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        className="size-9 text-muted hover:text-foreground disabled:opacity-30 cursor-pointer"
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <span className="w-8 text-center font-mono text-sm tabular">{value}</span>
      <button
        type="button"
        aria-label={`Increase ${label}`}
        className="size-9 text-muted hover:text-foreground disabled:opacity-30 cursor-pointer"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  );
}