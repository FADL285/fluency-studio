export interface SuggestedWord {
  term: string;
  meaningAr: string;
  exampleEn: string;
}

export interface TutorMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  suggestedVocab?: SuggestedWord[];
  citations?: string[];
  createdAt: string;
}

export interface TutorChatSummary {
  id: string;
  /** The first question of the chat. */
  title: string;
  updatedAt: string;
}

export interface TutorChat {
  id: string;
  messages: TutorMessage[];
}

/** What `GET /api/assistant` answers: every chat, and the newest one with its messages. */
export interface TutorChatsResponse {
  chats: TutorChatSummary[];
  latest: TutorChat | null;
}

/**
 * One line of the streamed answer of `POST /api/assistant`. It ends with `done` or `error`; a
 * stream that ends without either was cut off.
 */
export type TutorEvent =
  /** The question is saved, in this chat. */
  | { type: "saved"; chatId: string }
  /** A model starts answering. Anything shown from an earlier model is void. */
  | { type: "thinking" }
  /** A piece of the model's summary of its own thinking. */
  | { type: "thought"; text: string }
  /** The next piece of the reply. */
  | { type: "text"; text: string }
  | { type: "done"; reply: TutorMessage }
  /** No reply was saved. `message` says why, for the learner. */
  | { type: "error"; message: string };
