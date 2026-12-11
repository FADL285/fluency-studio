import Link from "next/link";
import { ArrowRight, Compass, Layers, Sparkles } from "lucide-react";
import { ArText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export interface PhasePreviewProps {
  badge: string;
  phaseLabel: string;
  title: string;
  description: string;
  summaryAr: string;
  highlights: string[];
}

export function PhasePreview({
  badge,
  phaseLabel,
  title,
  description,
  summaryAr,
  highlights,
}: PhasePreviewProps) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header className="space-y-1.5 border-b border-border pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="primary" className="gap-1">
            <Sparkles className="size-3" aria-hidden="true" />
            {badge}
          </Badge>
          <Badge variant="accent">{phaseLabel}</Badge>
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
          {title}
        </h1>
        <p className="text-sm text-ink-muted leading-relaxed">{description}</p>
      </header>

      <Card className="border-primary/25 bg-gradient-to-br from-surface via-surface to-primary-soft/35">
        <CardHeader>
          <CardTitle className="text-xl">Studio Module Preview</CardTitle>
          <CardDescription>
            Core infrastructure is wired; interactive drills arrive in{" "}
            {phaseLabel}.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="rounded-2xl border border-primary/20 bg-primary-soft/50 p-4">
            <ArText as="p" className="text-base font-medium text-ink">
              {summaryAr}
            </ArText>
          </div>

          <ul className="grid gap-2 sm:grid-cols-2">
            {highlights.map((item) => (
              <li
                key={item}
                className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink"
              >
                {item}
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <Compass className="size-4" aria-hidden="true" />
              Back to Today
            </Link>
            <Link
              href="/vault"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              <Layers className="size-4 text-primary" aria-hidden="true" />
              Open Vault
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
