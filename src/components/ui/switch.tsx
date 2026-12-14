"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export interface SwitchProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "onChange"> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(
  ({ checked, onCheckedChange, disabled, className, id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;

    return (
      <label
        htmlFor={inputId}
        className={cn(
          "relative inline-flex min-h-11 min-w-12 items-center justify-center cursor-pointer select-none",
          disabled && "cursor-not-allowed opacity-50",
          className,
        )}
      >
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onCheckedChange(event.target.checked)}
          className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          {...props}
        />
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-colors duration-150",
            "border-border-strong bg-surface-muted",
            "peer-checked:border-primary peer-checked:bg-primary",
            "peer-focus-visible:outline-2 peer-focus-visible:outline-primary peer-focus-visible:outline-offset-2",
            "forced-colors:border-[ButtonText] forced-colors:peer-checked:bg-[Highlight]",
          )}
        >
          <span
            className={cn(
              "inline-block size-5 rounded-full bg-surface shadow-sm transition-transform duration-150",
              "motion-reduce:transition-none",
              checked ? "translate-x-5.5" : "translate-x-0.5",
              "forced-colors:bg-[ButtonText] forced-colors:border forced-colors:border-[ButtonText]",
            )}
          />
        </span>
      </label>
    );
  },
);
Switch.displayName = "Switch";
