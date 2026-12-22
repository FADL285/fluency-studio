/**
 * Content-Security-Policy for HTML pages. `src/proxy.ts` builds it per request with a fresh
 * nonce; Next.js reads the nonce from the request header and stamps it on its own scripts.
 *
 * Scripts: only nonce-stamped ones, plus what they load ('strict-dynamic'), so injected
 * markup cannot run code. Styles allow inline because React `style` props and the toast and
 * theme libraries write inline styles. Media, images and frames accept any https origin
 * because learners embed lessons and podcasts from many hosts.
 */
const GEMINI_ORIGIN = "generativelanguage.googleapis.com";

export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function buildContentSecurityPolicy(options: {
  nonce: string;
  isDev: boolean;
  upgradeInsecureRequests: boolean;
}): string {
  const { nonce, isDev, upgradeInsecureRequests } = options;
  const directives: Array<[string, ...string[]]> = [
    ["default-src", "'self'"],
    // React uses eval for debug stacks in development only.
    ["script-src", "'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDev ? ["'unsafe-eval'"] : [])],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:", "https:"],
    ["media-src", "'self'", "data:", "blob:", "https:"],
    ["font-src", "'self'", "data:"],
    // Live Voice talks to Gemini straight from the browser with a short-lived token.
    ["connect-src", "'self'", `https://${GEMINI_ORIGIN}`, `wss://${GEMINI_ORIGIN}`],
    ["frame-src", "https:"],
    ["worker-src", "'self'"],
    ["manifest-src", "'self'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
  ];
  if (upgradeInsecureRequests) directives.push(["upgrade-insecure-requests"]);
  return directives.map((parts) => parts.join(" ")).join("; ");
}
