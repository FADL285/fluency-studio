import type { Metadata } from "next";
import {
  BookOpen,
  Briefcase,
  MessageCircle,
  NotebookPen,
  Quote,
} from "lucide-react";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LearnTabs } from "@/features/curriculum/learn-tabs";
import { CoursesHub } from "@/features/courses/courses-hub";
import { BusinessTechHub } from "@/features/business-tech/business-tech-hub";
import { CurriculumHub } from "@/features/curriculum/curriculum-hub";
import { ExpressionsHub } from "@/features/curriculum/expressions-hub";
import { SlangHub } from "@/features/slang/slang-hub";

export const metadata: Metadata = { title: "Learn" };

const TRACK_TABS = ["path", "expressions", "business-tech", "slang"] as const;
type LearnTabKey = "course" | (typeof TRACK_TABS)[number];

/** The tab a link asks for. Undefined when it names none. */
function normalizeTab(tab?: string): LearnTabKey | undefined {
  if (!tab) return undefined;
  return TRACK_TABS.find((key) => key === tab) ?? "course";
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
      <header className="flex flex-col gap-1.5 border-b border-border pb-5">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
          Learn
        </h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          Your own course, a guided A1 → C2 path, common idioms and word
          pairs, English for work, and everyday slang.
        </p>
      </header>

      <LearnTabs initialTab={initialTab}>
        <TabsList aria-label="Learn studio tracks">
          <TabsTrigger value="course">
            <NotebookPen className="size-4" aria-hidden="true" />
            My course
          </TabsTrigger>
          <TabsTrigger value="path">
            <BookOpen className="size-4" aria-hidden="true" />
            A1 → C2 Path
          </TabsTrigger>
          <TabsTrigger value="expressions">
            <Quote className="size-4" aria-hidden="true" />
            Idioms &amp; Pairs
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

        <TabsContent value="course" className="pt-2">
          <CoursesHub />
        </TabsContent>

        <TabsContent value="path" className="pt-2">
          <CurriculumHub />
        </TabsContent>

        <TabsContent value="expressions" className="pt-2">
          <ExpressionsHub />
        </TabsContent>

        <TabsContent value="business-tech" className="pt-2">
          <BusinessTechHub />
        </TabsContent>

        <TabsContent value="slang" className="pt-2">
          <SlangHub />
        </TabsContent>
      </LearnTabs>
    </div>
  );
}
