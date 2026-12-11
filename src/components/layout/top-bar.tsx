"use client";

import * as React from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { Bot, Moon, Settings, Sparkles, Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { CefrLevel } from "@/lib/types/domain";

export interface TopBarProps {
  overallCefr?: CefrLevel;
  estimatedIeltsBand?: number;
  targetIeltsBand?: number;
  isDemoMode?: boolean;
  onOpenTutor?: () => void;
}

const emptySubscribe = () => () => {};

export function TopBar({
  overallCefr = "B2",
  estimatedIeltsBand = 7.0,
  targetIeltsBand = 8.0,
  isDemoMode = false,
  onOpenTutor,
}: TopBarProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const isDark = mounted && resolvedTheme === "dark";

  const handleToggleTheme = () => {
    setTheme(isDark ? "light" : "dark");
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-canvas/88 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="group flex items-center gap-2.5 rounded-xl py-1 pr-2 text-ink transition-colors hover:text-primary"
          >
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary-soft text-primary shadow-2xs"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-4.5"
                aria-hidden="true"
              >
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
                <path d="M8 7h8" />
                <path d="M8 11h5" />
              </svg>
            </span>
            <span className="truncate font-display text-lg font-semibold tracking-tight">
              Fluency Studio
            </span>
          </Link>

          <Badge
            variant="mono"
            className="hidden sm:inline-flex border-border bg-surface px-3 py-1 text-[11px] font-medium"
          >
            {overallCefr} · IELTS {estimatedIeltsBand.toFixed(1)} →{" "}
            {targetIeltsBand.toFixed(1)}
          </Badge>

          {isDemoMode ? (
            <Badge
              variant="accent"
              className="hidden md:inline-flex gap-1 text-[11px]"
            >
              <Sparkles className="size-3" aria-hidden="true" />
              Demo Mode
            </Badge>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isDemoMode ? (
            <Badge variant="accent" className="hidden sm:inline-flex md:hidden text-[10px] px-2">
              Demo
            </Badge>
          ) : null}

          {onOpenTutor ? (
            <Button
              type="button"
              variant="soft"
              size="sm"
              onClick={onOpenTutor}
              aria-label="Ask AI Tutor"
              className="min-h-10 gap-1.5 rounded-xl px-2.5 sm:px-3"
            >
              <Bot className="size-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Ask AI Tutor</span>
              <span className="sm:hidden">Tutor</span>
            </Button>
          ) : null}

          <Button
            variant="ghost"
            size="icon"
            onClick={handleToggleTheme}
            aria-label="Toggle theme"
            aria-pressed={mounted ? isDark : undefined}
            className="rounded-xl text-ink-muted hover:text-ink"
          >
            {mounted ? (
              isDark ? (
                <Sun className="size-5" aria-hidden="true" />
              ) : (
                <Moon className="size-5" aria-hidden="true" />
              )
            ) : (
              <Sun className="size-5 opacity-70" aria-hidden="true" />
            )}
          </Button>

          <Link
            href="/settings"
            aria-label="Settings"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            <Settings className="size-5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
