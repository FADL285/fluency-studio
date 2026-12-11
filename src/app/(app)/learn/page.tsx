import Link from "next/link";
import {
  BookOpen,
  Briefcase,
  GraduationCap,
  Layers,
  MessageCircle,
} from "lucide-react";
import { ArText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BusinessTechHub } from "@/features/business-tech/business-tech-hub";
import { CurriculumHub } from "@/features/curriculum/curriculum-hub";
import { SlangHub } from "@/features/slang/slang-hub";

type LearnTabKey = "path" | "business-tech" | "slang";

function normalizeTab(tab?: string): LearnTabKey {
  if (tab === "business-tech" || tab === "slang") {
    return tab;
  }
  return "path";
}

export default async function LearnPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  const initialTab = normalizeTab(params.tab);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <Badge variant="primary" className="gap-1">
            <GraduationCap className="size-3" aria-hidden="true" />
            Structured Learning Studio
          </Badge>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            Guided Tracks, SWE Tech &amp; Native Slang
          </h1>
          <p className="text-sm leading-relaxed text-ink-muted">
            Follow the complete A1 → C2 path, sharpen Senior SWE async
            communication, and master real US/UK everyday slang with register
            awareness.
          </p>
          <ArText as="p" className="text-xs text-ink-muted">
            مسار تعليمي متكامل من A1 لحد C2، مع إنجليزي الشغل لمهندسي البرمجيات
            والعامية الأمريكية والبريطانية بالشرح المصري الأصيل.
          </ArText>
        </div>

        <Link
          href="/vault"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
        >
          <Layers className="size-4 text-primary" aria-hidden="true" />
          Review FSRS Vault
        </Link>
      </header>

      <Tabs defaultValue={initialTab}>
        <TabsList aria-label="Learn studio tracks">
          <TabsTrigger value="path">
            <BookOpen className="size-4" aria-hidden="true" />
            A1 → C2 Path
          </TabsTrigger>
          <TabsTrigger value="business-tech">
            <Briefcase className="size-4" aria-hidden="true" />
            Business Tech (SWE)
          </TabsTrigger>
          <TabsTrigger value="slang">
            <MessageCircle className="size-4" aria-hidden="true" />
            Native Slang (US/UK)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="path" className="pt-2">
          <CurriculumHub />
        </TabsContent>

        <TabsContent value="business-tech" className="pt-2">
          <BusinessTechHub />
        </TabsContent>

        <TabsContent value="slang" className="pt-2">
          <SlangHub />
        </TabsContent>
      </Tabs>
    </div>
  );
}
