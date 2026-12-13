import { type VariantProps, cva } from 'class-variance-authority';
import type { ButtonHTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-cyan/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-cyan text-black hover:bg-cyan/90 shadow-[0_0_24px_-6px] shadow-cyan/60',
        violet: 'bg-violet text-white hover:bg-violet/90 shadow-[0_0_24px_-6px] shadow-violet/60',
        outline: 'border border-border bg-surface/40 text-foreground hover:bg-surface-2 hover:border-zinc-600',
        ghost: 'text-muted hover:text-foreground hover:bg-surface-2',
        danger: 'bg-danger/15 text-danger border border-danger/30 hover:bg-danger/25',
        warning: 'bg-warning/15 text-warning border border-warning/30 hover:bg-warning/25',
      },
      size: {
        default: 'h-10 px-4',
        sm: 'h-8 px-3 text-xs',
        lg: 'h-12 px-6 text-base',
        icon: 'size-9',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export function Button({
  className,
  variant,
  size,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}