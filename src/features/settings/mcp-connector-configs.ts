export const webApps = [
  {
    name: "Gemini Web App", url: "https://gemini.google.com/devmode",
    steps: "On desktop, open Settings → Connected Apps → Custom apps → Add a custom app. Paste the URL and connect. Setup syncs to mobile.",
  },
  {
    name: "Claude.ai", url: "https://claude.ai/settings/connectors",
    steps: "Choose Add custom connector. Enter Fluency Studio, paste the URL, then select Add and Connect.",
  },
  {
    name: "ChatGPT", url: "https://chatgpt.com/#settings/Connectors",
    steps: "Enable Developer mode in Apps → Advanced settings. Choose Create app or Create connector, paste the URL and select OAuth.",
  },
  {
    name: "Grok", url: "https://grok.com/connectors",
    steps: "If Custom MCP is available under Connectors, add the URL and complete OAuth sign-in.",
  },
];

/** What to type in a connected app, word for word. */
export const assistantPrompts = [
  { label: "Plan my day", value: "What should I study today in Fluency Studio?" },
  { label: "Shadowing", value: "Let's do shadowing with Fluency Studio." },
  { label: "Conversation", value: "Let's practice speaking with Fluency Studio." },
  { label: "When you finish", value: "Save this practice in Fluency Studio." },
];

export function connectorConfigs(url: string, key?: string | null) {
  const name = "fluency-studio";
  const headers = { Authorization: `Bearer ${key || "<YOUR_API_KEY>"}` };
  const cursor = { url, headers };
  const vscode = { type: "http", ...cursor };
  const command = `mcp add --transport http ${name} ${url} --header "Authorization: ${headers.Authorization}"`;
  return {
    cursorLink: `cursor://anysphere.cursor-deeplink/mcp/install?name=${name}&config=${encodeURIComponent(btoa(JSON.stringify(cursor)))}`,
    cursorJson: JSON.stringify({ mcpServers: { [name]: cursor } }, null, 2),
    vscodeLink: `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name, ...vscode }))}`,
    vscodeJson: JSON.stringify({ servers: { [name]: vscode } }, null, 2),
    geminiJson: JSON.stringify({ mcpServers: { [name]: { httpUrl: url, headers } } }, null, 2),
    gemini: `gemini ${command}`,
    claude: `claude ${command}`,
    codex: `codex mcp add ${name} --url ${url}`,
  };
}
