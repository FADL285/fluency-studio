import { Suspense } from "react";
import { SpeakView } from "@/features/speaking/speak-view";

export default function SpeakPage() {
  return (
    <Suspense fallback={null}>
      <SpeakView />
    </Suspense>
  );
}
