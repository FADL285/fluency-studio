"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import {
  useReminderSettingsQuery,
  type ReminderSettingsResponse,
} from "@/lib/query/progress-queries";
import {
  currentSubscription,
  getPushSupport,
  subscribeThisDevice,
  unsubscribeThisDevice,
  type PushSupport,
} from "@/lib/reminders/client";
import { hourLabel } from "./format";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

async function send(method: "PUT" | "DELETE" | "POST", url: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) throw new Error(data?.error || "Something went wrong. Try again.");
  return data;
}

/** Daily review reminder: on/off for this device, the hour, and a test button. */
export function ReminderCard() {
  const client = useQueryClient();
  const settings = useReminderSettingsQuery();
  const [support, setSupport] = React.useState<PushSupport | null>(null);
  const [subscribedHere, setSubscribedHere] = React.useState(false);
  const [busy, setBusy] = React.useState<null | "toggle" | "hour" | "test">(null);
  const switchId = React.useId();
  const hourId = React.useId();

  React.useEffect(() => {
    // Browser-only facts, read once after mount.
    const detected = getPushSupport();
    let cancelled = false;
    void currentSubscription()
      .catch(() => null)
      .then((sub) => {
        if (cancelled) return;
        setSupport(detected);
        setSubscribedHere(Boolean(sub));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const data = settings.data;
  const enabledHere = Boolean(data?.enabled && subscribedHere);
  const store = (next: unknown) =>
    client.setQueryData(queryKeys.reminders(), next as ReminderSettingsResponse);

  const toggle = async (on: boolean) => {
    if (!data?.publicKey && on) return;
    setBusy("toggle");
    try {
      if (on) {
        const subscription = await subscribeThisDevice(data!.publicKey!);
        store(await send("PUT", "/api/reminders", { enabled: true, hour: data!.hour, subscription }));
        setSubscribedHere(true);
        toast.success(`Reminder set for ${hourLabel(data!.hour)} every day.`);
      } else {
        const endpoint = await unsubscribeThisDevice();
        if (endpoint) await send("DELETE", "/api/reminders", { endpoint });
        store(await send("PUT", "/api/reminders", { enabled: false }));
        setSubscribedHere(false);
        toast("Daily reminder turned off.");
      }
    } catch (err) {
      toast.error(errorMessage(err, "Could not change the reminder."));
    } finally {
      setBusy(null);
    }
  };

  const changeHour = async (hour: number) => {
    setBusy("hour");
    try {
      store(await send("PUT", "/api/reminders", { hour }));
      toast.success(`You'll be reminded at ${hourLabel(hour)}.`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not change the time."));
    } finally {
      setBusy(null);
    }
  };

  const sendTest = async () => {
    setBusy("test");
    try {
      await send("POST", "/api/reminders/test");
      toast.success("Sent. It should appear in a few seconds.");
    } catch (err) {
      toast.error(errorMessage(err, "Could not send a test reminder."));
    } finally {
      setBusy(null);
    }
  };

  let note: React.ReactNode = null;
  if (data && !data.pushAvailable) {
    note = "Reminders aren't set up on the server yet.";
  } else if (support === "needs-install") {
    note = (
      <>
        On iPhone, reminders need the app on your Home Screen: tap Share, then{" "}
        <span className="font-semibold text-ink">Add to Home Screen</span>, and open it from there.
      </>
    );
  } else if (support === "unsupported") {
    note = "This browser can't show notifications.";
  }
  const canToggle = Boolean(data?.pushAvailable) && support === "supported" && busy === null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            {enabledHere ? <Bell className="size-5" aria-hidden="true" /> : <BellOff className="size-5" aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <label htmlFor={switchId} className="block font-display text-base font-semibold text-ink">
              Daily reminder
            </label>
            <p className="text-sm text-ink-muted">
              One notification a day when you have cards due, like &ldquo;12 cards waiting for you&rdquo;.
            </p>
          </div>
          {settings.isPending || support === null ? (
            <div className="h-7 w-12 rounded-full bg-surface-muted motion-safe:animate-pulse" />
          ) : (
            <Switch
              id={switchId}
              checked={enabledHere}
              disabled={!canToggle}
              onCheckedChange={(on) => void toggle(on)}
              aria-describedby={note ? `${switchId}-note` : undefined}
            />
          )}
        </div>

        {settings.isError && !data ? (
          <p className="text-sm text-danger">
            {errorMessage(settings.error, "Could not load reminder settings.")}
          </p>
        ) : null}

        {note ? (
          <p id={`${switchId}-note`} className="rounded-xl bg-surface-muted px-3 py-2.5 text-sm text-ink-muted">
            {note}
          </p>
        ) : null}

        {data ? (
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor={hourId} className="text-sm text-ink-muted">
              Remind me at
            </label>
            <select
              id={hourId}
              value={data.hour}
              disabled={busy !== null}
              onChange={(e) => void changeHour(Number(e.target.value))}
              className="min-h-11 rounded-xl border border-border-strong bg-surface px-3 text-sm font-semibold text-ink"
            >
              {HOURS.map((hour) => (
                <option key={hour} value={hour}>
                  {hourLabel(hour)}
                </option>
              ))}
            </select>
            <span className="text-xs text-ink-muted">Cairo time</span>
            {enabledHere ? (
              <Button
                variant="outline"
                size="sm"
                className="ml-auto"
                disabled={busy !== null}
                onClick={() => void sendTest()}
              >
                <Send className="size-3.5" aria-hidden="true" />
                Send a test
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
