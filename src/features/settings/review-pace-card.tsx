"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useStudioSession } from "@/components/layout/studio-session";
import { ArText } from "@/components/layout/bidi-text";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  NEW_CARDS_PER_DAY_OPTIONS,
  SESSION_SIZE_OPTIONS,
  type ReviewSettings,
} from "@/lib/fsrs/daily-limit";
import { cn } from "@/lib/utils";

type SettingKey = keyof ReviewSettings;

/**
 * Daily new-card limit and short-session size. Each tap saves right away, so there is
 * no separate Save button to forget on a phone.
 */
export function ReviewPaceCard() {
  const { refreshSession } = useStudioSession();
  const [settings, setSettings] = React.useState<ReviewSettings | null>(null);
  const [saving, setSaving] = React.useState<SettingKey | null>(null);
  const [loadFailed, setLoadFailed] = React.useState(false);

  React.useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/fsrs/settings", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as { settings: ReviewSettings };
        if (!controller.signal.aborted) setSettings(data.settings);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, []);

  const update = async (key: SettingKey, value: number) => {
    if (!settings || saving || settings[key] === value) return;
    const previous = settings;
    setSettings({ ...settings, [key]: value });
    setSaving(key);
    try {
      const response = await fetch("/api/fsrs/settings", {
        method: "PATCH",
        signal: AbortSignal.timeout(15_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      if (!response.ok) {
        const err = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(err?.error || "Could not save.");
      }
      const data = (await response.json()) as { settings: ReviewSettings };
      setSettings(data.settings);
      toast.success("Review pace saved.");
      // Today's due count depends on the new-card limit.
      void refreshSession();
    } catch (err) {
      setSettings(previous);
      toast.error(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <Card id="review-pace" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>Daily review pace</CardTitle>
        <CardDescription>
          How many new words start each day, and how long one review session is.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {loadFailed ? (
          <p role="alert" className="text-sm text-ink-muted">
            Could not load your review pace. Refresh to try again.
          </p>
        ) : !settings ? (
          <div className="space-y-3">
            <div className="h-11 w-full rounded-xl bg-surface-muted motion-safe:animate-pulse" />
            <div className="h-11 w-full rounded-xl bg-surface-muted motion-safe:animate-pulse" />
          </div>
        ) : (
          <>
            <OptionRow
              legend="New words per day"
              hint="لو استوردت درس فيه 60 كلمة، هيدخلوا المراجعة على كام يوم بدل ما ييجوا كلهم مرة واحدة. مراجعة الكلمات القديمة مش بتتأثر."
              options={NEW_CARDS_PER_DAY_OPTIONS}
              value={settings.newCardsPerDay}
              busy={saving === "newCardsPerDay"}
              disabled={saving !== null}
              onChange={(value) => void update("newCardsPerDay", value)}
            />
            <OptionRow
              legend="Cards per session"
              hint="بعد العدد ده هتاخد بريك صغير، وتقدر تكمّل أو تقف وترجع بعدين."
              options={SESSION_SIZE_OPTIONS}
              value={settings.sessionSize}
              busy={saving === "sessionSize"}
              disabled={saving !== null}
              onChange={(value) => void update("sessionSize", value)}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function OptionRow({
  legend,
  hint,
  options,
  value,
  busy,
  disabled,
  onChange,
}: {
  legend: string;
  hint: string;
  options: readonly number[];
  value: number;
  busy: boolean;
  /** True while either setting is saving: one save at a time. */
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  // A value saved from elsewhere (e.g. an API call) still shows as selected.
  const shown = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <fieldset className="space-y-2">
      <legend className="flex items-center gap-2 text-sm font-medium text-ink">
        {legend}
        {busy ? <Loader2 className="size-3.5 animate-spin text-ink-muted" aria-hidden="true" /> : null}
      </legend>
      <div
        className={cn(
          "grid gap-2",
          shown.length % 4 === 0 ? "grid-cols-4" : "grid-cols-3 sm:grid-cols-6",
        )}
      >
        {shown.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            disabled={disabled}
            onClick={() => onChange(option)}
            className={cn(
              "min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-sm font-semibold tabular-nums transition-colors disabled:cursor-wait",
              value === option
                ? "border-primary bg-primary-soft text-primary"
                : "border-border bg-surface-muted text-ink-muted hover:border-border-strong hover:text-ink",
            )}
          >
            {option}
          </button>
        ))}
      </div>
      <ArText as="p" className="text-xs leading-relaxed text-ink-muted">
        {hint}
      </ArText>
    </fieldset>
  );
}
