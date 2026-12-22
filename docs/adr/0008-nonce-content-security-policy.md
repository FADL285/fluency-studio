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

- scripts only from this origin or with the nonce (`'strict-dynamic'`), so
  inline event handlers never run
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
- A new third-party script or connection must be added to the policy, or it is
  blocked. The browser console names the blocked URL.
