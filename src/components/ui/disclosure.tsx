"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";

interface DisclosureProps {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

/** Content that stays folded until the learner opens it. */
export function Disclosure({ title, defaultOpen = false, children }: DisclosureProps) {
  // Read once: after that only the learner opens and folds it.
  const [startsOpen] = React.useState(defaultOpen);
  return (
    <details className="group" open={startsOpen}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-ink-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown
          className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <div className="pt-2">{children}</div>
    </details>
  );
}
