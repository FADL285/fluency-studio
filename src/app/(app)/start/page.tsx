import type { Metadata } from "next";
import { StartFlow } from "@/features/start/start-flow";

export const metadata: Metadata = { title: "Find your level" };

export default function StartPage() {
  return <StartFlow />;
}
