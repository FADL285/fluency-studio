"use client";

import * as React from "react";
import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { ArText, EnText } from "@/components/layout/bidi-text";
import type { CurriculumUnitDto } from "@/lib/curriculum/types";
import { cn } from "@/lib/utils";

/** One lesson in a list: its number or a check, the title, and what it covers. The whole row opens it. */
function UnitRow({ unit, number }: { unit: CurriculumUnitDto; number: number }) {
  const done = unit.status === "completed";
  const started = unit.status === "in_progress";
  return (
    <li>
      <Link
        href={`/learn/${encodeURIComponent(unit.id)}`}
        className="flex min-h-16 items-center gap-3 px-3 py-3 transition-colors hover:bg-surface-muted/60 sm:px-4"
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-full font-mono text-sm font-semibold",
            done
              ? "bg-success-soft text-success"
              : started
                ? "bg-primary text-primary-foreground"
                : "bg-surface-muted text-ink-muted",
          )}
        >
          {done ? <Check className="size-4" /> : number}
        </span>
        <span className="min-w-0 flex-1">
          <EnText className="block text-base font-semibold leading-snug text-ink">{unit.title}</EnText>
          <ArText className="mt-0.5 line-clamp-1 text-left text-sm text-ink-muted">{unit.descriptionAr}</ArText>
        </span>
        {done ? (
          <span className="sr-only">Done</span>
        ) : started ? (
          <span className="shrink-0 text-xs font-semibold text-primary">Started</span>
        ) : null}
        <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function UnitList({ units }: { units: CurriculumUnitDto[] }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
      {units.map((unit, index) => (
        <UnitRow key={unit.id} unit={unit} number={index + 1} />
      ))}
    </ul>
  );
}
