"use client";

import * as React from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { assistantPrompts, connectorConfigs, webApps } from "./mcp-connector-configs";

export function CopyableBlock({
  label,
  value,
  copyLabel = "Copy",
}: {
  label: string;
  value: string;
  copyLabel?: string;
}) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`Copied ${label}`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
        {label}
      </span>
      <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted/60 px-3 py-2">
        <code className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-xs text-ink">
          <EnText className="font-mono">{value}</EnText>
        </code>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`${copied ? "Copied" : copyLabel}: ${label}`}
          onClick={() => void handleCopy()}
          className="min-h-11 shrink-0 gap-1"
        >
          {copied ? (
            <>
              <Check className="size-3.5 text-success" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy className="size-3.5" aria-hidden="true" />
              {copyLabel}
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

export function McpConnectorsHub({ mcpEndpoint, apiKeyForSnippets, isDemoMode }: {
  mcpEndpoint: string;
  apiKeyForSnippets?: string | null;
  isDemoMode?: boolean;
}) {
  const config = connectorConfigs(mcpEndpoint, apiKeyForSnippets);
  const keyHelp = <div className="space-y-1 rounded-xl bg-accent-soft p-3">
    <EnText as="p">{apiKeyForSnippets
      ? "These links and snippets include your key. Keep them private and out of Git."
      : "Create a personal API key above. Links and snippets replace <YOUR_API_KEY> immediately."}</EnText>
    <ArText as="p">اعمل مفتاح من فوق وهتلاقيه في الإعدادات تلقائي. خليه معاك وماتشاركوش مع حد.</ArText>
  </div>;

  return (
    <section className="min-w-0 space-y-4 rounded-2xl border border-border bg-canvas p-3 text-sm text-ink sm:p-5">
      <h3 className="font-display text-xl font-semibold">Connect an AI app</h3>
      <CopyableBlock label="Remote MCP endpoint" value={mcpEndpoint} />
      <Tabs defaultValue="web">
        <TabsList aria-label="Connection method" className="flex-wrap">
          <TabsTrigger value="web" className="px-2">Web AI Apps</TabsTrigger>
          <TabsTrigger value="desktop" className="px-2">Desktop IDEs</TabsTrigger>
          <TabsTrigger value="cli" className="px-2">CLI &amp; Agents</TabsTrigger>
        </TabsList>
        <TabsContent value="web" className="space-y-3">
          <EnText as="p" className="font-semibold text-primary">OAuth 2.1 · Recommended</EnText>
          {isDemoMode && <EnText as="p" className="rounded-xl bg-accent-soft p-3">Demo preview only. Web apps need a public HTTPS endpoint in Live Mode.</EnText>}
          <EnText as="p">Paste only the endpoint. Supported apps register automatically, then ask you to sign in and review permissions at /consent. No Bearer header needed.</EnText>
          <ArText as="p">انسخ الرابط بس، وسجّل دخولك وراجع الصلاحيات قبل ما توافق. مش محتاج تكتب مفتاح أو تضيف هيدر.</ArText>
          {webApps.map(app => (
            <div key={app.name} className="flex flex-col items-start gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center">
              <div className="flex-1 space-y-1">
                <EnText as="p" className="font-semibold">{app.name}</EnText>
                <EnText as="p" className="leading-relaxed text-ink-muted">{app.steps}</EnText>
              </div>
              <a className={buttonVariants({ variant: "soft" })} href={app.url} target="_blank" rel="noopener noreferrer">
                Open {app.name} <ExternalLink className="size-4" aria-hidden />
              </a>
            </div>
          ))}
        </TabsContent>
        <TabsContent value="desktop" className="space-y-4">
          <EnText as="p" className="font-semibold">1-click install</EnText>
          {keyHelp}
          {([
            ["Cursor", config.cursorLink, ".cursor/mcp.json", config.cursorJson],
            ["VS Code", config.vscodeLink, ".vscode/mcp.json", config.vscodeJson],
          ] as const).map(([name, link, file, value]) => (
            <div key={name} className="space-y-3">
              <a className={buttonVariants()} href={link}>Install in {name}</a>
              <CopyableBlock label={file} value={value} />
            </div>
          ))}
        </TabsContent>
        <TabsContent value="cli" className="space-y-4">
          {keyHelp}
          <CopyableBlock label="Gemini CLI" value={config.gemini} />
          <CopyableBlock label="~/.gemini/settings.json" value={config.geminiJson} />
          <CopyableBlock label="Claude Code" value={config.claude} />
          <CopyableBlock label="Codex CLI" value={config.codex} />
          <EnText as="p">For Codex Bearer auth, set FLUENCY_API_KEY privately and append <code>--bearer-token-env-var FLUENCY_API_KEY</code> to the command.</EnText>
          <EnText as="p">Using @google/genai? Connect a Streamable HTTP MCP client with the Bearer header and pass the client to <code>mcpToTool</code>.</EnText>
        </TabsContent>
      </Tabs>
      <div className="space-y-3 border-t border-border pt-4">
        <h4 className="font-display text-lg font-semibold">What to say once it&apos;s connected</h4>
        <ArText as="p">انسخ الجملة وابعتها كتابة. في الـ <EnText>Shadowing</EnText> والمحادثة، افتح الـ <EnText>voice</EnText> بعدها في نفس الشات، ولما تخلص ارجع واكتب جملة الحفظ.</ArText>
        <div className="grid gap-3 lg:grid-cols-2">
          {assistantPrompts.map(({ label, value }) => <CopyableBlock key={label} label={label} value={value} />)}
        </div>
      </div>
    </section>
  );
}
