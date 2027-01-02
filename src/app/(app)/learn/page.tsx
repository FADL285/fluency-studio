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

export default function LearnPage() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:gap-6">
      <header className="flex flex-col gap-1.5 sm:border-b sm:border-border sm:pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Learn
        </h1>
        <p className="hidden text-sm leading-relaxed text-ink-muted sm:block">
          Your own course, a guided path from A1 to C2, idioms, English for
          work, and everyday slang.
        </p>
      </header>

      <LearnTabs>
        <TabsList aria-label="Learn">
          <TabsTrigger className="px-2.5 sm:px-3.5" value="course">
            <NotebookPen className="hidden size-4 sm:block" aria-hidden="true" />
            My course
          </TabsTrigger>
          <TabsTrigger className="px-2.5 sm:px-3.5" value="path">
            <BookOpen className="hidden size-4 sm:block" aria-hidden="true" />
            Path
          </TabsTrigger>
          <TabsTrigger className="px-2.5 sm:px-3.5" value="expressions">
            <Quote className="hidden size-4 sm:block" aria-hidden="true" />
            Idioms
          </TabsTrigger>
          <TabsTrigger className="px-2.5 sm:px-3.5" value="business-tech">
            <Briefcase className="hidden size-4 sm:block" aria-hidden="true" />
            Work
          </TabsTrigger>
          <TabsTrigger className="px-2.5 sm:px-3.5" value="slang">
            <MessageCircle className="hidden size-4 sm:block" aria-hidden="true" />
            Slang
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
