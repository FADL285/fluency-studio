import { z } from "zod";

/** `content` comes first: it is shown while the model still writes the rest. */
export const tutorReplyShape = z.object({
  content: z.string().trim().min(1),
  citations: z.array(z.string().trim().min(1)).default([]),
  suggestedVocab: z
    .array(
      z.object({
        term: z.string().trim().min(1),
        meaningAr: z.string().trim().min(1),
        exampleEn: z.string().trim().min(1),
      }),
    )
    .default([]),
});

export type TutorReply = z.infer<typeof tutorReplyShape>;

/** The part of `content` in an answer that is still being written. Empty until it starts. */
export function readPartialContent(json: string): string {
  const start = /"content"\s*:\s*"/.exec(json);
  if (!start) return "";
  const from = start.index + start[0].length;
  let end = from;
  while (end < json.length && json[end] !== '"') {
    if (json[end] !== "\\") {
      end += 1;
      continue;
    }
    const escapeLength = json[end + 1] === "u" ? 6 : 2;
    // The rest of this escape has not arrived yet.
    if (end + escapeLength > json.length) break;
    end += escapeLength;
  }
  try {
    return (JSON.parse(`"${json.slice(from, end)}"`) as string).trimStart();
  } catch {
    return "";
  }
}
