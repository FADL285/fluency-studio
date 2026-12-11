import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium",
    "transition-[background-color,border-color,color,box-shadow,transform] duration-150",
    "motion-reduce:transition-colors motion-reduce:active:scale-100",
    "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
    "aria-disabled:pointer-events-none aria-disabled:opacity-50",
    "cursor-pointer select-none",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover border border-transparent",
        secondary:
          "bg-surface-muted text-ink border border-border hover:border-border-strong hover:bg-surface-elevated",
        outline:
          "bg-surface text-ink border border-border-strong hover:bg-surface-muted",
        ghost:
          "bg-transparent text-ink hover:bg-surface-muted border border-transparent",
        accent:
          "bg-accent text-ink shadow-xs hover:brightness-95 border border-transparent dark:text-canvas",
        danger:
          "bg-danger text-white shadow-xs hover:brightness-95 border border-transparent",
        soft:
          "bg-primary-soft text-primary border border-primary/20 hover:bg-primary/15",
      },
      size: {
        sm: "min-h-9 px-3 py-1.5 text-xs [@media(pointer:coarse)]:min-h-11",
        md: "min-h-11 px-4 py-2 text-sm",
        lg: "min-h-12 px-5 py-3 text-base",
        icon: "min-h-11 min-w-11 p-2",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { buttonVariants };
