<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

---

# Fluency Studio — Agent Reference

Full product & phase specifications live in `../english-platform-specs.md`. Consult it before designing new modules or changing domain behavior.

## Stack & Breaking-Change Guardrails

| Layer | Exact Package / Version | Mandatory Usage & Gotcha |
| :--- | :--- | :--- |
| **Framework** | `next@16.5.1` (App Router, React 19, TS strict) | Route guard lives in `src/proxy.ts` (`export function proxy`), replacing `middleware.ts`. PWA manifest is `src/app/manifest.ts` (with `share_target` -> `/capture`) + `public/sw.js`. |
| **Database** | `drizzle-orm@0.45` + `@neondatabase/serverless@1.2` + `pgvector` | Access DB only via lazy `getDb()`: it returns Neon when `DATABASE_URL` is set and the in-process demo database (`src/lib/db/demo.ts`, PGlite) otherwise, so builds and Local Demo Mode work without secrets. Use `isDemoMode()` only for what really differs in demo (no sign-in, no Gemini). Keep all queries in Drizzle (zero vendor lock-in). **`pgvector` HNSW caps at 2,000 dims**: use `vector('embedding', { dimensions: 768 })` with `vector_cosine_ops` and pass `outputDimensionality: 768` to `gemini-embedding-001`. |
| **Auth** | `better-auth@1.7` + `@better-auth/api-key@1.7` | Import `{ apiKey }` from `@better-auth/api-key`. Place `nextCookies()` from `better-auth/next-js` as the **last** plugin. Keep `transaction: false` on `drizzleAdapter` for `neon-http`. Validate `Authorization: Bearer <token>` and `x-api-key` via `auth.api.verifyApiKey`. |
| **AI & Voice** | `@google/genai@3.9` | Primary model: `gemini-helium`; 429 fallback: `gemini-3.5-flash-lite`; embeddings: `gemini-embedding-001` (`768d`); Live Voice: `gemini-4-live` (overrideable via `GEMINI_PRIMARY_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_LIVE_MODEL`). Mint Live ephemeral tokens server-side with `httpOptions: { apiVersion: 'v1alpha' }` via `ai.authTokens.create(...)`. Always check Postgres `ai_cache` before calling Gemini. |
| **Spaced Repetition** | `ts-fsrs@6.0` | Use the async v6 `DefaultScheduler()` API (`newCard`, `preview`, `review`). Cards are immutable; persist card state and revlogs, and queue offline reviews in IndexedDB (`idb`). |
| **TTS** | Browser `speechSynthesis` | Read text aloud only through `src/lib/speech/device-voice.ts` (US/UK accents, one voice at a time). Do not bring back the unofficial Edge TTS endpoint: Microsoft rejects it with 403. |
| **Gemini App / MCP** | `@modelcontextprotocol/sdk@1.32` | Expose the official Remote MCP Server over Streamable HTTP at `/api/mcp` (`save_vocabulary_item`, `update_vocabulary_item`, `log_grammar_mistake`, `search_study_notes`, `get_weaknesses`, and the course and review tools in `src/lib/mcp/study-tools.ts`) alongside `POST /api/capture` and PWA `share_target`. |
| **UI & Motion** | `tailwindcss@4.3` + `vaul` + `motion@15` (`motion/react`) | Tailwind v4 CSS-first `@theme` in `src/app/globals.css`. Import animations from `motion/react` and respect `prefers-reduced-motion`. |

## Product & Domain Invariants

