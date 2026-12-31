import type { Metadata } from "next";
import { Suspense } from "react";
import { SpeakView } from "@/features/speaking/speak-view";

export const metadata: Metadata = { title: "Speak" };

export default function SpeakPage() {
  return (
    <Suspense fallback={null}>
      <SpeakView />
    </Suspense>
  );
}
