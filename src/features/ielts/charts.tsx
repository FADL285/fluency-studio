import * as React from "react";
import { Badge } from "@/components/ui/badge";
import type { AcademicChartSeriesPoint } from "@/lib/ielts/content";
import type { BenchmarkTestDto } from "@/lib/ielts/types";
import { formatShortDate } from "@/features/ielts/suite-types";

// ============================================================================
// Academic Task 1 Inline SVG Bar Chart
// ============================================================================

/** Inline SVG bar chart for Academic Task 1 prompts. */
export function AcademicPromptChart({
  title,
  unit,
  data,
}: {
  title: string;
  unit: string;
  data: AcademicChartSeriesPoint[];
}) {
  const seriesNames = data[0]?.values.map((v) => v.series) ?? [];
  const maxVal = Math.max(
    10,
    ...data.flatMap((group) => group.values.map((v) => v.value)),
  );
  const yCeiling = Math.ceil(maxVal / 20) * 20;
  const width = 520;
  const height = 210;
  const padLeft = 42;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const groupWidth = plotW / Math.max(1, data.length);
  const barWidth = Math.min(28, (groupWidth * 0.68) / Math.max(1, seriesNames.length));
  const seriesColors = ["var(--primary)", "var(--accent)", "var(--ink-muted)"];

  return (
    <div className="rounded-xl border border-border bg-surface-muted/45 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink">{title}</p>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
          {seriesNames.map((name, idx) => (
            <span key={name} className="inline-flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-xs"
                style={{ backgroundColor: seriesColors[idx % seriesColors.length] }}
              />
              {name}
            </span>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={title}
        className="w-full h-auto overflow-visible"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((step) => {
          const val = Math.round(yCeiling * step);
          const y = padTop + plotH - step * plotH;
          return (
            <g key={step}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray={step === 0 ? undefined : "3 3"}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-ink-muted font-mono text-[10px]"
              >
                {val}
                {unit}
              </text>
            </g>
          );
        })}

        {data.map((group, gIdx) => {
          const groupStartX = padLeft + gIdx * groupWidth;
          const totalBarsW = group.values.length * barWidth + (group.values.length - 1) * 6;
          const offsetStart = groupStartX + (groupWidth - totalBarsW) / 2;

          return (
            <g key={group.label}>
              {group.values.map((item, sIdx) => {
                const barH = (item.value / yCeiling) * plotH;
                const x = offsetStart + sIdx * (barWidth + 6);
                const y = padTop + plotH - barH;
                return (
                  <g key={item.series}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={Math.max(2, barH)}
                      rx={4}
                      fill={seriesColors[sIdx % seriesColors.length]}
                    />
                    <text
                      x={x + barWidth / 2}
                      y={y - 4}
                      textAnchor="middle"
                      className="fill-ink font-mono text-[9px] font-medium"
                    >
                      {item.value}
                    </text>
                  </g>
                );
              })}
              <text
                x={groupStartX + groupWidth / 2}
                y={height - 10}
                textAnchor="middle"
                className="fill-ink font-sans text-[11px] font-medium"
              >
                {group.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ============================================================================
// Progress Timeline SVG Chart (Internal + External Benchmarks)
// ============================================================================

export function BenchmarkTimelineChart({
  benchmarks,
}: {
  benchmarks: BenchmarkTestDto[];
}) {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  if (benchmarks.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-ink-muted">
        Complete a test or import an EF SET certificate to plot your timeline.
      </p>
    );
  }

  const width = 640;
  const height = 240;
  const padLeft = 44;
  const padRight = 52;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const getScore = (b: BenchmarkTestDto) =>
    b.overallScore100 ?? Math.round(b.ieltsEquiv * 10);

  const points = benchmarks.map((b, idx) => {
    const x =
      benchmarks.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (benchmarks.length - 1)) * plotW;
    const score = Math.min(100, Math.max(0, getScore(b)));
    const y = padTop + plotH - (score / 100) * plotH;
    const isExternal =
      b.source === "external_efset" ||
      b.source === "ielts_official" ||
      b.source === "other";
    return { benchmark: b, x, y, score, isExternal };
  });

  const polylineStr = points.map((p) => `${p.x},${p.y}`).join(" ");
  const areaStr = `${points[0].x},${padTop + plotH} ${polylineStr} ${points[points.length - 1].x},${padTop + plotH}`;

  const selectedPoint =
    points.find((p) => p.benchmark.id === selectedId) ?? points[points.length - 1];

  const cefrGuides = [
    { label: "B1", score: 41 },
    { label: "B2", score: 51 },
    { label: "C1", score: 61 },
    { label: "C2", score: 71 },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-primary" />
            Built-in Placement / EF SET
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rotate-45 rounded-xs bg-accent" />
            External Certificate / IELTS Import
          </span>
        </div>
        <span className="font-mono text-[11px]">Scale: EF SET 0–100</span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Benchmark progress timeline showing CEFR and EF SET growth over time"
        className="w-full h-auto overflow-visible"
      >
        <defs>
          <linearGradient id="benchmarkAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {cefrGuides.map((guide) => {
          const y = padTop + plotH - (guide.score / 100) * plotH;
          return (
            <g key={guide.label}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="4 4"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-ink-muted font-mono text-[10px]"
              >
                {guide.score}
              </text>
              <text
                x={width - padRight + 8}
                y={y + 4}
                textAnchor="start"
                className="fill-primary font-mono text-[10px] font-semibold"
              >
                {guide.label}
              </text>
            </g>
          );
        })}

        <line
          x1={padLeft}
          x2={width - padRight}
          y1={padTop + plotH}
          y2={padTop + plotH}
          stroke="var(--border-strong)"
        />

        {points.length > 1 ? (
          <>
            <polygon points={areaStr} fill="url(#benchmarkAreaGrad)" />
            <polyline
              fill="none"
              stroke="var(--primary)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylineStr}
            />
          </>
        ) : null}

        {points.map((pt) => {
          const isSelected = pt.benchmark.id === selectedPoint.benchmark.id;
          return (
            <g
              key={pt.benchmark.id}
              role="button"
              tabIndex={0}
              aria-label={`${pt.benchmark.title}: score ${pt.score}, ${pt.benchmark.cefrLevel}, IELTS ${pt.benchmark.ieltsEquiv.toFixed(1)}`}
              onClick={() => setSelectedId(pt.benchmark.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelectedId(pt.benchmark.id);
                }
              }}
              className="cursor-pointer focus:outline-none"
            >
              {isSelected ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={11}
                  fill={pt.isExternal ? "var(--accent-soft)" : "var(--primary-soft)"}
                />
              ) : null}

              {pt.isExternal ? (
                <rect
                  x={pt.x - 5.5}
                  y={pt.y - 5.5}
                  width={11}
                  height={11}
                  rx={2}
                  transform={`rotate(45 ${pt.x} ${pt.y})`}
                  fill="var(--accent)"
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              ) : (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={6}
                  fill="var(--primary)"
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              )}

              <text
                x={pt.x}
                y={pt.y - 12}
                textAnchor="middle"
                className="fill-ink font-mono text-[10px] font-semibold"
              >
                {pt.score}
              </text>
              <text
                x={pt.x}
                y={height - 12}
                textAnchor="middle"
                className="fill-ink-muted font-sans text-[10px]"
              >
                {formatShortDate(pt.benchmark.testDate)}
              </text>
            </g>
          );
        })}
      </svg>

      {selectedPoint ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/50 px-4 py-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-ink">
                {selectedPoint.benchmark.title}
              </span>
              <Badge variant={selectedPoint.isExternal ? "accent" : "primary"}>
                {selectedPoint.benchmark.cefrLevel} · IELTS{" "}
                {selectedPoint.benchmark.ieltsEquiv.toFixed(1)}
              </Badge>
            </div>
            <p className="text-xs text-ink-muted">
              {formatShortDate(selectedPoint.benchmark.testDate)} ·{" "}
              {selectedPoint.benchmark.notes || "Verified benchmark snapshot"}
            </p>
          </div>
          {selectedPoint.benchmark.certificateUrl ? (
            <a
              href={selectedPoint.benchmark.certificateUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-primary hover:underline"
            >
              View certificate →
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

