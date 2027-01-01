"use client";

import * as React from "react";
import { ArrowLeft, Bot, History, Loader2, Send, SquarePen } from "lucide-react";
import { TutorHistory } from "@/features/assistant/tutor-history";
import { Question, Reply, ReplyInProgress } from "@/features/assistant/tutor-message";
import { useKeyboardSpace } from "@/features/assistant/use-keyboard-space";
import { useTutorChat } from "@/features/assistant/use-tutor-chat";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Textarea } from "@/components/ui/textarea";

const STARTER_PROMPTS = [
  "How do I use this app well?",
  "Why do I keep mixing up tenses?",
  "Quiz me on words I struggled with",
  "How do I raise IELTS Writing to 8.0?",
] as const;

const MAX_QUESTION_LENGTH = 3000;
/** Closer to the end than this, the chat keeps following the reply. */
const NEAR_END_PX = 80;

export interface TutorDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TutorDrawer({ open, onOpenChange }: TutorDrawerProps) {
  const tutor = useTutorChat(open);
  const { chat, pending, failures } = tutor;
  const [view, setView] = React.useState<"chat" | "history">("chat");
  const [draft, setDraft] = React.useState("");
  const keyboardSpace = useKeyboardSpace();

  const scroller = React.useRef<HTMLDivElement>(null);
  const following = React.useRef(true);
  const wasAnswering = React.useRef(false);
  React.useEffect(() => {
    const box = scroller.current;
    const justAnswered = wasAnswering.current && !pending && chat.messages.at(-1)?.role === "assistant";
    wasAnswering.current = pending !== null;
    // The words under a finished reply must not push what the learner is reading off the screen.
    if (justAnswered) {
      following.current = false;
      return;
    }
    if (view === "chat" && box && following.current) box.scrollTop = box.scrollHeight;
  }, [open, view, chat.messages, pending, failures, keyboardSpace]);

  const canSend = !pending && !tutor.isLoading;
  const send = (text: string) => {
    if (!canSend || !text.trim()) return;
    following.current = true;
    void tutor.send(text);
    setDraft("");
    // On a phone the keyboard would cover the reply.
    if (window.matchMedia("(pointer: coarse)").matches) (document.activeElement as HTMLElement | null)?.blur();
  };

  const inHistory = view === "history";
  return (
    <Drawer open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <DrawerContent
        className="max-w-3xl"
        style={{
          bottom: keyboardSpace,
          height: keyboardSpace > 0 ? `calc(100dvh - ${keyboardSpace}px - 1rem)` : "88dvh",
        }}
      >
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
            <div className="flex items-center gap-2">
              {inHistory ? (
                <Button variant="ghost" size="icon" aria-label="Back to the chat" onClick={() => setView("chat")}>
                  <ArrowLeft className="size-5" aria-hidden="true" />
                </Button>
              ) : (
                <Bot className="size-5 text-primary" aria-hidden="true" />
              )}
              <DrawerTitle className="text-lg">{inHistory ? "Your chats" : "AI Tutor"}</DrawerTitle>
            </div>
            <DrawerDescription className="sr-only">
              Ask about your words, mistakes and study plan.
            </DrawerDescription>
            <div className="flex items-center gap-1">
              {inHistory ? null : (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending !== null}
                  onClick={() => setView("history")}
                >
                  <History className="size-4" aria-hidden="true" />
                  History
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                disabled={pending !== null}
                onClick={() => {
                  tutor.startNewChat();
                  setView("chat");
                }}
              >
                <SquarePen className="size-4" aria-hidden="true" />
                New chat
              </Button>
            </div>
          </div>

          <div
            ref={scroller}
            onScroll={(event) => {
              const box = event.currentTarget;
              following.current = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_END_PX;
            }}
            className="-mx-5 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:-mx-6 sm:px-6"
          >
            {inHistory ? (
              <TutorHistory
                chats={tutor.chats}
                currentChatId={chat.id}
                onOpen={async (chatId) => {
                  await tutor.openChat(chatId);
                  following.current = true;
                  setView("chat");
                }}
                onDelete={tutor.deleteChat}
              />
            ) : tutor.isLoading ? (
              <p role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-ink-muted">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Loading your chat…
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                {tutor.loadError && chat.messages.length === 0 ? (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-danger-soft px-4 py-3">
                    <p className="text-sm text-ink">Your earlier chats did not load. {tutor.loadError}</p>
                    <Button size="sm" variant="secondary" onClick={tutor.reload}>
                      Load again
                    </Button>
                  </div>
                ) : null}

                {chat.messages.length === 0 ? (
                  <div className="flex flex-col gap-2 py-4">
                    <p className="pb-2 text-sm text-ink-muted">
                      Ask in Arabic or English. The tutor knows your saved words and your mistakes.
                    </p>
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => send(prompt)}
                        className="min-h-11 cursor-pointer rounded-xl border border-border-strong bg-surface-muted/60 px-4 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:border-primary/40 hover:bg-primary-soft"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                ) : null}

                {chat.messages.map((message, index) => {
                  if (message.role === "assistant") return <Reply key={message.id} message={message} />;
                  const unanswered =
                    chat.messages[index + 1]?.role !== "assistant" && pending?.questionId !== message.id;
                  return (
                    <Question
                      key={message.id}
                      message={message}
                      failure={unanswered ? (failures[message.id] ?? "This question has no reply yet.") : null}
                      onAskAgain={
                        pending
                          ? undefined
                          : () => {
                              following.current = true;
                              void tutor.askAgain(message);
                            }
                      }
                    />
                  );
                })}
                {pending ? <ReplyInProgress reply={pending} /> : null}
              </div>
            )}
          </div>

          {inHistory ? null : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                send(draft);
              }}
              className="flex items-end gap-2 border-t border-border pt-3"
            >
              <Textarea
                rows={1}
                value={draft}
                maxLength={MAX_QUESTION_LENGTH}
                dir="auto"
                enterKeyHint="send"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  send(draft);
                }}
                placeholder="Ask your tutor…"
                aria-label="Ask your personal AI tutor"
                className="field-sizing-content max-h-32 min-h-11 flex-1 resize-none"
              />
              <Button
                type="submit"
                disabled={!canSend || !draft.trim()}
                aria-label="Send message to AI Tutor"
                className="shrink-0"
              >
                {pending ? (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
              </Button>
            </form>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
