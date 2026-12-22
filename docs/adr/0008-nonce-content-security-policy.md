# 0008. A nonce-based Content-Security-Policy

- Status: Accepted
- Date: 2026-12

## Context

The app shows text from imported web pages, podcasts and AI output. If any of
it ever reached the page as HTML, an injected script could read the learner's
data. A Content-Security-Policy limits what such a script could do.

## Decision

`src/proxy.ts` creates a fresh nonce for every page request and sends a policy
built by `lib/security/csp.ts`:

- scripts only with the nonce, plus `'strict-dynamic'`: a script that carries
  the nonce may load further scripts, and those are trusted too. Browsers that
  support CSP3 then ignore `'self'` and host allowlists for scripts, so inline
  event handlers and injected `<script>` tags without the nonce never run
- no plugins, no framing of the app, forms and `<base>` only to this origin
- images, audio and lesson embeds from any `https` host, because learners
  import from many sites
- connections to this origin and to Gemini's API host (for Live Voice)

Next.js stamps its own scripts with the nonce, and the root layout passes it to
the theme script.

## Alternatives considered

- **A static policy with `'unsafe-inline'`.** Works with static pages, but
  allows any injected inline script, which is the main thing to stop.
- **Hash-based policy.** Needs every inline script known at build time.

## Consequences

- Every page renders per request. They already did, because they read the
  session.
- A new third-party script must be loaded with the nonce (Next's `<Script>`
  does this) or by a script that already has it. Adding its host to the policy
  is not enough, because `'strict-dynamic'` ignores host allowlists. A new
  connection (`fetch`, WebSocket) must be added to `connect-src`. The browser
  console names the blocked URL.
