"use client";

import { ArText } from "@/components/layout/bidi-text";
import type { ExpressionKind } from "@/lib/curriculum/types";
import { useCurriculum } from "@/lib/query/use-curriculum";
import { TrackError, TrackLoading } from "./track-state";
import { UnitList } from "./unit-row";

const SECTIONS: Array<{ kind: ExpressionKind; title: string; introAr: string }> = [
  {
    kind: "idiom",
    title: "Idioms",
    introAr: "تعبيرات معناها غير معنى كلماتها. اختار الموقف واتعلم اللي بيتقال فيه.",
  },
  {
    kind: "binomial",
    title: "Word pairs",
    introAr: "كلمتين ماشيين مع بعض بترتيب ثابت، زي safe and sound.",
  },
];

export function ExpressionsHub() {
  const track = useCurriculum("expressions");
  if (track.isPending) return <TrackLoading />;
  if (!track.data) return <TrackError onRetry={() => void track.refetch()} />;

  const units = track.data.units ?? [];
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
          <UnitList units={units.filter((unit) => unit.expressionKind === section.kind)} />
        </section>
      ))}
    </div>
  );
}
