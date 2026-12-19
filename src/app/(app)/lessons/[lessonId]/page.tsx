import { LessonView } from "@/features/courses/lesson-view";

export default async function LessonPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  return <LessonView lessonId={decodeURIComponent(lessonId)} />;
}
