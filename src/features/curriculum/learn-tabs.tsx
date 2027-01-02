"use client";

import * as React from "react";
import { useStudioSession } from "@/components/layout/studio-session";
import { Tabs } from "@/components/ui/tabs";
import { useUrlParam } from "@/lib/use-url-param";

const TABS = ["course", "path", "expressions", "business-tech", "slang"];

/** Learn opens on the tab in the address. Without one: the learner's course, or the path while they have none. */
export function LearnTabs({ children }: { children: React.ReactNode }) {
  const { dailySummary, isLoadingSession } = useStudioSession();
  const [tab, setTab] = useUrlParam("tab");
  // Chosen once, when the session is here: a later change would close the tab the learner is using.
  const [own, setOwn] = React.useState<string>();
  if (!own && !isLoadingSession) setOwn(dailySummary?.courseHome?.courseCount === 0 ? "path" : "course");
  const linked = tab && (TABS.includes(tab) ? tab : "course");
  return (
    <Tabs value={linked || own || ""} onValueChange={setTab}>
      {children}
    </Tabs>
  );
}
