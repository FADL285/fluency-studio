import { expect, type Page } from "@playwright/test";

/** Calls an MCP tool as the demo learner, the way an assistant adds lessons and conversations. */
export async function callTool(page: Page, name: string, args: unknown) {
  const response = await page.request.post("/api/mcp", {
    headers: { "x-demo-mcp": "1", accept: "application/json, text/event-stream" },
    data: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
  });
  const body = await response.json();
  expect(body.result?.isError, JSON.stringify(body)).toBeFalsy();
  return JSON.parse(body.result.content[0].text);
}
