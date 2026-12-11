import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { SwRegister } from "@/components/layout/sw-register";
import { ThemeProvider } from "@/components/layout/theme-provider";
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-full bg-canvas text-ink font-sans selection:bg-primary-soft">
        <div className="studio-grain" aria-hidden="true" />
        <ThemeProvider>
          <div className="relative z-10 min-h-dvh flex flex-col">{children}</div>
          <Toaster
            position="top-center"
            toastOptions={{
              classNames: {
                toast:
                  "!bg-surface !text-ink !border !border-border !shadow-lg !rounded-2xl !font-sans",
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
        </ThemeProvider>
      </body>
    </html>
  );
}
