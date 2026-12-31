import type { Metadata } from "next";
import { IeltsSuite, type IeltsTabKey } from "@/features/ielts/ielts-suite";

export const metadata: Metadata = { title: "IELTS practice" };

function normalizeTab(raw?: string | string[]): IeltsTabKey {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (
    value === "writing" ||
    value === "speaking" ||
    value === "placement" ||
    value === "estimator"
  ) {
    return value;
  }
  return "writing";
}

export default async function IeltsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = await searchParams;
  const initialTab = normalizeTab(resolved?.tab);

  return <IeltsSuite initialTab={initialTab} />;
}
