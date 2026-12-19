import * as React from "react";
import { cn } from "@/lib/utils";

export interface GoalRingProps {
  value: number;
  goal: number;
  /** Diameter in px. */
  size?: number;
  strokeWidth?: number;
  className?: string;
  children?: React.ReactNode;
  label: string;
}

/** A circular progress meter for today's study minutes. The center holds any content. */
export function GoalRing({
  value,
  goal,
  size = 72,
  strokeWidth = 7,
  className,
  children,
  label,
}: GoalRingProps) {
  const safeGoal = goal > 0 ? goal : 1;
  const fraction = Math.min(1, Math.max(0, value / safeGoal));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const done = fraction >= 1;

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeGoal}
      aria-valuenow={Math.min(value, safeGoal)}
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-surface-muted forced-colors:stroke-[GrayText]"
        />
        {fraction > 0 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - fraction)}
            className={cn(
              "transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none forced-colors:stroke-[Highlight]",
              done ? "stroke-success" : "stroke-primary",
            )}
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  );
}
