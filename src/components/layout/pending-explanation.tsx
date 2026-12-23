import { Hourglass } from "lucide-react";
import { ArText } from "@/components/layout/bidi-text";
import { cn } from "@/lib/utils";

/** Shown in place of the meaning of a word that was saved while the AI did not answer. */
export function PendingExplanation({ className }: { className?: string }) {
  return (
    <ArText as="p" className={cn("text-sm text-ink-muted", className)}>
      <Hourglass className="me-1.5 inline size-3.5 align-middle" aria-hidden="true" />
      الشرح لسه مش جاهز، وهيظهر هنا أول ما الـ AI يرد.
    </ArText>
  );
}
