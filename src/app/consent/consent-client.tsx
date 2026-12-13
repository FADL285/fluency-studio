"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth/client";

export default function ConsentClient({ query }: { query: string }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function decide(accept: boolean) {
    setPending(true);
    setFailed(false);
    try {
      const { data, error } = await authClient.oauth2.consent({ accept, oauth_query: query });
      if (error || !data?.url || !/^https?:\/\//i.test(data.url)) throw new Error();
      window.location.assign(data.url);
    } catch {
      setFailed(true);
      setPending(false);
    }
  }
  return <>
    {failed && <p role="alert">Couldn’t complete the request. Try again or reconnect from your app.</p>}
    <div className="flex flex-wrap gap-3">
      <Button disabled={pending} onClick={() => decide(true)}>Approve &amp; Connect</Button>
      <Button disabled={pending} variant="outline" onClick={() => decide(false)}>Deny</Button>
    </div>
  </>;
}
