import { Bricolage_Grotesque, IBM_Plex_Sans_Arabic, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";

/**
 * Self-hosted at build time by next/font: no request to Google at runtime, no
 * render-blocking stylesheet, and size-adjusted fallbacks so text does not jump
 * when the web font arrives. Each font sets a CSS variable that globals.css maps
 * to the Tailwind font tokens (font-sans, font-display, font-arabic, font-mono).
 */
const fontSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const fontDisplay = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-bricolage",
  display: "swap",
});

const fontArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-arabic",
  display: "swap",
});

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-jetbrains",
  display: "swap",
  preload: false,
});

export const fontVariables = [fontSans, fontDisplay, fontArabic, fontMono]
  .map((font) => font.variable)
  .join(" ");
