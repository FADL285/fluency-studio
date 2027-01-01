"use client";

import * as React from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TutorChatSummary } from "@/lib/assistant/types";
import { errorMessage } from "@/lib/query/fetch-json";
import { cn } from "@/lib/utils";

function chatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** The learner's chats: open one, or delete it after a second tap. */
export function TutorHistory({
  chats,
  currentChatId,
  onOpen,
  onDelete,
}: {
  chats: TutorChatSummary[];
  currentChatId: string | null;
  onOpen: (chatId: string) => Promise<void>;
  onDelete: (chatId: string) => Promise<void>;
}) {
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [failure, setFailure] = React.useState<string | null>(null);

  const run = async (chatId: string, action: (chatId: string) => Promise<void>) => {
    setBusy(chatId);
    setFailure(null);
    try {
      await action(chatId);
      setConfirming(null);
    } catch (error) {
      setFailure(errorMessage(error, "That did not work. Try again."));
    } finally {
      setBusy(null);
    }
  };

  if (chats.length === 0) {
    return <p className="py-12 text-center text-sm text-ink-muted">Your chats will be listed here.</p>;
  }
  return (
    <>
      {failure ? (
        <p role="alert" className="mb-3 rounded-xl bg-danger-soft px-4 py-3 text-sm text-ink">
          {failure}
        </p>
      ) : null}
      <ul aria-label="Your chats" className="flex flex-col gap-2">
        {chats.map((chat) => (
          <li
            key={chat.id}
            className={cn(
              "rounded-2xl border border-border bg-surface",
              chat.id === currentChatId && "border-primary/50 bg-primary-soft",
            )}
          >
            <div className="flex items-center gap-1 pr-1.5">
              <button
                type="button"
                disabled={busy !== null}
                aria-current={chat.id === currentChatId ? "true" : undefined}
                onClick={() => void run(chat.id, onOpen)}
                className="min-h-14 min-w-0 flex-1 cursor-pointer rounded-2xl px-4 py-2.5 text-left"
              >
                <span dir="auto" className="block truncate text-sm font-medium text-ink">
                  {chat.title}
                </span>
                <span className="block text-xs text-ink-muted">{chatDay(chat.updatedAt)}</span>
              </button>
              {busy === chat.id ? (
                <Loader2 className="m-3 size-4 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete chat: ${chat.title}`}
                  aria-expanded={confirming === chat.id}
                  onClick={() => setConfirming(confirming === chat.id ? null : chat.id)}
                  className="text-ink-muted"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              )}
            </div>
            {confirming === chat.id ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5">
                <p className="text-sm text-ink">Delete this chat for good?</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                    Keep it
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy !== null}
                    onClick={() => void run(chat.id, onDelete)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