1. **Language & BiDi Policy:** Keep UI chrome in clean English. Write **all** translations, grammar explanations, nuances, mnemonics, and AI coaching feedback in natural conversational **Egyptian Arabic (العامية المصرية)** — avoid stiff MSA (الفصحى) unless quoting formal register. Wrap every Arabic block in `<ArText>` (`dir="rtl" lang="ar-EG"`) and English/IPA spans in `<EnText>` (`dir="ltr" lang="en"`).
2. **Three Learning Pillars:** Every feature reinforces FSRS repetition, active quizzes, and pronunciation/ear training.
3. **Zero Duplicate Cards + Struggle Signal:** Normalize incoming terms to `normalizedLemma` (`vocab_user_lemma_uidx`). Re-saving an existing term appends unique context to `sourceContextsJson`, increments `lookupStruggleCount`, pulls the FSRS due date closer via `applyStruggleBoost`, and surfaces a toast without creating a duplicate row.
4. **Local Demo Mode:** When `DATABASE_URL` is unset, the app runs on an in-process Postgres (PGlite + pgvector, `src/lib/db/demo.ts`) that applies the real migrations and is seeded from `src/lib/demo/seed-data.ts`, with the fixed demo user and no sign-in. Demo Mode never calls Gemini, even if `GEMINI_API_KEY` is set (`src/lib/ai/key.ts`): AI features use their deterministic Egyptian Arabic fallbacks. Stores have one code path, the database one; do not add in-memory demo branches.
5. **Layer Boundaries:** Screens and widgets live under `src/features/<module>/`; server-side domain logic and data access (stores, import, capture) live under `src/lib/<module>/`; shared contracts in `src/lib/types/domain.ts`. The layers, bottom up, are `lib`, `components`, `features` and `app`; a layer never imports one above it. Modules that touch the database, secrets or Gemini start with `import "server-only"`. `pnpm lint` runs dependency-cruiser (`.dependency-cruiser.cjs`) to enforce this; see `docs/architecture.md`.

## Owner and invitation access

- Keep `OWNER_EMAIL` and `OWNER_BOOTSTRAP_SECRET` server-only. Require the secret only for initial password bootstrap. Preserve open registration with blank owner email and Local Demo Mode without a database.
- Enforce invitations in Better Auth database hooks for both registration methods. Check active status for sessions and API keys. Only owner browser sessions may administer access.
- Store only SHA-256 invitation digests. Use conditional writes and Neon HTTP batches. Test with synthetic credentials and isolated database doubles.

## Design System — Cairo Editorial Studio

- **Palette:** Light mode uses alabaster `#FAF8F5`, ivory cards `#FFFFFF`, warm-stone borders `#E7E2D9`, ink `#1A1917`, Deep Nile Teal `#0F6E6E`, Warm Ochre `#C87A19`, Terracotta `#C2413B`. Dark mode uses obsidian `#111315`, charcoal `#191C20`, bone `#F2EFE9`, Seafoam Teal `#2DD4BF`, Soft Amber `#F59E0B`.
- **Fonts:** `Bricolage Grotesque` (headings), `Plus Jakarta Sans` (body), `IBM Plex Sans Arabic` (Arabic), `JetBrains Mono` (IPA/code).
- **Mobile-First Ergonomics:** ≥44px touch targets, persistent 5-tab bottom nav, Vaul bottom sheets for tap-to-translate and quick capture, and global `<InteractiveText>` on all English reading surfaces.

## Orchestration, TDD & Verification Gates

- **Sub-Agent Model Tiers:** Assign `pro` to core architecture, DB/AI/Live Voice/RAG/IELTS engines, and flagship UI design; `inherit` to standard vertical slices; `flash` to TDD authoring, seed data compilation, and QA verification; `flash_lite` to trivial/bulk formatting.
- **TDD First:** Write Vitest unit tests under `src/lib/__tests__/` before implementing core domain logic; verify RED -> GREEN.
- **Required Phase Gate:** Every phase must pass `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and Playwright MCP verification across mobile (`390×844`) and desktop (`1280×800`) viewports in both Light and Dark modes with zero console errors.

## Git Branching & Pull Request Policy

- **Branch Per Feature/Fix:** Never commit new features, bug fixes, refactors, or security changes directly to `main`. Always branch from the latest `main` using a clear prefix (`feat/<slug>`, `fix/<slug>`, `security/<slug>`, `chore/<slug>`).
- **Pull Request Gate:** After all verification gates pass (`pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and Playwright checks for UI changes), push the feature branch and open a Pull Request into `main` (for example via `gh pr create`) for review before merging.
