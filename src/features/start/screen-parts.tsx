"use client";

import * as React from "react";
import type { CefrLevel } from "@/lib/types/domain";

/** Each level as the learner would say it. */
export const LEVEL_AR: Record<CefrLevel, string> = {
  A1: "بعرف كلمات وجمل بسيطة",
  A2: "بفهم الكلام اليومي البسيط",
  B1: "بتكلم في المواقف العادية، بس بقف أدوّر على الكلام",
  B2: "بتكلم في أغلب المواضيع وفي الشغل براحتي",
  C1: "بتكلم بطلاقة وبفهم التفاصيل والتلميحات",
  C2: "قريب جدًا من أهل اللغة",
};

/** A screen's title. It takes the focus when the screen appears, so a screen reader reads it. */
export function ScreenTitle({ children, takesFocus = true }: { children: React.ReactNode; takesFocus?: boolean }) {
  const ref = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (!takesFocus) return;
    ref.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [takesFocus]);
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className="font-display text-2xl font-bold tracking-tight text-ink outline-none sm:text-3xl"
    >
      {children}
    </h1>
  );
}
