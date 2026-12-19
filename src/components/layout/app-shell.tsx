"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { BottomNav } from "@/components/layout/bottom-nav";
import { QuickCaptureSheet } from "@/components/layout/quick-capture-sheet";
import { TopBar } from "@/components/layout/top-bar";
import { RagTutorDrawer } from "@/features/assistant/rag-tutor-drawer";
import {
  ACTIVE_USER_KEY,
  QueryProvider,
  cacheBuster,
  invalidateStudyData,
} from "@/lib/query/query-provider";
import { removePersistedQueryCache } from "@/lib/query/persister";
import { confirmedAccount } from "@/lib/query/account";
import { useMeQuery } from "@/lib/query/study-queries";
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
  /** Scopes the on-device query cache, so another account never sees this one's data. */
  userId?: string;
}

export function AppShell({ children, initialDemoMode = false, userId = "anonymous" }: AppShellProps) {
  const router = useRouter();
  // Demo mode has no session to lose; otherwise a 401 anywhere means signed out.
  const onUnauthorized = React.useCallback(() => {
    router.replace(
      `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
    );
    router.refresh();
  }, [router]);
  return (
    // Keyed by user: another account gets a fresh client and persister, never this one's.
    <QueryProvider
      key={userId}
      userId={userId}
      onUnauthorized={initialDemoMode ? undefined : onUnauthorized}
    >
      <StudioShell initialDemoMode={initialDemoMode} userId={userId}>
        {children}
      </StudioShell>
    </QueryProvider>
  );
}

function StudioShell({
  children,
  initialDemoMode = false,
  userId,
}: AppShellProps & { userId: string }) {
  const queryClient = useQueryClient();
  const [captureOpen, setCaptureOpen] = React.useState(false);
  const [tutorOpen, setTutorOpen] = React.useState(false);
  const meQuery = useMeQuery();
  const profile = meQuery.data?.profile ?? null;
  const dailySummary: DailyPlanSummary | null = meQuery.data?.dailyPlan ?? null;
  const isLoadingProfile = meQuery.isPending;
  const isLoadingSession = meQuery.isPending;

  // Another account signed in on this browser (e.g. in another tab): never keep or show
  // its data under this page's user. Drop everything and reload as the current session.
  const fetchedUserId = profile?.userId;
  React.useEffect(() => {
    if (fetchedUserId && fetchedUserId !== userId && userId !== "anonymous") {
      queryClient.clear();
      // Remove only this user's snapshot (it may hold the other account's answers); the
      // other account's own snapshot, if it saved one already, stays.
      void removePersistedQueryCache({ buster: cacheBuster(userId) }).finally(() =>
        window.location.reload(),
      );
    }
  }, [fetchedUserId, userId, queryClient]);

  // Tell other tabs which account this browser is signed in as now (see QueryProvider).
  // Only once the server has confirmed it for this tab's cookie: a late-mounting shell
  // rendered for an earlier account must never announce that account again.
  const confirmedUserId = confirmedAccount({
    shellUserId: userId,
    fetchedUserId,
    isSuccess: meQuery.isSuccess,
    isFetchedAfterMount: meQuery.isFetchedAfterMount,
    isPlaceholderData: meQuery.isPlaceholderData,
  });
  React.useEffect(() => {
    if (!confirmedUserId) return;
    try {
      localStorage.setItem(ACTIVE_USER_KEY, confirmedUserId);
    } catch {
      // Storage blocked: the shell's profile check still catches an account change.
    }
  }, [confirmedUserId]);

  const loadSession = React.useCallback(async () => {
    await invalidateStudyData(queryClient);
  }, [queryClient]);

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
        showLevelBadge={dailySummary?.hasBandEvidence === true}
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
