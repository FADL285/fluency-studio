"use client";

import * as React from "react";
import { useStudioSession } from "@/components/layout/studio-session";
import { Tabs } from "@/components/ui/tabs";

/** Learn opens on the tab a link names. Without one: the learner's course, or the path while they have none. */
export function LearnTabs({ initialTab, children }: { initialTab?: string; children: React.ReactNode }) {
  const { dailySummary } = useStudioSession();
  const [picked, setPicked] = React.useState(initialTab);
  const own = dailySummary?.courseHome?.courseCount === 0 ? "path" : "course";
  return (
    <Tabs value={picked ?? own} onValueChange={setPicked}>
      {children}
    </Tabs>
  );
}
