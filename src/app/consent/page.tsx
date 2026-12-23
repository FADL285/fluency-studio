import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getAuth } from "@/lib/auth/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/db";
import ConsentClient from "./consent-client";

export const dynamic = "force-dynamic";

const permissions: Record<string, string> = {
  "mcp:tools": "Read, save and correct vocabulary, log grammar mistakes, search study notes and inspect weaknesses. Read your courses and lessons, add new ones, read the cards you have due and record your review results.",
  openid: "Identify your account.",
  profile: "Read your profile.",
  email: "Read your email address.",
  offline_access: "Refresh access while you’re away.",
};

async function requestDetails(query: URLSearchParams) {
  const auth = getAuth();
  const client_id = query.get("client_id");
  const callback = query.get("redirect_uri");
  if (!callback || !URL.canParse(callback) || !client_id || query.getAll("client_id").length !== 1 || query.getAll("scope").length !== 1 ||
      !await verifyOAuthQueryParams(query.toString(), (await auth.$context).secret)) return null;
  const client = await auth.api.getOAuthClientPublic({
    query: { client_id }, headers: await headers(),
  }).catch(() => null);
  if (!client) return null;
  return {
    name: client.client_name || "Unnamed app",
    client_id,
    destination: new URL(callback).origin,
    scopes: [...new Set(query.get("scope")!.split(" ").filter(Boolean))],
  };
}

export default async function ConsentPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const live = !isDemoMode();
  const user = live ? await getCurrentUser() : null;
  const query = new URLSearchParams();
  for (const [key, values] of Object.entries(await searchParams)) {
    if (values !== undefined) for (const value of [values].flat()) query.append(key, value);
  }
  if (live && !user) redirect(`/login?next=${encodeURIComponent("/consent?" + query)}`);
  const details = user && await requestDetails(query);
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <Card className="space-y-5 p-6 text-ink [overflow-wrap:anywhere]">
        <EnText as="p" className="text-sm font-semibold text-primary">Fluency Studio · OAuth 2.1</EnText>
        {details && user ? <>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold"><EnText>Connect <bdi>{details.name}</bdi>?</EnText></h1>
            <Badge variant="accent">Unverified app name</Badge>
          </div>
          <EnText as="p" className="text-sm text-ink-muted">The app name above is self-reported by the client. Verify you trust the callback domain <bdi className="font-mono font-semibold text-ink">{details.destination}</bdi> before approving.</EnText>
          <EnText as="p" className="text-sm text-ink-muted">Client ID · {details.client_id}</EnText>
          <EnText as="p">Signed in as <bdi>{user.name}</bdi> ({user.email})</EnText>
          <ul className="space-y-3 rounded-xl bg-surface-muted p-4">
            {details.scopes.map(scope => <EnText as="li" key={scope}>
              <code className="block text-sm text-primary">{scope}</code>{permissions[scope]}
            </EnText>)}
          </ul>
          <ArText as="p">اسم التطبيق ده مكتوب من التطبيق نفسه ومش موثق. تأكد الأول إنك واثق في الدومين ده قبل ما توافق على الصلاحيات.</ArText>
          <ConsentClient query={query.toString()} />
        </> : <>
          <h1 className="font-display text-2xl font-bold"><EnText>{live ? "Cannot verify this request" : "OAuth requires Live Mode"}</EnText></h1>
          <EnText as="p">{live ? "Start a new connection from your AI app." : "Configure DATABASE_URL to enable OAuth 2.1 consent. Local Demo Mode supports demo keys."}</EnText>
          <Link href="/settings" className={buttonVariants()}>Back to settings</Link>
        </>}
      </Card>
    </main>
  );
}
