"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  Sparkles,
  Sun,
} from "lucide-react";
import { ArText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { signIn } from "@/lib/auth/client";

import type { authMode } from "@/lib/auth/mode";

function returnPath() {
  const next = new URLSearchParams(window.location.search).get("next");
  if (!next?.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  const url = new URL(next, window.location.origin);
  return url.origin === window.location.origin && !url.pathname.startsWith("//")
    ? url.pathname + url.search : "/";
}

const emptySubscribe = () => () => {};

export default function LoginClient({
  isDemoMode, inviteOnlyMode, googleEnabled,
}: ReturnType<typeof authMode>) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [googleLoading, setGoogleLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const emailId = React.useId();
  const passwordId = React.useId();
  const errorId = React.useId();

  const nextDestination = React.useSyncExternalStore(
    emptySubscribe,
    returnPath,
    () => "/",
  );
  const signupHref = nextDestination !== "/"
    ? `/signup?next=${encodeURIComponent(nextDestination)}`
    : "/signup";

  const isDark = mounted && resolvedTheme === "dark";

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage("Please enter both your email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await signIn.email({
        email: trimmedEmail,
        password,
      });

      if (result.error) {
        const msg =
          result.error.message ||
          "Could not sign in. Check your email and password.";
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      toast.success("Welcome back to Fluency Studio!");
      if (result.data?.redirect && result.data.url) {
        window.location.assign(result.data.url);
        return;
      }
      router.push(returnPath());
      router.refresh();
    } catch {
      const msg =
        "Could not reach the sign-in service. Please try again.";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setGoogleLoading(true);
    try {
      const result = await signIn.social({
        provider: "google",
        callbackURL: returnPath(),
      });
      if (result?.error) {
        const msg =
          result.error.message ||
          "Google OAuth is not configured on this instance.";
        setErrorMessage(msg);
        toast.error(msg);
        setGoogleLoading(false);
      }
    } catch {
      const msg =
        "Could not sign in with Google. Try again or use email.";
      setErrorMessage(msg);
      toast.error(msg);
      setGoogleLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col justify-center px-4 py-10 sm:px-6">
      <div className="absolute top-4 right-4">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          onClick={() => setTheme(isDark ? "light" : "dark")}
        >
          {mounted && isDark ? (
            <Sun className="size-5" aria-hidden="true" />
          ) : (
            <Moon className="size-5" aria-hidden="true" />
          )}
        </Button>
      </div>

      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-2xl px-2 py-1 text-ink transition-colors hover:text-primary"
          >
            <span
              aria-hidden="true"
              className="flex size-10 items-center justify-center rounded-xl border border-primary/25 bg-primary-soft text-primary"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-5"
                aria-hidden="true"
              >
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
                <path d="M8 7h8" />
                <path d="M8 11h5" />
              </svg>
            </span>
            <span className="font-display text-2xl font-bold tracking-tight">
              Fluency Studio
            </span>
          </Link>
          <ArText as="p" className="text-sm text-ink-muted">
            استوديو إتقان الإنجليزي بالعامية المصرية
          </ArText>
        </div>

        <Card>
          <CardHeader>
            <Badge variant="primary" className="w-fit gap-1">
              <Sparkles className="size-3" aria-hidden="true" />
              Sign In
            </Badge>
            <CardTitle className="mt-1 text-2xl">Welcome back</CardTitle>
            <CardDescription>
              Pick up your FSRS flashcards, IELTS drills, and voice sessions.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {googleEnabled && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={handleGoogleSignIn}
                  disabled={googleLoading || submitting}
                  className="w-full justify-center gap-2.5"
                >
                  {googleLoading ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <svg
                      viewBox="0 0 24 24"
                      className="size-4"
                      aria-hidden="true"
                    >
                      <path
                        fill="#EA4335"
                        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12Z"
                      />
                    </svg>
                  )}
                  Continue with Google
                </Button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-border" />
                  <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-ink-muted">
                    or email
                  </span>
                  <div className="flex-grow border-t border-border" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor={emailId}
                  className="text-sm font-medium text-ink"
                >
                  Email
                </label>
                <Input
                  id={emailId}
                  name="email"
                  type="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(errorMessage)}
                  aria-describedby={errorMessage ? errorId : undefined}
                  enterKeyHint="next"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={passwordId}
                  className="text-sm font-medium text-ink"
                >
                  Password
                </label>
                <div className="relative flex items-center">
                  <Input
                    id={passwordId}
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    aria-invalid={Boolean(errorMessage)}
                    aria-describedby={errorMessage ? errorId : undefined}
                    className="pr-12"
                    enterKeyHint="done"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-1 inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-lg text-ink-muted hover:text-ink"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {errorMessage ? (
                <p
                  id={errorId}
                  role="alert"
                  className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
                >
                  {errorMessage}
                </p>
              ) : null}

              <Button
                type="submit"
                size="lg"
                disabled={submitting || googleLoading}
                className="w-full justify-center"
              >
                {submitting ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Signing in…
                  </>
                ) : (
                  <>
                    Sign In
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </form>
          </CardContent>

          <CardFooter className="flex-col items-stretch gap-3">
            {isDemoMode && (
              <Link
                href="/"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/25 bg-primary-soft px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/15"
              >
                Continue in Local Demo Mode
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )}
            {inviteOnlyMode ? (
              <p className="text-center text-sm text-ink-muted">
                Private invite-only workspace — ask the owner for an invitation link.
              </p>
            ) : (
              <p className="text-center text-sm text-ink-muted">
                New to Fluency Studio?{" "}
                <Link
                  href={signupHref}
                  className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
                >
                  Create an account
                </Link>
              </p>
            )}
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
