"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { BottomNav } from "@/components/layout/bottom-nav";
import { QuickCaptureSheet } from "@/components/layout/quick-capture-sheet";
import { TopBar } from "@/components/layout/top-bar";
import { RagTutorDrawer } from "@/features/assistant/rag-tutor-drawer";
import type { DailyPlanSummary, UserProfileDto } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

interface StudioSessionState {
  profile: UserProfileDto | null;
  dailySummary: DailyPlanSummary | null;
  isDemoMode: boolean;
  isLoadingSession: boolean;
  openQuickCapture: () => void;
  openAiTutor: () => void;
  refreshSession: () => Promise<void>;
}

const StudioSessionContext = React.createContext<StudioSessionState | null>(null);

export function useStudioSession(): StudioSessionState {
  const ctx = React.useContext(StudioSessionContext);
  if (!ctx) {
    return {
      profile: null,
      dailySummary: null,
      isDemoMode: false,
      isLoadingSession: false,
      openQuickCapture: () => undefined,
      openAiTutor: () => undefined,
      refreshSession: async () => undefined,
    };
  }
  return ctx;
}

export interface AppShellProps {
  children: React.ReactNode;
  initialDemoMode?: boolean;
}

export function AppShell({ children, initialDemoMode = false }: AppShellProps) {
  const router = useRouter();
  const [captureOpen, setCaptureOpen] = React.useState(false);
  const [tutorOpen, setTutorOpen] = React.useState(false);
  const [profile, setProfile] = React.useState<UserProfileDto | null>(null);
  const [dailySummary, setDailySummary] =
    React.useState<DailyPlanSummary | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = React.useState(true);
  const [isLoadingPlan, setIsLoadingPlan] = React.useState(true);
  const isLoadingSession = isLoadingProfile || isLoadingPlan;

  const loadSession = React.useCallback(async (signal?: AbortSignal) => {
    const profileTimeout = AbortSignal.timeout(15_000);
    const planTimeout = AbortSignal.timeout(15_000);
    const profileSignal = signal ? AbortSignal.any([signal, profileTimeout]) : profileTimeout;
    const planSignal = signal ? AbortSignal.any([signal, planTimeout]) : planTimeout;

    const loadProfile = fetch("/api/profile", { signal: profileSignal, cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401 && !initialDemoMode && typeof window !== "undefined") {
          setProfile(null);
          router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
          router.refresh();
          return;
        }
        if (!res.ok) return;
        const raw = (await res.json().catch(() => null)) as
          | UserProfileDto
          | { profile?: UserProfileDto }
          | null;
        if (raw) {
          const resolved = "profile" in raw && raw.profile ? raw.profile : (raw as UserProfileDto);
          if ("userId" in resolved) {
            setProfile(resolved);
          }
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!signal?.aborted) {
          setIsLoadingProfile(false);
        }
      });

    const loadPlan = fetch("/api/daily-plan", { signal: planSignal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return;
        const raw = (await res.json().catch(() => null)) as
          | DailyPlanSummary
          | { summary?: DailyPlanSummary; isDemoMode?: boolean }
          | null;
        if (raw) {
          const resolved =
            "summary" in raw && raw.summary
              ? raw.summary
              : (raw as DailyPlanSummary);
          if ("dueCardsCount" in resolved) {
            setDailySummary(resolved);
          }
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!signal?.aborted) {
          setIsLoadingPlan(false);
        }
      });

    await Promise.allSettled([loadProfile, loadPlan]);
  }, [initialDemoMode, router]);

  React.useEffect(() => {
    const controller = new AbortController();
    void loadSession(controller.signal);

    const onVocabUpdate = () => {
      void loadSession();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === "fluency:auth-event") {
        setProfile(null);
        void loadSession();
      }
    };
    window.addEventListener("fluency:vocab-updated", onVocabUpdate);
    window.addEventListener("storage", onStorage);

    return () => {
      controller.abort();
      window.removeEventListener("fluency:vocab-updated", onVocabUpdate);
      window.removeEventListener("storage", onStorage);
    };
  }, [loadSession]);

  const isDemoMode = profile?.isDemoMode ?? initialDemoMode;
  const overallCefr = dailySummary?.overallCefr ?? "B2";
  const estimatedIeltsBand = dailySummary?.estimatedIeltsBand ?? 7.0;
  const targetIeltsBand = profile?.targetIeltsBand ?? 8.0;

  const contextValue = React.useMemo<StudioSessionState>(
    () => ({
      profile,
      dailySummary,
      isDemoMode,
      isLoadingSession,
      openQuickCapture: () => setCaptureOpen(true),
      openAiTutor: () => setTutorOpen(true),
      refreshSession: () => loadSession(),
    }),
    [profile, dailySummary, isDemoMode, isLoadingSession, loadSession],
  );

  return (
    <StudioSessionContext.Provider value={contextValue}>
      <a
        href="#main-content"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
      >
        Skip to main content
      </a>

      <TopBar
        userName={profile?.name}
        userEmail={profile?.email}
        isOwner={profile?.isOwner}
        isLoadingSession={isLoadingProfile}
        overallCefr={overallCefr}
        estimatedIeltsBand={estimatedIeltsBand}
        showLevelBadge={dailySummary?.hasBandEvidence !== false}
        targetIeltsBand={targetIeltsBand}
        isDemoMode={isDemoMode}
        onOpenTutor={() => setTutorOpen(true)}
      />

      <div className="mx-auto flex w-full max-w-6xl flex-1">
        <BottomNav
          onQuickCapture={() => setCaptureOpen(true)}
          dueCardsCount={dailySummary?.dueCardsCount}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className={cn(
            "min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-7",
            "pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:pb-12",
            "focus-visible:outline-none",
          )}
        >
          {children}
        </main>
      </div>

      {/* Floating Quick Capture FAB positioned cleanly above the mobile bottom nav */}
      <button
        type="button"
        aria-label="Quick capture"
        onClick={() => setCaptureOpen(true)}
        className={cn(
          "fixed z-35 inline-flex size-14 cursor-pointer items-center justify-center rounded-2xl",
          "bg-primary text-primary-foreground shadow-lg transition-[transform,background-color,box-shadow] duration-150",
          "hover:bg-primary-hover hover:shadow-xl active:scale-95",
          "motion-reduce:transition-colors motion-reduce:active:scale-100",
          "right-4 bottom-[calc(5.1rem+env(safe-area-inset-bottom,0px))] md:right-7 md:bottom-7 md:hidden",
        )}
      >
        <Plus className="size-6" aria-hidden="true" />
      </button>

      <QuickCaptureSheet
        open={captureOpen}
        onOpenChange={setCaptureOpen}
        isDemoMode={isDemoMode}
        onCaptured={() => {
          loadSession();
        }}
      />

      <RagTutorDrawer
        open={tutorOpen}
        onOpenChange={setTutorOpen}
        onVocabSaved={() => {
          loadSession();
        }}
      />
    </StudioSessionContext.Provider>
  );
}
