"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { askTutor } from "@/features/assistant/ask-tutor";
import type { TutorChat, TutorChatsResponse, TutorMessage } from "@/lib/assistant/types";
import { errorMessage, fetchJson } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import { useStudyQuery } from "@/lib/query/use-study-query";

/** The chat on screen. `id` is null until the first question of a new chat is saved. */
interface OpenChat {
  id: string | null;
  messages: TutorMessage[];
}

/** The answer on its way. */
export interface PendingReply {
  questionId: string;
  stage: "sending" | "reading" | "thinking";
  thought: string;
  text: string;
}

const NEW_CHAT: OpenChat = { id: null, messages: [] };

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
  const [chosen, setChosen] = React.useState<OpenChat | null>(null);
  const [pending, setPending] = React.useState<PendingReply | null>(null);
  /** Why a question has no reply, by message id. */
  const [failures, setFailures] = React.useState<Record<string, string>>({});
  const chat = chosen ?? chatsQuery.data?.latest ?? NEW_CHAT;

  const refreshChats = () => queryClient.invalidateQueries({ queryKey: queryKeys.tutorChats() });

  const ask = async (question: TutorMessage) => {
    if (pending) return;
    let current: OpenChat = {
      id: chat.id,
      // A question asked again moves to the end, next to its reply.
      messages: [...chat.messages.filter((message) => message.id !== question.id), question],
    };
    const show = (next: OpenChat) => {
      current = next;
      setChosen(next);
    };
    show(current);
    setFailures((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== question.id)));
    setPending({ questionId: question.id, stage: "sending", thought: "", text: "" });
    const update = (change: (reply: PendingReply) => Partial<PendingReply>) =>
      setPending((reply) => (reply ? { ...reply, ...change(reply) } : reply));

    try {
      const reply = await askTutor(
        { message: question.content, messageId: question.id, chatId: chat.id ?? undefined },
        (event) => {
          if (event.type === "saved") {
            show({ ...current, id: event.chatId });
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
      show({ ...current, messages: [...current.messages, reply] });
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
    setChosen(
      await fetchJson<TutorChat>(`/api/assistant/${encodeURIComponent(chatId)}`, {
        fallbackMessage: "Could not open this chat.",
      }),
    );
  };

  const deleteChat = async (chatId: string) => {
    const response = await fetch(`/api/assistant/${encodeURIComponent(chatId)}`, { method: "DELETE" }).catch(
      () => null,
    );
    // Already gone is as good as deleted.
    if (!response?.ok && response?.status !== 404) {
      throw new Error("Could not delete this chat. Check your internet and try again.");
    }
    if (chat.id === chatId) setChosen(NEW_CHAT);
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
    startNewChat: () => setChosen(NEW_CHAT),
    openChat,
    deleteChat,
  };
}
