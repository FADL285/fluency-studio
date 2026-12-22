"use client";

import * as React from "react";
import type { DailyPlanSummary, UserProfileDto } from "@/lib/types/domain";

/** What every screen inside the app shell can read about the signed-in session. */
export interface StudioSessionState {
  profile: UserProfileDto | null;
  dailySummary: DailyPlanSummary | null;
  isDemoMode: boolean;
  isLoadingSession: boolean;
  openQuickCapture: () => void;
  openAiTutor: () => void;
  refreshSession: () => Promise<void>;
}

export const StudioSessionContext = React.createContext<StudioSessionState | null>(null);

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
