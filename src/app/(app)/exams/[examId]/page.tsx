import type { Metadata } from "next";
import { ExamView } from "@/features/exams/exam-view";

export const metadata: Metadata = { title: "Exam" };

export default async function ExamPage({ params }: { params: Promise<{ examId: string }> }) {
  return <ExamView examId={(await params).examId} />;
}
