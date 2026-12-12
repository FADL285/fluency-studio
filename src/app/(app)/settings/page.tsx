"use client";

import * as React from "react";
import {
  Check,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useStudioSession } from "@/components/layout/app-shell";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type {
  AccentPreference,
  IeltsTrack,
  UserProfileDto,
} from "@/lib/types/domain";
import { cn } from "@/lib/utils";

interface ApiKeySummary {
  id: string;
  name: string;
  start: string;
  enabled: boolean;
  createdAt: string;
  key?: string;
}

function CopyableBlock({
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
        <code className="min-w-0 flex-1 truncate font-mono text-xs text-ink">
          {value}
        </code>
        <Button
          type="button"
          variant="outline"
          size="sm"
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

export default function SettingsPage() {
  const { profile, refreshSession } = useStudioSession();
  const [isOwner, setIsOwner] = React.useState(false);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  const [loading, setLoading] = React.useState(true);
  const [savingPrefs, setSavingPrefs] = React.useState(false);

  const [preferredAccent, setPreferredAccent] =
    React.useState<AccentPreference>("US");
  const [ieltsTrack, setIeltsTrack] = React.useState<IeltsTrack>("general");
  const [dailyGoalMinutes, setDailyGoalMinutes] = React.useState<number>(30);
  const [targetIeltsBand, setTargetIeltsBand] = React.useState<number>(8.0);
  const [isDemoMode, setIsDemoMode] = React.useState(false);

  const [apiKeys, setApiKeys] = React.useState<ApiKeySummary[]>([]);
  const [newKeyName, setNewKeyName] = React.useState("Gemini App MCP");
  const [creatingKey, setCreatingKey] = React.useState(false);
  const [newlyCreatedToken, setNewlyCreatedToken] = React.useState<string | null>(
    null,
  );

  const origin = React.useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "https://your-fluency-studio.app",
  );

  const dailyGoalId = React.useId();
  const targetBandId = React.useId();
  const keyNameId = React.useId();

  React.useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/profile", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error("Failed to load profile");
        }
        return (await response.json()) as {
          profile: UserProfileDto;
          apiKeys: ApiKeySummary[];
        };
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setIsOwner(data.profile.isOwner === true);
        setPreferredAccent(data.profile.preferredAccent);
        setIeltsTrack(data.profile.ieltsTrack);
        setDailyGoalMinutes(data.profile.dailyGoalMinutes);
        setTargetIeltsBand(data.profile.targetIeltsBand);
        setIsDemoMode(data.profile.isDemoMode);
        setApiKeys(data.apiKeys ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setLoadFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  const handleSavePreferences = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setSavingPrefs(true);
    try {
      const response = await fetch("/api/profile", {
        signal: AbortSignal.timeout(15_000),
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferredAccent,
          ieltsTrack,
          dailyGoalMinutes: Number(dailyGoalMinutes),
          targetIeltsBand: Number(targetIeltsBand),
        }),
      });

      if (!response.ok) {
        const err = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        toast.error(err?.error || "Could not save preferences.");
        return;
      }

      toast.success("Learning preferences saved!");
      void refreshSession();
    } catch {
      toast.error("Network error while saving preferences.");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleCreateApiKey = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    const trimmed = newKeyName.trim() || "Gemini App MCP";
    setCreatingKey(true);
    try {
      const response = await fetch("/api/profile", {
        signal: AbortSignal.timeout(15_000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_api_key", name: trimmed }),
      });

      if (!response.ok) {
        const err = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        toast.error(err?.error || "Could not create API key.");
        return;
      }

      const data = (await response.json()) as { apiKey: ApiKeySummary };
      if (data.apiKey.key) {
        setNewlyCreatedToken(data.apiKey.key);
      }
      setApiKeys((prev) => [data.apiKey, ...prev]);
      toast.success("Personal API key created — copy it now!");
    } catch {
      toast.error("Could not confirm key creation. Refresh and check your keys before trying again.");
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    try {
      const response = await fetch("/api/profile", {
        signal: AbortSignal.timeout(15_000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke_api_key", id }),
      });
      if (!response.ok) {
        toast.error("Could not revoke API key.");
        return;
      }
      setApiKeys((prev) => prev.filter((k) => k.id !== id));
      toast.success("API key revoked.");
    } catch {
      toast.error("Network error while revoking API key.");
    }
  };

  if (loadFailed) {
    return (
      <Card className="mx-auto max-w-md p-5 space-y-3">
        <p role="alert">Could not load settings. Check your connection and try again.</p>
        <Button variant="outline" onClick={() => {
          setLoadFailed(false);
          setAttempt((current) => current + 1);
        }}>
          Retry
        </Button>
      </Card>
    );
  }

  const mcpEndpoint = `${origin}/api/mcp`;
  const captureEndpoint = `${origin}/api/capture`;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="space-y-1.5 border-b border-border pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="primary">Studio Preferences &amp; Integrations</Badge>
          {isDemoMode ? <Badge variant="accent">Local Demo Mode</Badge> : null}
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
          Settings, Gemini MCP &amp; Exports
        </h1>
        <p className="text-sm text-ink-muted leading-relaxed">
          Configure your accent &amp; IELTS goals, connect the official Gemini
          App Remote MCP server, and export your entire vault at any time.
        </p>
      </header>

      {isOwner && profile?.isOwner !== false && <AccessPanel />}

      {/* 1. Learning Preferences */}
      <Card>
        <CardHeader>
          <CardTitle>Learning Preferences</CardTitle>
          <CardDescription>
            Tailors Edge-TTS pronunciation accent, daily study rhythm, and IELTS
            Band targets.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="space-y-3">
              <div className="h-11 w-full rounded-xl bg-surface-muted motion-safe:animate-pulse" />
              <div className="h-11 w-full rounded-xl bg-surface-muted motion-safe:animate-pulse" />
            </div>
          ) : (
            <form onSubmit={handleSavePreferences} className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-ink">
                    Preferred Accent (TTS &amp; Coaching)
                  </legend>
                  <div className="grid grid-cols-2 gap-2">
                    {(["US", "UK"] as const).map((accent) => (
                      <button
                        key={accent}
                        type="button"
                        aria-pressed={preferredAccent === accent}
                        onClick={() => setPreferredAccent(accent)}
                        className={cn(
                          "min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-sm font-semibold transition-colors",
                          preferredAccent === accent
                            ? "border-primary bg-primary-soft text-primary"
                            : "border-border bg-surface-muted text-ink-muted hover:border-border-strong hover:text-ink",
                        )}
                      >
                        {accent === "US" ? "American (US)" : "British (UK)"}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-ink">
                    IELTS Track
                  </legend>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { value: "general", label: "General" },
                        { value: "academic", label: "Academic" },
                      ] as const
                    ).map((track) => (
                      <button
                        key={track.value}
                        type="button"
                        aria-pressed={ieltsTrack === track.value}
                        onClick={() => setIeltsTrack(track.value)}
                        className={cn(
                          "min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-sm font-semibold transition-colors",
                          ieltsTrack === track.value
                            ? "border-primary bg-primary-soft text-primary"
                            : "border-border bg-surface-muted text-ink-muted hover:border-border-strong hover:text-ink",
                        )}
                      >
                        {track.label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor={dailyGoalId}
                    className="text-sm font-medium text-ink"
                  >
                    Daily Goal (minutes)
                  </label>
                  <Input
                    id={dailyGoalId}
                    type="number"
                    min={5}
                    max={300}
                    step={5}
                    value={dailyGoalMinutes}
                    onChange={(e) =>
                      setDailyGoalMinutes(Number(e.target.value) || 20)
                    }
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor={targetBandId}
                    className="text-sm font-medium text-ink"
                  >
                    Target IELTS Band (4.0 – 9.0)
                  </label>
                  <Input
                    id={targetBandId}
                    type="number"
                    min={4}
                    max={9}
                    step={0.5}
                    value={targetIeltsBand}
                    onChange={(e) =>
                      setTargetIeltsBand(Number(e.target.value) || 8.0)
                    }
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={savingPrefs} className="gap-2">
                  {savingPrefs ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      Saving…
                    </>
                  ) : (
                    <>
                      <Save className="size-4" aria-hidden="true" />
                      Save Preferences
                    </>
                  )}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* 2. Personal API Key & Official Gemini App Remote MCP Integration */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="primary" className="gap-1">
              <Sparkles className="size-3" aria-hidden="true" />
              Official Remote MCP Server
            </Badge>
            <Badge variant="mono">Streamable HTTP</Badge>
          </div>
          <CardTitle className="pt-1">
            Personal API Keys &amp; Gemini App Connection
          </CardTitle>
          <CardDescription>
            Connect Fluency Studio directly to the Gemini App so Gemini can save
            words, log grammar mistakes, search your notes, and inspect your
            weaknesses automatically.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          <CopyableBlock label="Remote MCP Endpoint URL" value={mcpEndpoint} />

          {isDemoMode ? (
            <div className="rounded-2xl border border-accent/30 bg-accent-soft/50 p-4 space-y-2">
              <p className="text-xs font-semibold text-accent-ink">
                Demo Mode Default API Key
              </p>
              <CopyableBlock
                label="Demo Bearer Token"
                value="fs_demo_local_key_2026"
              />
            </div>
          ) : null}

          {/* Create API Key Form */}
          <form
            onSubmit={handleCreateApiKey}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex flex-1 flex-col gap-1.5">
              <label htmlFor={keyNameId} className="text-sm font-medium text-ink">
                Create a new personal API key
              </label>
              <Input
                id={keyNameId}
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="e.g. Gemini App Custom App, Android Shortcut"
              />
            </div>
            <Button type="submit" disabled={creatingKey} className="gap-2 shrink-0">
              {creatingKey ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="size-4" aria-hidden="true" />
              )}
              Create API Key
            </Button>
          </form>

          {newlyCreatedToken ? (
            <div className="rounded-2xl border border-success/40 bg-success-soft/55 p-4 space-y-2">
              <p className="text-xs font-semibold text-success">
                New API key created — save it somewhere safe (shown once):
              </p>
              <CopyableBlock label="Personal API Key" value={newlyCreatedToken} />
            </div>
          ) : null}

          {/* Existing API Keys */}
          {apiKeys.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Active API Keys ({apiKeys.length})
              </h3>
              <ul className="space-y-2">
                {apiKeys.map((k) => (
                  <li
                    key={k.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <KeyRound className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {k.name}
                        </p>
                        <p className="font-mono text-xs text-ink-muted">
                          {k.start}•••• · Created{" "}
                          {new Date(k.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleRevokeKey(k.id)}
                      className="text-danger hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Revoke
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Gemini App Setup Guide */}
          <div className="rounded-2xl border border-border bg-canvas p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-ink">
                Connect to Official Gemini App (Custom Apps / MCP)
              </h3>
              <ArText as="p" className="text-xs text-ink-muted">
                وصّل تطبيق Gemini مباشرة بحسابك عشان أي كلمة أو غلطة تسأل عنها تتخزن أوتوماتيك في الفلاش كاردز.
              </ArText>
            </div>

            <ol className="list-decimal space-y-2 pl-5 text-sm text-ink leading-relaxed">
              <li>
                Open{" "}
                <EnText className="font-semibold">
                  Gemini App → Settings → Connected Apps → Custom Apps
                </EnText>{" "}
                (or test directly in{" "}
                <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs">
                  gemini.google.com/devmode
                </code>
                ).
              </li>
              <li>
                Add a new Remote MCP server using endpoint{" "}
                <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs">
                  {mcpEndpoint}
                </code>
                .
              </li>
              <li>
                Under Authentication / Headers, pass{" "}
                <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs">
                  Authorization: Bearer &lt;YOUR_API_KEY&gt;
                </code>{" "}
                (or <code className="font-mono text-xs">x-api-key</code>).
              </li>
              <li>
                Available MCP tools:{" "}
                <code className="font-mono text-xs">save_vocabulary_item</code>,{" "}
                <code className="font-mono text-xs">log_grammar_mistake</code>,{" "}
                <code className="font-mono text-xs">search_study_notes</code>,{" "}
                <code className="font-mono text-xs">get_weaknesses</code>.
              </li>
            </ol>
          </div>

          {/* Android PWA Share Sheet & HTTP Shortcuts Guide */}
          <div className="rounded-2xl border border-border bg-canvas p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Smartphone className="size-4 text-primary" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-ink">
                Android PWA Share Sheet &amp; HTTP Shortcuts
              </h3>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-muted leading-relaxed">
              <li>
                <strong className="text-ink">PWA Share Target:</strong> Install
                Fluency Studio from Chrome (&ldquo;Add to Home Screen&rdquo;).
                Sharing any text or URL from YouTube, Chrome, or podcasts opens{" "}
                <code className="font-mono text-xs text-ink">/capture</code>{" "}
                pre-filled automatically.
              </li>
              <li>
                <strong className="text-ink">HTTP Shortcuts / iOS Shortcuts:</strong>{" "}
                Send a <code className="font-mono text-xs text-ink">POST</code>{" "}
                request to{" "}
                <code className="font-mono text-xs text-ink">
                  {captureEndpoint}
                </code>{" "}
                with header{" "}
                <code className="font-mono text-xs text-ink">
                  Authorization: Bearer &lt;YOUR_API_KEY&gt;
                </code>{" "}
                and JSON body{" "}
                <code className="font-mono text-xs text-ink">
                  {`{"text":"...","sourceType":"capture"}`}
                </code>
                .
              </li>
            </ul>
          </div>
        </CardContent>
      </Card>

      {/* 3. 1-Click Data Export */}
      <Card>
        <CardHeader>
          <CardTitle>1-Click Vault Data Export</CardTitle>
          <CardDescription>
            Zero lock-in: download your vocabulary items, source contexts, and
            grammar notes anytime.
          </CardDescription>
        </CardHeader>

        <CardContent className="grid gap-3 sm:grid-cols-3">
          <a
            href="/api/export?format=json"
            download
            className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-border-strong bg-surface p-4 transition-colors hover:border-primary/40 hover:bg-primary-soft/30"
          >
            <div className="flex items-center gap-3">
              <FileJson className="size-5 text-primary" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-ink">JSON Backup</p>
                <p className="text-xs text-ink-muted">Full vocab &amp; grammar</p>
              </div>
            </div>
            <Download className="size-4 text-ink-muted" aria-hidden="true" />
          </a>

          <a
            href="/api/export?format=csv"
            download
            className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-border-strong bg-surface p-4 transition-colors hover:border-primary/40 hover:bg-primary-soft/30"
          >
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="size-5 text-primary" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-ink">CSV Spreadsheet</p>
                <p className="text-xs text-ink-muted">RFC-4180 Excel/Sheets</p>
              </div>
            </div>
            <Download className="size-4 text-ink-muted" aria-hidden="true" />
          </a>

          <a
            href="/api/export?format=anki"
            download
            className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-border-strong bg-surface p-4 transition-colors hover:border-primary/40 hover:bg-primary-soft/30"
          >
            <div className="flex items-center gap-3">
              <Layers className="size-5 text-primary" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-ink">Anki Deck (.tsv)</p>
                <p className="text-xs text-ink-muted">Front / Back / Tags</p>
              </div>
            </div>
            <Download className="size-4 text-ink-muted" aria-hidden="true" />
          </a>
        </CardContent>
      </Card>
    </div>
  );
}

interface AccessData {
  invitations: {
    id: string;
    email: string;
    note: string | null;
    expiresAt: string;
    status: "pending" | "accepted" | "revoked";
  }[];
  members: {
    id: string;
    name: string;
    email: string;
    isOwner: boolean;
    accessStatus: "active" | "revoked";
  }[];
}

function PersonalLabel({ text }: { text: string }) {
  return /\p{Script=Arabic}/u.test(text) ? <ArText>{text}</ArText> : <EnText>{text}</EnText>;
}

function AccessPanel() {
  const [data, setData] = React.useState<AccessData | null>(null);
  const [link, setLink] = React.useState<{ id: string; url: string } | null>(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [denied, setDenied] = React.useState(false);

  const load = React.useCallback((signal?: AbortSignal) => {
    const timeout = AbortSignal.timeout(15_000);
    return fetch("/api/admin/invitations", {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: "no-store",
    })
      .then((response) => {
        if (response.status === 401 || response.status === 403) {
          if (!signal?.aborted) setDenied(true);
        }
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((rows: AccessData) => {
        if (signal?.aborted) return;
        const now = Date.now();
        setData({
          ...rows,
          invitations: rows.invitations.filter(
            (row) => row.status === "pending" && Date.parse(row.expiresAt) > now,
          ),
        });
        setError("");
      })
      .catch(() => {
        if (signal?.aborted) return;
        setData(null);
        setError("Could not load workspace access. Please retry.");
      });
  }, []);

  React.useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function change(path: string, method: "POST" | "PATCH" | "DELETE", body?: object) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/" + path, {
        signal: AbortSignal.timeout(15_000),
        method,
        ...(body !== undefined && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      });
      if (response.status === 401 || response.status === 403) {
        setDenied(true);
        return;
      }
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setError(result?.error || "Could not update access. Please retry.");
        return;
      }
      if (method === "POST") {
        const { invitation, inviteUrl } = await response.json();
        setLink({ id: invitation.id, url: inviteUrl });
      } else if (method === "DELETE" && path === "invitations/" + link?.id) {
        setLink(null);
      }
      toast.success(method === "POST" ? "Invitation created" : "Workspace access updated");
      await load();
      return true;
    } catch {
      setData(null);
      setError("Could not confirm the change. Retry loading access before making another change.");
    } finally {
      setBusy(false);
    }
  }

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const created = await change("invitations", "POST", {
      email: fields.get("email"),
      note: fields.get("note") || undefined,
      expiresInDays: Number(fields.get("days")),
    });
    if (created) form.reset();
  }

  if (denied) return null;
  const pending = data?.invitations;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Access &amp; Invitations (Owner)</CardTitle>
        <CardDescription>
          Each link works once for the specified email. Sending a new link replaces the previous one.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        <form onSubmit={invite} className="grid items-end gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 font-medium">
            Friend or family email
            <Input type="email" name="email" required maxLength={255} autoComplete="off" spellCheck={false} />
          </label>
          <label className="space-y-1.5 font-medium">
            Label (optional)
            <Input name="note" placeholder="Brother, friend…" dir="auto" maxLength={120} autoComplete="off" />
          </label>
          <label className="space-y-1.5 font-medium">
            Expires after
            <select className="block min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3" name="days">
              <option value="7">7 days</option>
              <option value="30">30 days</option>
            </select>
          </label>
          <Button type="submit" disabled={busy || !data}>
            <Plus className="size-4" aria-hidden="true" />
            Create invitation
          </Button>
        </form>
        {link && (
          <div className="rounded-xl border border-primary/25 bg-primary-soft p-3">
            <CopyableBlock key={link.id} label="One-time invite link" value={link.url} copyLabel="Copy Link" />
            <p className="mt-2 text-xs text-ink-muted">Save this link now — it appears only once.</p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-danger">
            {error} {!data && (
              <Button variant="outline" onClick={() => {
                setError("");
                void load();
              }}>
                Retry
              </Button>
            )}
          </p>
        )}
        {!data && !error && <p role="status">Loading access…</p>}
        {data && (
          <>
            <section className="space-y-3">
              <h3 className="font-display text-base font-semibold">Pending Invitations</h3>
              {!pending?.length && <p className="text-ink-muted">No pending invitations.</p>}
              {pending?.map((row) => (
                <div key={row.id} className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
                  <div className="min-w-0 flex-auto wrap-anywhere">
                    <EnText as="p" className="font-medium">{row.email}</EnText>
                    <p className="text-ink-muted">
                      {row.note && <><PersonalLabel text={row.note} /> · </>}
                      Expires {new Date(row.expiresAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge variant="accent">Pending</Badge>
                  <Button variant="outline" disabled={busy} onClick={() => void change("invitations/" + row.id, "DELETE")}>
                    Revoke
                  </Button>
                </div>
              ))}
            </section>
            <section className="space-y-3">
              <h3 className="font-display text-base font-semibold">Workspace Members</h3>
              {data.members.map((member) => {
                const active = member.accessStatus === "active";
                return (
                  <div key={member.id} className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
                    <div className="min-w-0 flex-auto wrap-anywhere">
                      <PersonalLabel text={member.name} />
                      <EnText as="p" className="text-ink-muted">{member.email}</EnText>
                    </div>
                    <Badge variant={active ? "success" : "danger"}>{active ? "Active" : "Suspended"}</Badge>
                    {member.isOwner ? <Badge variant="primary">Owner</Badge> : (
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => void change("users/" + member.id, "PATCH", {
                          accessStatus: active ? "revoked" : "active",
                        })}
                      >
                        {active ? "Suspend" : "Restore"}
                      </Button>
                    )}
                  </div>
                );
              })}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
