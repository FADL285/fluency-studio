import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ArText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { IeltsShared } from "@/features/ielts/suite-types";
import type { PracticeDrills } from "@/features/ielts/use-practice-drills";
import { formatShortDate } from "@/features/ielts/suite-types";


/** Tab 4: band estimate per skill, top three gaps and recent attempts. */
export function EstimatorTab({
  shared,
  setPracticeSubMode,
}: {
  shared: IeltsShared;
  /** Picks the drill the practice tab opens on. */
  setPracticeSubMode: PracticeDrills["setPracticeSubMode"];
}) {
  const { bandEstimator, ieltsData, setActiveTab } = shared;
  return (
    <>
        {bandEstimator ? (
          <Card className="border-primary/25 bg-gradient-to-br from-surface via-surface to-primary-soft/35">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Badge variant="primary">IELTS Band Estimator</Badge>
                  <CardTitle className="mt-1 text-2xl">
                    Estimated Overall Band{" "}
                    {bandEstimator.overallBand.toFixed(1)}
                  </CardTitle>
                  <CardDescription>
                    Target Band {bandEstimator.targetBand.toFixed(1)} ·{" "}
                    {bandEstimator.gapToTarget > 0
                      ? `${bandEstimator.gapToTarget.toFixed(1)} band gap remaining`
                      : "Target band reached!"}
                  </CardDescription>
                </div>
                <Badge variant="mono" className="text-lg px-4 py-1.5">
                  {bandEstimator.overallBand.toFixed(1)} / 9.0
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    {
                      skill: "Reading",
                      band: bandEstimator.bySkill.reading,
                      action: () => {
                        setActiveTab("speaking");
                        setPracticeSubMode("reading");
                      },
                    },
                    {
                      skill: "Listening",
                      band: bandEstimator.bySkill.listening,
                      action: () => {
                        setActiveTab("speaking");
                        setPracticeSubMode("listening");
                      },
                    },
                    {
                      skill: "Writing",
                      band: bandEstimator.bySkill.writing,
                      action: () => setActiveTab("writing"),
                    },
                    {
                      skill: "Speaking",
                      band: bandEstimator.bySkill.speaking,
                      action: () => {
                        setActiveTab("speaking");
                        setPracticeSubMode("speaking");
                      },
                    },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.skill}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-ink">
                        {item.skill}
                      </span>
                      <span className="font-mono text-lg font-bold text-primary">
                        {item.band.toFixed(1)}
                      </span>
                    </div>
                    <Progress
                      value={item.band}
                      max={9}
                      label={`${item.skill} band`}
                    />
                    <button
                      type="button"
                      onClick={item.action}
                      className="text-left text-xs font-semibold text-primary hover:underline cursor-pointer"
                    >
                      Drill {item.skill} →
                    </button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Top 3 Actionable Gaps */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-ink">
              Top 3 Actionable Gaps (Weakness-First Coaching)
            </h2>
            <Badge variant="accent">Prioritized</Badge>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {(ieltsData?.topGaps ?? []).map((gap, idx) => (
              <Card key={gap.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="primary">#{idx + 1} Priority</Badge>
                    <Badge variant="outline" className="uppercase">
                      {gap.category}
                    </Badge>
                  </div>
                  <CardTitle className="mt-1 text-base">
                    {gap.title}
                  </CardTitle>
                </CardHeader>

                <CardContent className="space-y-3 pt-0">
                  <ArText
                    as="p"
                    className="text-xs leading-relaxed text-ink-muted"
                  >
                    {gap.summaryAr}
                  </ArText>

                  {gap.exampleMistakes.length > 0 ? (
                    <div className="space-y-1">
                      {gap.exampleMistakes.slice(0, 2).map((ex) => (
                        <p
                          key={ex}
                          className="truncate rounded-lg bg-surface-muted px-2.5 py-1 font-mono text-[11px] text-ink"
                        >
                          {ex}
                        </p>
                      ))}
                    </div>
                  ) : null}

                  {gap.route === "/ielts" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="soft"
                      onClick={() => setActiveTab("writing")}
                      className="w-full justify-between"
                    >
                      <span>{gap.recommendedAction}</span>
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  ) : (
                    <Link
                      href={gap.route}
                      className="inline-flex min-h-10 w-full items-center justify-between rounded-xl border border-primary/25 bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                    >
                      <span className="truncate">{gap.recommendedAction}</span>
                      <ArrowRight
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    </Link>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        {/* Recent Graded Attempts */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Recent IELTS Attempts</CardTitle>
            <CardDescription>
              Every Writing, Speaking, Reading, and Listening drill feeds your
              live Band Estimator.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {(ieltsData?.attempts ?? []).length === 0 ? (
              <p className="text-sm text-ink-muted">
                No IELTS attempts recorded yet — complete a Writing or
                Speaking prompt to see your history here.
              </p>
            ) : (
              (ieltsData?.attempts ?? []).slice(0, 8).map((attempt) => (
                <div
                  key={attempt.id}
                  className="flex flex-col gap-2 rounded-xl border border-border bg-surface-muted/35 p-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="uppercase">
                        {attempt.section.replace("_", " ")}
                      </Badge>
                      <Badge variant="default" className="capitalize">
                        {attempt.track}
                      </Badge>
                      <span className="text-xs text-ink-muted">
                        {formatShortDate(attempt.createdAt)}
                      </span>
                    </div>
                    <p className="truncate text-sm font-semibold text-ink">
                      {attempt.prompt}
                    </p>
                    <ArText
                      as="p"
                      className="text-xs leading-relaxed text-ink-muted"
                    >
                      {attempt.feedbackAr}
                    </ArText>
                  </div>

                  <Badge
                    variant="primary"
                    className="shrink-0 self-start font-mono text-sm"
                  >
                    Band {attempt.bandScore.toFixed(1)}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
    </>
  );
}
