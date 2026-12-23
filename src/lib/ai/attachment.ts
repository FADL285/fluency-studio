/** A recording, image or PDF the model reads together with the prompt. */
export interface AiAttachment {
  mimeType: string;
  base64: string;
}

/**
 * Reads an upload sent as plain base64 or as a `data:` URL, or returns null when it is empty.
 * The MIME type loses its parameters: Gemini rejects `audio/webm;codecs=opus`.
 */
export function readBase64Upload(
  raw: string | undefined,
  mimeType: string | undefined,
  defaultMimeType: string,
): AiAttachment | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  const dataUrl = /^data:([^;,]+)(?:;[^,]*)?,(.*)$/i.exec(trimmed);
  const base64 = dataUrl ? dataUrl[2].trim() : trimmed;
  if (!base64) return null;

  const declared = mimeType?.trim() || dataUrl?.[1] || defaultMimeType;
  return { base64, mimeType: declared.split(";")[0].trim().toLowerCase() || defaultMimeType };
}
