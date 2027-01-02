"use client";

import * as React from "react";
import { useStudioSession } from "@/components/layout/studio-session";
import { Tabs } from "@/components/ui/tabs";
import { useUrlParam } from "@/lib/use-url-param";

const TABS = ["course", "path", "expressions", "business-tech", "slang"];

/** Learn opens on the tab in the address. Without one: the learner's course, or the path while they have none. */
export function LearnTabs({ children }: { children: React.ReactNode }) {
  const { dailySummary } = useStudioSession();
  const [tab, setTab] = useUrlParam("tab");
  const own = dailySummary?.courseHome?.courseCount === 0 ? "path" : "course";
  const linked = tab && (TABS.includes(tab) ? tab : "course");
  return (
    <Tabs value={linked || own} onValueChange={setTab}>
      {children}
    </Tabs>
  );
}
