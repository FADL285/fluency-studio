"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Compass,
  Headphones,
  Layers,
  Mic,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  matchPaths: string[];
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Today",
    subtitle: "Daily plan & reader",
    icon: Compass,
    matchPaths: ["/"],
  },
  {
    href: "/learn",
    label: "Learn",
    subtitle: "Grammar & IELTS",
    icon: BookOpen,
    matchPaths: ["/learn", "/ielts"],
  },
  {
    href: "/media",
    label: "Media",
    subtitle: "YouTube immersion",
    icon: Headphones,
    matchPaths: ["/media"],
  },
  {
    href: "/speak",
    label: "Speak",
    subtitle: "Shadow & voice lab",
    icon: Mic,
    matchPaths: ["/speak"],
  },
  {
    href: "/vault",
    label: "Vault",
    subtitle: "FSRS flashcards",
    icon: Layers,
    matchPaths: ["/vault", "/capture"],
  },
];

function isRouteActive(pathname: string, item: NavItem): boolean {
  if (item.href === "/") {
    return pathname === "/";
  }
  return item.matchPaths.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export interface BottomNavProps {
  onQuickCapture?: () => void;
  dueCardsCount?: number;
}

export function BottomNav({ onQuickCapture, dueCardsCount }: BottomNavProps) {
  const pathname = usePathname() ?? "/";

  return (
    <>
      {/* Mobile Fixed Bottom Dock */}
      <nav
        aria-label="Primary"
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 md:hidden",
          "border-t border-border bg-surface/94 backdrop-blur-md",
          "px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]",
        )}
      >
        <ul className="mx-auto flex max-w-lg items-center justify-around gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item);
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[11px] font-medium transition-colors",
                    active
                      ? "text-primary"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-12 items-center justify-center rounded-full border transition-colors",
                      active
                        ? "border-primary/25 bg-primary-soft text-primary"
                        : "border-transparent bg-transparent",
                    )}
                  >
                    <Icon className="size-4.5" aria-hidden={true} />
                  </span>
                  <span className="leading-none">{item.label}</span>
                  {item.href === "/vault" &&
                  typeof dueCardsCount === "number" &&
                  dueCardsCount > 0 ? (
                    <span
                      aria-label={`${dueCardsCount} due reviews`}
                      className="absolute top-1 right-2 inline-flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white"
                    >
                      {dueCardsCount > 99 ? "99+" : dueCardsCount}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Desktop Left Studio Rail */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-border md:bg-surface/60">
        <div className="sticky top-16 flex h-[calc(100dvh-4rem)] flex-col justify-between p-4">
          <nav aria-label="Primary" className="flex flex-col gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isRouteActive(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex min-h-12 items-center justify-between rounded-xl border px-3.5 py-2.5 transition-colors",
                    active
                      ? "border-primary/25 bg-primary-soft text-primary shadow-2xs"
                      : "border-transparent text-ink-muted hover:border-border hover:bg-surface hover:text-ink",
                  )}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="size-4.5 shrink-0" aria-hidden={true} />
                    <span className="flex flex-col min-w-0">
                      <span className="text-sm font-semibold leading-tight text-inherit">
                        {item.label}
                      </span>
                      <span className="truncate text-[11px] text-ink-muted">
                        {item.subtitle}
                      </span>
                    </span>
                  </span>
                  {item.href === "/vault" &&
                  typeof dueCardsCount === "number" &&
                  dueCardsCount > 0 ? (
                    <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-accent px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      {dueCardsCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="flex flex-col gap-3">
            {onQuickCapture ? (
              <button
                type="button"
                onClick={onQuickCapture}
                className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
              >
                <Plus className="size-4" aria-hidden="true" />
                Quick Capture
              </button>
            ) : null}

            <div className="rounded-2xl border border-border bg-surface p-3.5 text-xs text-ink-muted">
              <p className="font-semibold text-ink">Tap &amp; Highlight Anywhere</p>
              <p className="mt-1 leading-relaxed">
                Tap any English word for Egyptian Arabic nuance, or highlight a
                sentence to drill it.
              </p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
