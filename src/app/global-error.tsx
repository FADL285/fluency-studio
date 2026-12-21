"use client";

import { useEffect } from "react";
import { errorDigest } from "@/components/layout/error-fallback";

/**
 * Last-resort screen when the root layout itself fails. It renders its own document
 * without the app's stylesheet, so it uses inline styles and follows the OS theme.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = errorDigest(error);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en" style={{ colorScheme: "light dark" }}>
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          background: "Canvas",
          color: "CanvasText",
        }}
      >
        <title>Something went wrong | Fluency Studio</title>
        <main role="alert" style={{ maxWidth: 440, display: "grid", gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 24 }}>Fluency Studio could not load.</h1>
          <p dir="rtl" lang="ar-EG" style={{ margin: 0, lineHeight: 1.75, opacity: 0.8 }}>
            حصلت مشكلة وإحنا بنفتح التطبيق. جرّب تاني بعد لحظة.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              justifySelf: "start",
              minHeight: 44,
              padding: "0 18px",
              borderRadius: 12,
              border: "none",
              background: "#0F6E6E",
              color: "#fff",
              fontSize: 15,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
          {digest ? (
            <p style={{ margin: 0, fontFamily: "ui-monospace, monospace", fontSize: 12, opacity: 0.6 }}>
              Error id: {digest}
            </p>
          ) : null}
        </main>
      </body>
    </html>
  );
}
