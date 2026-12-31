import type { Metadata } from "next";
import { ExamsView } from "@/features/exams/exams-view";

export const metadata: Metadata = { title: "My exams" };

export default function ExamsPage() {
  return <ExamsView />;
}
