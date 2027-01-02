"use client";

import * as React from "react";
import { useHydrated } from "@/lib/use-hydrated";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { signOut } from "@/lib/auth/client";
import { forgetThisDeviceOnSignOut } from "@/lib/reminders/client";
import { removePersistedQueryCache } from "@/lib/query/persister";
import { queryKeys } from "@/lib/query/keys";
import { BarChart3, ChevronDown, LogIn, LogOut, User, Bot, Moon, Plus, Settings, Sparkles, Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCloseOnBack } from "@/components/ui/use-close-on-back";
import type { CefrLevel } from "@/lib/types/domain";

export interface TopBarProps {
  /** Left out while the level is only the starting guess. */
  overallCefr?: CefrLevel;
  estimatedIeltsBand?: number;
  targetIeltsBand?: number;
  /** Hide the level badge until the band is based on a real test or attempt. */
  showLevelBadge?: boolean;
  userName?: string;
  userEmail?: string;
  isOwner?: boolean;
  isLoadingSession?: boolean;
  isDemoMode?: boolean;
  onQuickCapture?: () => void;
  onOpenTutor?: () => void;
}

export function TopBar({
  overallCefr,
  estimatedIeltsBand = 7.0,
  targetIeltsBand = 8.0,
  showLevelBadge = true,
  onQuickCapture,
  onOpenTutor,
  ...account
}: TopBarProps) {
  const { isDemoMode } = account;

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-canvas/88 backdrop-blur-md focus-mode:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/"
            className="group flex min-w-0 items-center gap-2.5 rounded-xl py-1 pr-2 text-ink transition-colors hover:text-primary"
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
            <span className="sr-only truncate font-display text-lg font-semibold tracking-tight sm:not-sr-only">
              Fluency Studio
            </span>
          </Link>

          {showLevelBadge ? (
            <Badge
              variant="mono"
              className="hidden lg:inline-flex border-border bg-surface px-3 py-1 text-[11px] font-medium"
            >
              {overallCefr ? `${overallCefr} · ` : null}IELTS {estimatedIeltsBand.toFixed(1)} →{" "}
              {targetIeltsBand.toFixed(1)}
            </Badge>
          ) : null}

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

          {/* Wider screens have "Add a word" in the side rail. */}
          {onQuickCapture ? (
            <Button
              type="button"
              variant="primary"
              size="icon"
              onClick={onQuickCapture}
              aria-label="Add a word"
              className="rounded-xl md:hidden"
            >
              <Plus className="size-5" aria-hidden="true" />
            </Button>
          ) : null}

          {onOpenTutor ? (
            <Button
              type="button"
              variant="soft"
              size="sm"
              onClick={onOpenTutor}
              aria-label="Ask AI Tutor"
              className="min-h-11 gap-1.5 rounded-xl px-2.5 sm:px-3"
            >
              <Bot className="size-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Ask AI Tutor</span>
              <span className="sm:hidden">Tutor</span>
            </Button>
          ) : null}

          <AccountMenu {...account} />
        </div>
      </div>
    </header>
  );
}

const itemClass = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium hover:bg-surface-muted focus-visible:bg-primary-soft";

