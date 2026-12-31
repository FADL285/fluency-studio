import type { Metadata } from "next";
import { LessonView } from "@/features/courses/lesson-view";

export const metadata: Metadata = { title: "Lesson" };

export default async function LessonPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  return <LessonView lessonId={decodeURIComponent(lessonId)} />;
}
