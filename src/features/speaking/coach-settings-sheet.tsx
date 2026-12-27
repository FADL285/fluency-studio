"use client";

import { Check, RotateCcw } from "lucide-react";
import { ArText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import { SPEAKING_PARTNERS, type SpeakingPartner } from "@/features/speaking/personas";
import type { AccentPreference } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

interface CoachSettingsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  partner: SpeakingPartner;
  onPartnerChange: (partner: SpeakingPartner) => void;
  accent: AccentPreference;
  onAccentChange: (accent: AccentPreference) => void;
  showText: boolean;
  onShowTextChange: (show: boolean) => void;
  /** The learner has said something, so a new partner or a restart drops it. */
  started: boolean;
  onStartOver: () => void;
}

/** Everything about a conversation that the learner can leave as it is. */
export function CoachSettingsSheet({
  open,
  onOpenChange,
  partner,
  onPartnerChange,
  accent,
  onAccentChange,
  showText,
  onShowTextChange,
  started,
  onStartOver,
}: CoachSettingsSheetProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} autoFocus>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Who do you want to talk to?</DrawerTitle>
          <DrawerDescription>
            {started
              ? "Choosing someone else starts a new conversation. This one won't be saved."
              : "The coach plays this person."}
          </DrawerDescription>
        </DrawerHeader>

        <ul className="flex flex-col gap-2">
          {SPEAKING_PARTNERS.map((option) => {
            const Icon = option.icon;
            const selected = option.id === partner.id;
            return (
              <li key={option.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onPartnerChange(option)}
                  className={cn(
                    "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition-colors",
                    selected
                      ? "border-primary bg-primary-soft"
                      : "border-border bg-surface hover:bg-surface-muted",
                  )}
                >
                  <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{option.label}</span>
                    <ArText className="block text-left text-xs text-ink-muted">{option.subtitleAr}</ArText>
                  </span>
                  {selected ? <Check className="size-4 shrink-0 text-primary" aria-hidden="true" /> : null}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-ink">Accent</span>
          <div className="inline-flex rounded-xl border border-border p-1" role="group" aria-label="Accent">
            {(["US", "UK"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={accent === option}
                onClick={() => onAccentChange(option)}
                className={cn(
                  "min-h-11 min-w-14 cursor-pointer rounded-lg px-3 text-sm font-semibold transition-colors",
                  accent === option ? "bg-primary text-primary-foreground" : "text-ink-muted hover:text-ink",
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-ink">
            Show the text
            <span className="block text-xs font-normal text-ink-muted">Turn it off to practice listening</span>
          </span>
          <Switch aria-label="Show the text" checked={showText} onCheckedChange={onShowTextChange} />
        </div>

        <DrawerFooter>
          <Button size="lg" onClick={() => onOpenChange(false)}>
            Done
          </Button>
          {started ? (
            <Button variant="ghost" onClick={onStartOver}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Start over without saving
            </Button>
          ) : null}
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
