import { expect, it } from "vitest";
import { connectorConfigs, webApps } from "@/features/settings/mcp-connector-configs";

it("builds matching desktop links and files and substitutes fresh keys", () => {
  const url = "https://studio.example/api/mcp";
  expect(connectorConfigs(url).cursorJson).toContain("<YOUR_API_KEY>");
  const config = connectorConfigs(url, "fs_live_test");
  const headers = { Authorization: "Bearer fs_live_test" };
  const cursor = new URL(config.cursorLink);
  expect(cursor.searchParams.get("name")).toBe("fluency-studio");
  expect(JSON.parse(atob(cursor.searchParams.get("config")!))).toEqual({url, headers});
  expect(JSON.parse(config.cursorJson).mcpServers["fluency-studio"]).toEqual({url, headers});
  expect(JSON.parse(decodeURIComponent(config.vscodeLink.split("?")[1]))).toEqual({
    name: "fluency-studio", type: "http", url, headers,
  });
  expect(JSON.parse(config.vscodeJson).servers["fluency-studio"]).toEqual({type:"http", url, headers});
  expect(JSON.parse(config.geminiJson).mcpServers["fluency-studio"]).toEqual({httpUrl:url, headers});
  for (const name of ["gemini", "claude"] as const) {
    expect(config[name]).toBe(`${name} mcp add --transport http fluency-studio ${url} --header "Authorization: Bearer fs_live_test"`);
  }
  expect(config.codex).toBe(`codex mcp add fluency-studio --url ${url}`);
  expect(webApps.map(app => app.url)).toEqual([
    "https://gemini.google.com/devmode", "https://claude.ai/settings/connectors",
    "https://chatgpt.com/#settings/Connectors", "https://grok.com/connectors",
  ]);
});
