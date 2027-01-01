"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { askTutor } from "@/features/assistant/ask-tutor";
import type { TutorChat, TutorChatsResponse, TutorMessage } from "@/lib/assistant/types";
import { errorMessage, fetchJson } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import { useStudyQuery } from "@/lib/query/use-study-query";

/** The answer on its way. */
export interface PendingReply {
  questionId: string;
  stage: "sending" | "reading" | "thinking";
  thought: string;
  text: string;
}

/** The id is made here, so every question on one screen goes to one chat even when no answer came back. */
const newChat = (): TutorChat => ({ id: crypto.randomUUID(), messages: [] });

export function useTutorChat(open: boolean) {
  const queryClient = useQueryClient();
  const chatsQuery = useStudyQuery({
    queryKey: queryKeys.tutorChats(),
    queryFn: ({ signal }) =>
      fetchJson<TutorChatsResponse>("/api/assistant", {
        signal,
        fallbackMessage: "Could not load your chats.",
      }),
    enabled: open,
  });

  // Null until the learner does something: then the newest saved chat is on screen.
  const [chosen, setChosen] = React.useState<TutorChat | null>(null);
  const [blank] = React.useState(newChat);
  /** Counts what the learner chose to see, so a chat that loads late can't replace a newer choice. */
  const choice = React.useRef(0);
  const choose = (next: TutorChat) => {
    choice.current += 1;
    setChosen(next);
  };
  const [pending, setPending] = React.useState<PendingReply | null>(null);
  /** Why a question has no reply, by message id. */
  const [failures, setFailures] = React.useState<Record<string, string>>({});
  const chat = chosen ?? chatsQuery.data?.latest ?? blank;

  const refreshChats = () => queryClient.invalidateQueries({ queryKey: queryKeys.tutorChats() });

  const ask = async (question: TutorMessage) => {
    if (pending) return;
    let current: TutorChat = {
      id: chat.id,
      // A question asked again moves to the end, next to its reply.
      messages: [...chat.messages.filter((message) => message.id !== question.id), question],
    };
    const show = (next: TutorChat) => {
      current = next;
      choose(next);
    };
    show(current);
    setFailures((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== question.id)));
    setPending({ questionId: question.id, stage: "sending", thought: "", text: "" });
    const update = (change: (reply: PendingReply) => Partial<PendingReply>) =>
      setPending((reply) => (reply ? { ...reply, ...change(reply) } : reply));

    try {
      const reply = await askTutor(
        { message: question.content, messageId: question.id, chatId: chat.id },
        (event) => {
          if (event.type === "saved") {
            update(() => ({ stage: "reading" }));
          } else if (event.type === "thinking") {
            update(() => ({ stage: "thinking", thought: "", text: "" }));
          } else if (event.type === "thought") {
            update((was) => ({ thought: was.thought + event.text }));
          } else if (event.type === "text") {
            update((was) => ({ text: was.text + event.text }));
          }
        },
      );
      show({ ...current, messages: [...current.messages.filter(({ id }) => id !== reply.id), reply] });
    } catch (error) {
      setFailures((all) => ({ ...all, [question.id]: errorMessage(error, "The tutor could not answer.") }));
    } finally {
      setPending(null);
      void refreshChats();
    }
  };

  const send = (text: string) =>
    ask({ id: crypto.randomUUID(), role: "user", content: text.trim(), createdAt: new Date().toISOString() });

  const openChat = async (chatId: string) => {
    choice.current += 1;
    const mine = choice.current;
    const opened = await fetchJson<TutorChat>(`/api/assistant/${encodeURIComponent(chatId)}`, {
      fallbackMessage: "Could not open this chat.",
    });
    if (choice.current === mine) choose(opened);
  };

  const deleteChat = async (chatId: string) => {
    const response = await fetch(`/api/assistant/${encodeURIComponent(chatId)}`, { method: "DELETE" }).catch(
      () => null,
    );
    // Already gone is as good as deleted.
    if (!response?.ok && response?.status !== 404) {
      throw new Error("Could not delete this chat. Check your internet and try again.");
    }
    if (chat.id === chatId) choose(newChat());
    await refreshChats();
  };

  return {
    chat,
    chats: chatsQuery.data?.chats ?? [],
    isLoading: chosen === null && chatsQuery.isPending,
    loadError: chatsQuery.isError && !chatsQuery.data ? chatsQuery.error.message : null,
    reload: () => void chatsQuery.refetch(),
    pending,
    failures,
    send,
    askAgain: ask,
    startNewChat: () => choose(newChat()),
    openChat,
    deleteChat,
  };
}
