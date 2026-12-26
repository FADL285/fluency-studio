import { LessonQuiz } from "@/features/courses/lesson-quiz";

export default async function LessonQuizPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  return <LessonQuiz lessonId={decodeURIComponent(lessonId)} />;
}