function AccountMenu({
  userName, userEmail, isOwner, isDemoMode, isLoadingSession,
}: TopBarProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = useHydrated() && resolvedTheme === "dark";
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const startLast = React.useRef(false);
  const menuId = React.useId();
  useCloseOnBack(open, () => {
    setOpen(false);
    trigger.current?.focus();
  });
  const names = userName?.trim().split(/\s+/) ?? [];
  const initials = names
    .map((name) => Array.from(name.replace(/^[^\p{L}\p{N}]+/u, ""))[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  React.useEffect(() => {
    if (!open) return;
    const items = root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)');
    items?.[startLast.current ? items.length - 1 : 0]?.focus();
    startLast.current = false;
    function closeOutside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function handleKey(event: React.KeyboardEvent) {
    if (event.key === "Escape" && open) {
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    if (!open) {
      startLast.current = event.key === "ArrowUp" || event.key === "End";
      setOpen(true);
      return;
    }
    const items = Array.from(root.current!.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)'));
    const current = items.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowUp" ? -1 : 1;
    const index = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
      : (current + step + items.length) % items.length;
    items[index]?.focus();
  }

  async function handleSignOut() {
    setPending(true);
    try {
      // While the session is still valid, so the server can drop this device too.
      const cleaned = await forgetThisDeviceOnSignOut();
      const result = await signOut().catch(() => ({ error: true }));
      if (result.error) {
        // Still signed in, but this device's reminder may be gone now: show the truth.
        void queryClient.invalidateQueries({ queryKey: queryKeys.reminders() });
        window.dispatchEvent(new Event("fluency:reminders-changed"));
        throw new Error();
      }
      if (!cleaned) {
        toast.warning("Signed out, but this device's reminders could not be fully turned off.");
      }
      try {
        localStorage.setItem("fluency:auth-event", String(Date.now()));
      } catch {
        // Ignore storage quota or private-mode restrictions.
      }
      // Remove this device's copy of the learner's data before leaving the app: the wipe
      // also stops this tab's persister, so no queued write brings the data back.
      queryClient.clear();
      if (!(await removePersistedQueryCache())) {
        toast.warning("Signed out, but this device's saved study data could not be cleared.");
      }
      setOpen(false);
      router.replace("/login");
      router.refresh();
    } catch {
      toast.error("Could not sign out. Please try again.");
      setPending(false);
    }
  }

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={handleKey}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-controls={menuId}
        aria-expanded={open}
        disabled={isLoadingSession}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 items-center gap-2 rounded-full px-1 text-sm font-semibold text-ink hover:bg-surface-muted sm:w-40"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
          {initials || <User size={18} aria-hidden />}
        </span>
        <span className="hidden max-w-[9rem] truncate sm:inline">{names[0] || "Account"}</span>
        <ChevronDown className="ml-auto size-4 shrink-0 text-ink-muted" aria-hidden />
      </button>
      <div
        hidden={!open}
        className="absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-2 text-ink shadow-lg"
      >
        <div className="mb-1 border-b border-border px-3 py-3 wrap-anywhere">
          <p className="font-display font-semibold">{userName || "Account"}</p>
          <p className="mb-2 text-sm text-ink-muted">{userEmail}</p>
          <Badge variant="primary">{isDemoMode ? "Demo Mode" : isOwner ? "Owner" : "Member"}</Badge>
        </div>
        <div id={menuId} role="menu" aria-label="Account">
          <Link
            role="menuitem"
            tabIndex={-1}
            href="/progress"
            className={itemClass}
            onClick={() => {
              trigger.current?.focus();
              setOpen(false);
            }}
          >
            <BarChart3 size={18} aria-hidden /> Progress &amp; reminder
          </Link>
          <Link
            role="menuitem"
            tabIndex={-1}
            href="/settings"
            className={itemClass}
            onClick={() => {
              trigger.current?.focus();
              setOpen(false);
            }}
          >
            <Settings size={18} aria-hidden /> Settings &amp; Preferences
          </Link>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={itemClass}
            onClick={() => {
              setTheme(isDark ? "light" : "dark");
              trigger.current?.focus();
              setOpen(false);
            }}
          >
            {isDark ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
            {isDark ? "Light mode" : "Dark mode"}
          </button>
          {isDemoMode ? (
            <Link
              role="menuitem"
              tabIndex={-1}
              href="/login"
              className={itemClass}
              onClick={() => {
                trigger.current?.focus();
                setOpen(false);
              }}
            >
              <LogIn size={18} aria-hidden /> Sign In
            </Link>
          ) : (
            <button type="button" role="menuitem" tabIndex={-1} className={itemClass}
              disabled={pending} onClick={handleSignOut}>
              <LogOut size={18} aria-hidden /> {pending ? "Signing out…" : "Sign Out"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
