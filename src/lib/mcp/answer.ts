/** The two kinds of answer an MCP tool gives: data as JSON, or an error the assistant can act on. */
export const ok = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
});

export const fail = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
