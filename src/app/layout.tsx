import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Toaster } from "sonner";
import { SwRegister } from "@/components/layout/sw-register";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Fluency Studio — Cairo Editorial English Lab",
    template: "%s | Fluency Studio",
  },
  description:
    "Personal English mastery studio for native speaking fluency and IELTS Band 8+ with Egyptian Arabic coaching.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icons/icon-192.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/icon-192.svg", type: "image/svg+xml" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Fluency Studio",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF8F5" },
    { media: "(prefers-color-scheme: dark)", color: "#111315" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Set by src/proxy.ts with the page's Content-Security-Policy.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning className={`${fontVariables} h-full antialiased`}>
      <body className="min-h-full bg-canvas text-ink font-sans selection:bg-primary-soft">
        <div className="studio-grain" aria-hidden="true" />
        <ThemeProvider nonce={nonce}>
          <div className="relative z-10 min-h-dvh flex flex-col">{children}</div>
          <Toaster
            position="top-center"
            toastOptions={{
              classNames: {
                // Each kind gets its own tint, border and icon colour, so an error never looks
                // like a success at a glance.
                toast: "!text-ink !border !shadow-lg !rounded-2xl !font-sans",
                default: "!bg-surface !border-border",
                loading: "!bg-surface !border-border",
                success:
                  "!bg-[color-mix(in_oklab,var(--success)_16%,var(--surface))] !border-success/40 [&_[data-icon]]:!text-success",
                error:
                  "!bg-[color-mix(in_oklab,var(--danger)_14%,var(--surface))] !border-danger/50 [&_[data-icon]]:!text-danger",
                warning:
                  "!bg-[color-mix(in_oklab,var(--accent)_14%,var(--surface))] !border-accent/50 [&_[data-icon]]:!text-accent-ink",
                info: "!bg-surface !border-border [&_[data-icon]]:!text-primary",
                title: "!text-ink !font-semibold !text-sm",
                description: "!text-ink-muted !text-xs",
                actionButton:
                  "!bg-primary !text-primary-foreground !rounded-lg !text-xs !font-medium",
                cancelButton:
                  "!bg-surface-muted !text-ink !rounded-lg !text-xs",
              },
            }}
          />
          <SwRegister />
          {/* Real-user Core Web Vitals. Vercel serves the script only on its own deployments, so skip it elsewhere (self-hosted, local). */}
          {process.env.VERCEL ? <SpeedInsights /> : null}
        </ThemeProvider>
      </body>
    </html>
  );
}
