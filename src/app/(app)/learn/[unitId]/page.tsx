import type { Metadata } from "next";
import { UnitDetail } from "@/features/curriculum/unit-detail";

export const metadata: Metadata = { title: "Lesson" };

export default async function LearnUnitPage({
  params,
}: {
  params: Promise<{ unitId: string }>;
}) {
  const { unitId } = await params;
  return <UnitDetail unitId={decodeURIComponent(unitId)} />;
}
