import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListeningLadder } from "@/features/media/listening-ladder";
import { DEMO_USER, getCurrentUser } from "@/lib/auth/session";
import { getMediaItemById } from "@/lib/media/store";

export const metadata: Metadata = { title: "Listening lesson" };

export const dynamic = "force-dynamic";

export default async function MediaDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mode?: string | string[] }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  const item = await getMediaItemById({
    userId: user?.id ?? DEMO_USER.id,
    id,
  });

  if (!item) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Media lesson not found</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-ink-muted">
              This media item may have expired from local demo memory or belongs
              to another session.
            </p>
            <Link
              href="/media"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Return to Media Hub
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { mode } = await searchParams;
  return <ListeningLadder item={item} initialMode={typeof mode === "string" ? mode : undefined} />;
}
