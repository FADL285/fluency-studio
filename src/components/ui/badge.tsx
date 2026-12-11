import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight transition-colors",
  {
    variants: {
      variant: {
        default: "border-border bg-surface-muted text-ink",
        primary: "border-primary/25 bg-primary-soft text-primary",
        accent: "border-accent/30 bg-accent-soft text-accent-ink",
        danger: "border-danger/30 bg-danger-soft text-danger",
        success: "border-success/30 bg-success-soft text-success",
        outline: "border-border-strong bg-transparent text-ink-muted",
        mono: "border-border bg-surface-muted text-ink font-mono",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { badgeVariants };
