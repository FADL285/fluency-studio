import type { Metadata } from "next";
import { ExamRetake } from "@/features/exams/exam-retake";

export const metadata: Metadata = { title: "Take the exam again" };

export default async function ExamRetakePage({ params }: { params: Promise<{ examId: string }> }) {
  return <ExamRetake examId={(await params).examId} />;
}
