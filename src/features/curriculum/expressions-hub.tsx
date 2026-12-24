"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { CurriculumUnitDto, ExpressionKind } from "@/lib/curriculum/types";

const SECTIONS: Array<{ kind: ExpressionKind; title: string; introAr: string }> = [
  {
    kind: "idiom",
    title: "Idioms",
    introAr: "تعبيرات معناها غير معنى كلماتها. اختار الموقف واتعلم اللي بيتقال فيه.",
  },
  {
    kind: "binomial",
    title: "Binomials (word pairs)",
    introAr: "كلمتين ماشيين مع بعض بترتيب ثابت، زي safe and sound.",
  },
];

export function ExpressionsHub() {
  const [units, setUnits] = React.useState<CurriculumUnitDto[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadToken, setReloadToken] = React.useState(0);

  React.useEffect(() => {
    const controller = new AbortController();

    async function loadExpressions() {
      try {
        const response = await fetch("/api/curriculum?track=expressions", {
          signal: controller.signal,
        });
        const body = (await response.json().catch(() => null)) as
          | { units?: CurriculumUnitDto[]; error?: string }
          | null;
        if (controller.signal.aborted) return;
        if (!response.ok || !body?.units) {
          setError(body?.error ?? "Could not load the idiom lessons.");
          return;
        }
        setUnits(body.units);
      } catch {
        if (!controller.signal.aborted) {
          setError("Network error while loading the idiom lessons.");
        }
      }
    }

    void loadExpressions();
    return () => controller.abort();
  }, [reloadToken]);

  if (error) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 p-6">
          <p className="text-sm font-medium text-danger">{error}</p>
          <Button
            variant="outline"
            onClick={() => {
              setError(null);
              setReloadToken((n) => n + 1);
            }}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Try Again
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!units) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-8 text-center">
        <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm font-medium text-ink">Loading idioms...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {SECTIONS.map((section) => (
        <section
          key={section.kind}
          aria-labelledby={`expressions-${section.kind}`}
          className="space-y-3"
        >
          <div className="space-y-1">
            <h2
              id={`expressions-${section.kind}`}
              className="font-display text-xl font-bold text-ink"
            >
              {section.title}
            </h2>
            <ArText as="p" className="text-sm leading-relaxed text-ink-muted">
              {section.introAr}
            </ArText>
          </div>

          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {units
              .filter((unit) => unit.expressionKind === section.kind)
              .map((unit) => (
                <li key={unit.id}>
                  <Link
                    href={`/learn/${encodeURIComponent(unit.id)}`}
                    className="flex h-full items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-primary/50"
                  >
                    <span className="min-w-0 space-y-1.5">
                      <span className="flex flex-wrap items-center gap-2">
                        <EnText className="font-display text-base font-bold text-ink">
                          {unit.title}
                        </EnText>
                        <Badge variant="outline" className="font-mono">
                          {unit.cefrLevel}
                        </Badge>
                        {unit.status === "completed" ? (
                          <Badge variant="success" className="gap-1">
                            <CheckCircle2 className="size-3" aria-hidden="true" />
                            Completed
                          </Badge>
                        ) : unit.status === "in_progress" ? (
                          <Badge variant="accent">In Progress</Badge>
                        ) : null}
                      </span>
                      <EnText className="block text-sm text-ink-muted">
                        {unit.vocab
                          .slice(0, 3)
                          .map((item) => item.term)
                          .join(" · ")}{" "}
                        +{unit.vocab.length - 3}
                      </EnText>
                    </span>
                    <ArrowRight
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
