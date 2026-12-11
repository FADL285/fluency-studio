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
import { signIn, signUp } from "@/lib/auth/client";

const emptySubscribe = () => () => {};

export default function SignupPage() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [googleLoading, setGoogleLoading] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const nameId = React.useId();
  const emailId = React.useId();
  const passwordId = React.useId();
  const hintId = React.useId();
  const errorId = React.useId();

  const isDark = mounted && resolvedTheme === "dark";

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || !trimmedEmail || password.length < 8) {
      setErrorMessage(
        "Please enter your name, email, and a password of at least 8 characters.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUp.email({
        name: trimmedName,
        email: trimmedEmail,
        password,
        callbackURL: "/",
      });

      if (result.error) {
        const msg =
          result.error.message ||
          "Could not create account. You can continue in Local Demo Mode.";
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      toast.success("Account created — welcome to Fluency Studio!");
      router.push("/");
      router.refresh();
    } catch {
      const msg =
        "Auth server unavailable (Local Demo Mode may be active). You can continue below.";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setErrorMessage(null);
    setGoogleLoading(true);
    try {
      const result = await signIn.social({
        provider: "google",
        callbackURL: "/",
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
        "Google OAuth is unavailable here. Try email signup or Local Demo Mode.";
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
            ابدأ رحلة الطلاقة والـ IELTS Band 8+
          </ArText>
        </div>

        <Card>
          <CardHeader>
            <Badge variant="primary" className="w-fit gap-1">
              <Sparkles className="size-3" aria-hidden="true" />
              Create Account
            </Badge>
            <CardTitle className="mt-1 text-2xl">
              Start your Fluency Studio
            </CardTitle>
            <CardDescription>
              Sync your FSRS vault, YouTube notes, and voice feedback across
              devices.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleGoogleSignUp}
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
              Sign up with Google
            </Button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-border" />
              <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-ink-muted">
                or email
              </span>
              <div className="flex-grow border-t border-border" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor={nameId}
                  className="text-sm font-medium text-ink"
                >
                  Full name
                </label>
                <Input
                  id={nameId}
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ahmed Hassan"
                  enterKeyHint="next"
                />
              </div>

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
                <span id={hintId} className="block text-xs text-ink-muted">
                  Must be at least 8 characters.
                </span>
                <div className="relative flex items-center">
                  <Input
                    id={passwordId}
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    aria-invalid={Boolean(errorMessage)}
                    aria-describedby={
                      errorMessage ? `${hintId} ${errorId}` : hintId
                    }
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
                    Creating account…
                  </>
                ) : (
                  <>
                    Create Account
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </form>
          </CardContent>

          <CardFooter className="flex-col items-stretch gap-3">
            <Link
              href="/"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/25 bg-primary-soft px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/15"
            >
              Continue in Local Demo Mode
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>

            <p className="text-center text-sm text-ink-muted">
              Already have an account?{" "}
              <Link
                href="/login"
                className="font-semibold text-primary underline-offset-4 hover:underline"
              >
                Sign in
              </Link>
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
