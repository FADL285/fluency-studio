# Fluency Studio

A personal, mobile-first Progressive Web App (PWA) for mastering English speaking fluency and preparing for IELTS (General Training default + Academic toggle).

**Live app:** [fluency-studio.fadl.info](https://fluency-studio.fadl.info/) (sign-in required). To try it without an account, [run it locally in Demo Mode](#1-run-locally-in-demo-mode-zero-setup): no database or API keys needed.

| Today | Review | Speak | Progress |
| :---: | :---: | :---: | :---: |
| <img src="docs/images/today.webp" width="200" alt="Today page with the next step, the daily goal and the learner's level"> | <img src="docs/images/vault.webp" width="200" alt="Review page showing a flashcard for the word swamped"> | <img src="docs/images/speak.webp" width="200" alt="Speaking coach in one microphone button"> | <img src="docs/images/progress.webp" width="200" alt="Progress page with the streak and the cards coming up"> |

<sub>Screenshots are from Demo Mode, with sample data.</sub>

- **Interface language:** Clean English UI.
- **Coaching & explanations:** Conversational Egyptian Arabic (العامية المصرية) with strict RTL/LTR BiDi isolation (`<ArText>` / `<EnText>`).
- **Zero-secret Local Demo Mode:** Runs out of the box without a database or API keys on an in-process Postgres (PGlite) seeded with demo data, with deterministic Egyptian Arabic AI fallbacks. Add `DATABASE_URL` and `GEMINI_API_KEY` to `.env.local` to enable live Neon Postgres, `pgvector` semantic search, Better Auth, and Gemini AI + Live Voice.

---

## Key Features & App Routes

| Route | Module | What It Does |
| :--- | :--- | :--- |
| `/` | **Today's Plan Dashboard** | Daily streak, weekly study minutes, CEFR & target IELTS progress, top Weakness-First insights, 30-day EF SET benchmark alert, and an interactive reading passage. |
| `/learn` & `/learn/[unitId]` | **Structured Curriculum, Idioms, Business Tech & Slang** | 52 seeded units: 30 A1–C2 units (Oxford 3000/5000, British Council, BBC Learning English, Cambridge CEFR), 7 Business English units for Software Engineers + Async Writing Coach, 6 US/UK Native Slang units (`work_safe` vs. `casual_only`), and 9 units of common idioms and binomials grouped by situation, each linked to its Cambridge Dictionary entry. |
| `/courses/[courseId]` & `/lessons/[lessonId]` | **Your Own Courses** | Add a course you take elsewhere, then open each lesson to see its words and grammar rules. A lesson whose words and rules give at least three questions ends with a short quiz (`/lessons/[lessonId]/quiz`). `/courses` opens the **My course** tab of `/learn`. |
| `/import` | **Lesson Import** | Paste a link or text, or upload a PDF or photo. Gemini picks out the words and grammar, marks what you already review, and adds only the new ones. |
| `/exams` | **My Exams** | Keep the exams you take elsewhere: each question with your answer, the suggested one and why it is better. Paste the text, upload a PDF or photo, or let an assistant save it. **Take it again** asks the same questions and shows which old mistakes are gone. EF SET and IELTS results are listed too. |
| `/progress` | **Progress & Reminders** | Daily goal and streak (reviews, speaking, Media listening and lesson quizzes), cards coming up, how much you remember, and the daily reminder hour. |
| `/media` & `/media/[id]` | **Media Hub & Shadowing Studio** | YouTube URL import, 9 seeded podcast RSS feeds + custom RSS subscribe, Article Reader, 3-step listening without subtitles, DP word-aligned dictation, 1-tap quizzes, and Shadowing (also opened from Speak; `0.75x`–`1.15x` + voice recording). |
| `/speak` | **AI Speaking Coach & 1-Min Journal** | Gemini Multimodal Live API (`v1alpha` ephemeral token) + Push-to-Talk fallback across 4 personas, corrections at the end of each conversation, a weak-sounds drill, and a one-minute journal. |
| `/vault` | **FSRS Flashcards & Grammar Vault** | `ts-fsrs@6` spaced repetition review player with IndexedDB (`idb`) offline sync queue, lemma-deduplicated Vocab Vault with Struggle Signal priority boosting, and example-rich Grammar Notes with audio, YouTube embeds, and mini-quizzes. |
| `/ielts` | **IELTS Suite, Placement & EF SET** | Adaptive Placement Test, EF SET-style 15m Quick Check & 50m Full Mock (`0–100` → CEFR → IELTS mapping), external URL/certificate OCR importer, and 4-skill IELTS prep (Writing Task 1/2 with 0.5-rounded 4-criteria grading, Speaking Mock Parts 1–3, Reading & Listening drills). |
| `/capture` | **Quick Capture & PWA Share Target** | Receives shared text/URLs from the installed PWA Share Sheet (`manifest.ts` `share_target`) or manual input, structures items, deduplicates by lemma, and schedules FSRS review. |
| `/settings` | **Preferences, API Keys, MCP & Export** | Accent (`US`/`UK`), IELTS track (`general`/`academic`), daily minutes goal, personal API key management, AI connector hub, and 1-click vault export. |
| Global Header | **AI Tutor & `<InteractiveText>`** | A chat that knows your words and mistakes (`POST /api/assistant`, `pgvector` search + live stats). The reply streams in while it is written, a question without a reply stays with the reason and **Try again**, and earlier chats are under **History**. Plus tap-any-word / highlight-to-Ask-AI across English reading surfaces. |

---

## Tech Stack

| Layer | Packages (from `package.json`) |
| :--- | :--- |
| **Framework & Routing** | `next@16.5.1` (App Router, `src/proxy.ts`), `react@19.3.1`, TypeScript 5 |
| **Database & Vector Search** | `drizzle-orm@0.45.4`, `@neondatabase/serverless@1.2.2`, `pgvector` (`768`-dim HNSW cosine index) |
| **Authentication & API Keys** | `better-auth@1.7.30`, `@better-auth/api-key@1.7.30` |
| **AI, Embeddings & Live Voice** | `@google/genai@3.9.0` (`gemini-helium`, `gemini-3.5-flash-lite` fallback, `gemini-embedding-001` at `768` dims, `gemini-4-live`) |
| **Spaced Repetition & Offline** | `ts-fsrs@6.0.1`, `idb@8.0.4` |
| **Text-to-Speech** | The voices built into the browser or phone (`speechSynthesis`, via `src/lib/speech/device-voice.ts`) |
| **Remote MCP Server** | `@modelcontextprotocol/sdk@1.32.2` (Streamable HTTP at `/api/mcp`) |
| **UI, Animation & Validation** | `tailwindcss@4.3.3`, `motion@15.0.2`, `vaul@1.1.2`, `lucide-react@1.89.0`, `next-themes@0.4.6`, `sonner@2.0.8`, `zod@4.6.7` |
| **Testing** | `vitest@5.1.2` (unit and API), `@playwright/test@1.66.1` (browser tests) |

---

## How It's Built

```mermaid
flowchart LR
  browser["Browser / installed PWA<br/>TanStack Query cache + offline review queue (IndexedDB)"]
  proxy["proxy.ts<br/>session check + per-request CSP nonce"]
  app["Next.js app on Vercel<br/>pages + API routes"]
  lib["lib/<br/>FSRS, capture, courses, AI, auth"]
  db[("Neon Postgres + pgvector<br/>(PGlite in demo mode)")]
  gemini(["Gemini<br/>cache, fallbacks, daily limit"])
  ext["REST capture API<br/>MCP server for AI apps"]
  cron["Vercel Schedules<br/>hourly reminders and waiting words"]

  browser --> proxy --> app --> lib
  ext --> app
  cron --> app
  lib --> db
  lib --> gemini
```

| Read | For |
| :--- | :--- |
| [docs/architecture.md](docs/architecture.md) | Code layers and the lint rules that enforce them, demo mode, CSP, AI limit |
| [docs/flows.md](docs/flows.md) | Step-by-step diagrams of page loads, AI calls, offline review sync, capture, lesson quizzes, speaking, study time, lesson import and reminders |
| [docs/database.md](docs/database.md) | Schema changes and migrations |
| [docs/adr/](docs/adr/README.md) | Why each main technical choice was made |

---

## Prerequisites

- **Node.js:** `^22 || ^24 || >= 26` (dependency-cruiser 18, run by `pnpm lint`, needs one of these)
- **Package Manager:** `pnpm@12.21.0` (enable via `corepack enable` if not already installed)

---

## Quick Start

### 1. Run Locally in Demo Mode (Zero Setup)

```bash
git clone <your-repo-url>
cd fluency-studio
pnpm install
pnpm dev
```

Open `http://localhost:3000`. Without `DATABASE_URL`, the app starts automatically in **Local Demo Mode**: an in-process Postgres (PGlite) runs the real migrations and is seeded with a demo learner's vocabulary, grammar notes, FSRS cards and a week of reviews, IELTS and EF SET history, and the curriculum. Nobody signs in, and AI features use Egyptian Arabic fallback responses: Demo Mode never calls Gemini, even when `GEMINI_API_KEY` is set. Data lives in memory and resets when the server restarts.

### 2. Enable Live Neon Postgres (`pgvector`) & Google Gemini

> **Interactive Guided Setup & Vercel Deploy:** Run `./scripts/setup-deploy.sh` from `fluency-studio/` to configure `.env.local`, push the schema, seed data, verify Neon + Gemini, and deploy to Vercel step by step.

1. Create a Neon Postgres project and enable `pgvector` in the Neon SQL Editor:

   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```

2. Copy `.env.example` to `.env.local` and fill in your credentials:

   ```bash
   cp .env.example .env.local
   ```

3. Create the schema from the versioned migrations and seed the 52 curriculum units (`30` A1–C2 + `7` Business Tech + `6` Native Slang + `9` Idioms & Binomials):

   ```bash
   pnpm db:migrate
   pnpm db:seed
   ```

4. Start the development server:

   ```bash
   pnpm dev
   ```

5. Create an account at `/signup` or sign in at `/login`.

---

## Environment Variables

All supported variables are listed in `.env.example`:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | Optional (Live DB) | Neon Postgres connection string. Leave unset for Local Demo Mode. |
| `GEMINI_API_KEY` | Optional (Live AI) | Google AI Studio API key for Gemini text, Vision OCR, 768d embeddings, and Live Voice ephemeral tokens. |
| `AI_DAILY_REQUEST_LIMIT` | Optional | Gemini requests each learner may make per day, counted in Cairo time (default `50`, `0` for no limit). The `OWNER_EMAIL` account is never limited. Cached answers don't count. |
| `BETTER_AUTH_SECRET` | Required in Live Mode | Random 32+ character secret used by Better Auth to sign sessions. |
| `BETTER_AUTH_URL` | Required in Live Mode | Base app URL (e.g. `http://localhost:3000` locally or your Vercel URL in production). |
| `OWNER_EMAIL` | Optional | Restrict new registrations to this address and invited members. |
| `OWNER_BOOTSTRAP_SECRET` | Optional headless/CI fallback | Server-only bootstrap secret. Remove after creating the owner. |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth client ID for social sign-in. |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth client secret for social sign-in. |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Optional (daily reminder) | Web Push keys. Generate once with `npx web-push generate-vapid-keys`. |
| `VAPID_SUBJECT` | Optional | Push contact (`mailto:` or `https://` URL). Defaults to the `BETTER_AUTH_URL` origin. |
| `CRON_SECRET` | Optional (daily reminder, explanation retries) | Bearer secret for `GET /api/cron/reminders`, called hourly by Vercel Schedules (`vercel.json`). `GET /api/cron/pending-words`, which explains words saved while the AI did not answer, uses it too. |

---

## Available Scripts

| Command | Action |
| :--- | :--- |
| `pnpm dev` | Start Next.js development server (`next dev`) |
| `pnpm build` | Create production build (`next build`) |
| `pnpm start` | Serve production build (`next start`) |
| `pnpm lint` | Run ESLint, then the import rules (`eslint && depcruise src`) |
| `pnpm deps` | Check only the import rules between code layers (`depcruise src`) |
| `pnpm typecheck` | Run TypeScript type check (`tsc --noEmit`) |
| `pnpm knip` | Find unused files, exports and dependencies (`knip`) |
| `pnpm test` | Run Vitest suite once (`vitest run`) |
| `pnpm test:coverage` | Run Vitest with V8 coverage; fails below the floor in `vitest.config.ts` |
| `pnpm test:watch` | Run Vitest in watch mode (`vitest`) |
| `pnpm test:e2e` | Run the Playwright browser tests against the last `pnpm build`, in Demo Mode |
| `pnpm db:generate` | Write a new SQL migration from changes in `schema.ts` (`drizzle-kit generate`) |
| `pnpm db:migrate` | Apply pending migrations from `migrations/` |
| `pnpm db:baseline` | One-time: mark a database created with `db:push` as up to date (`--dry-run` to only check) |
| `pnpm db:seed` | Add or update the 52 curriculum units in the database |
| `pnpm owner:link` | Print a one-time password setup link for the owner, valid for 30 minutes |
| `pnpm db:push` | Local experiments only. Never run against production (see [docs/database.md](docs/database.md)) |

### Continuous integration

`.github/workflows/ci.yml` (a copy is kept in `docs/ci.workflow.yml`) runs lint, type check, knip, tests with coverage and a Demo Mode build on every pull request and on `main`. The coverage table shows in each run's summary, and the HTML report is uploaded as the `coverage-report` artifact.

### Browser tests

`e2e/` holds Playwright tests that drive a production build on a phone-sized and a desktop browser. They run in Demo Mode, so they never touch a real database or spend AI requests, and they cover:

- every main page loads with no Content-Security-Policy violation, the bottom navigation works, and unknown pages answer 404
- a captured phrase is saved and can be found in the vault
- rating a flashcard moves the session forward, and a review made offline is queued and synced when the connection returns
- pages opened before, directly or through the navigation, still open offline through the service worker, the navigation still works, and a page with no saved copy shows an offline notice

```bash
pnpm build
pnpm exec playwright install chromium   # once
pnpm test:e2e
```

`docs/e2e.workflow.yml` runs them in GitHub Actions; copy it to `.github/workflows/e2e.yml` to turn it on. A failing run uploads the report, screenshots and traces as the `playwright-report` artifact.

The test command always starts its own server on port 3100 (`E2E_PORT` changes it) and fails if that port is busy. To test a server that is already running, set `E2E_BASE_URL`.

---

## External Capture, Remote MCP & Data Export

### REST Capture API (`POST /api/capture`)

Authenticate with either a browser session or a personal API key (`Authorization: Bearer <API_KEY>` or `x-api-key`). Generate keys in `/settings` (in Local Demo Mode, use `fs_demo_local_key_2026`).

```bash
curl -X POST http://localhost:3000/api/capture \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <YOUR_API_KEY>" \
  -d '{
    "text": "cut to the chase",
    "contextSentence": "Let us cut to the chase and check the deployment logs.",
    "sourceType": "gemini_app",
    "tags": ["work", "idiom"]
  }'
```

- Returns `201 Created` when a new item is created and scheduled in FSRS.
- Returns `200 OK` (`status: "deduplicated"`) when the normalized lemma already exists, appending the new context and boosting FSRS review priority.
- Returns `401 Unauthorized` on invalid or missing credentials, or `400 Bad Request` if neither `text` nor a valid `url` is provided.

### Official Remote MCP Server (`/api/mcp`)

Exposes a stateless Streamable HTTP MCP server (`@modelcontextprotocol/sdk`) authenticated via OAuth 2.1, `Authorization: Bearer <API_KEY>` or `x-api-key` (or `x-demo-mcp` in Local Demo Mode) with 19 tools:

- `get_today_plan` (the Today page: lesson, next step, and the daily goal with speaking, listening and quiz minutes)
- `save_vocabulary_item`
- `update_vocabulary_item` (corrects the Arabic text or type of a saved word)
- `log_grammar_mistake`
- `search_study_notes`
- `get_weaknesses`
- `list_courses` (courses with their lessons and due counts)
- `get_lesson` (the words and grammar rules of one lesson)
- `save_lesson_quiz` (saves a quiz held in the assistant; missed words and rules come back sooner)
- `add_lesson` (a whole lesson into an existing or new course; safe to repeat)
- `get_due_reviews` (the cards to quiz the learner on now, in the same order as Review; new ones are marked to be taught first)
- `record_review` (rates a due card and schedules its next review; a forgotten card is asked again in the same session)
- `get_speaking_plan` (what to practice speaking today: topic, words, rules and past mistakes, then a second round with the corrections)
- `save_speaking_session` (saves a practice held in the assistant to the Speak page; its top 3 corrections become cards)
- `get_shadowing_plan` (lines to listen to and repeat: from past mistakes and the lesson, or from one Media item)
- `save_shadowing_practice` (saves how each line went; its minutes and weak sounds count, and missed lines come back next time)
- `save_exam` (an exam taken elsewhere: questions, answers, suggested answers with their explanation, mistakes and weak points)
- `get_exams` (the saved exams, or one in full to hold it again)
- `save_exam_retake` (saves an exam held again in the assistant, compared with the first time)

#### Enable OAuth 2.1

Set `BETTER_AUTH_URL` to the canonical HTTPS origin (for example `https://fluency-studio.fadl.info`), configure `BETTER_AUTH_SECRET` and `DATABASE_URL`, then **run `pnpm db:migrate` against the intended Neon database before starting the upgraded app**. The new tables are `jwks`, `oauth_client`, `oauth_resource`, `oauth_client_resource`, `oauth_client_assertion`, `oauth_access_token`, `oauth_refresh_token` and `oauth_consent`. The provider seeds the MCP resource on startup.

- RFC 9728 discovery uses `/.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/api/mcp`. An unauthenticated request to `/api/mcp` advertises discovery in `WWW-Authenticate`.
- RFC 8414 and OpenID discovery use `/.well-known/oauth-authorization-server` and `/.well-known/openid-configuration`.
- Request the full HTTPS MCP URL as the resource and `mcp:tools` as the tool scope. Dynamic registration and Client ID Metadata Documents are supported. OAuth clients use authorization code with PKCE (S256). Sign in and review the client, account and permissions at `/consent`. Suspending or restoring a member clears their sessions, personal keys, OAuth tokens and consent.
- Local Demo Mode provides sample discovery responses only. Use `x-demo-mcp: 1`, `demo-api-key` or `fs_demo_local_key_2026` locally. Never expose demo mode publicly.

#### Connect a web AI app

Copy the endpoint from **Settings → Web AI Apps** and paste it into the connector form. Choose OAuth and sign in without adding a manual Bearer header. Availability depends on account and workspace policy.

- [Gemini Web App](https://gemini.google.com/devmode) — on desktop, open Settings → Connected Apps → Custom apps → Add a custom app. The connection syncs to mobile.
- [Claude.ai](https://claude.ai/settings/connectors) — select Add custom connector, then Connect.
- [ChatGPT](https://chatgpt.com/#settings/Connectors) — enable Developer mode under Apps → Advanced settings, then create an app or connector.
- [Grok](https://grok.com/connectors) — use Custom MCP if available under Connectors.

#### Desktop and CLI

Create a personal key above the hub. **Desktop IDEs** offers one-click Cursor and VS Code installs and copyable `.cursor/mcp.json` and `.vscode/mcp.json`. **CLI & Agents** includes Gemini settings JSON and commands. The new key appears only during this visit. Install links, clipboard contents, shell history and config files can expose the key. Keep them private and never commit them.

Set `FLUENCY_API_KEY` privately and substitute your HTTPS endpoint.

```bash
URL=https://fluency-studio.fadl.info/api/mcp
gemini mcp add --transport http fluency-studio "$URL" --header "Authorization: Bearer $FLUENCY_API_KEY"
claude mcp add --transport http fluency-studio "$URL" --header "Authorization: Bearer $FLUENCY_API_KEY"
codex mcp add fluency-studio --url "$URL" --bearer-token-env-var FLUENCY_API_KEY
```

For Codex OAuth, omit the environment-variable flag. For `@google/genai`, connect an MCP client over Streamable HTTP and pass it to `mcpToTool`.

### Vault Backup & Export (`GET /api/export`)

Export your entire vocabulary and grammar vault from `/settings` or directly via:

- `GET /api/export?format=json` — Full JSON backup
- `GET /api/export?format=csv` — RFC-4180 CSV spreadsheet
- `GET /api/export?format=anki` — Tab-separated `.tsv` deck ready for Anki import

---

## Friends and family access

Leaving `OWNER_EMAIL` blank keeps signup open. Without `DATABASE_URL`, Local Demo Mode ignores both owner variables.

### Choose an owner setup method

Set `OWNER_EMAIL` to an address you control. Existing owners can sign in normally. For a new owner, complete the controlled cutover below and use one of these methods.

1. **Google Sign-In.** Configure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` and register the app’s `/api/auth/callback/google` URL with Google. Choose **Continue with Google** on `/login` using the verified account matching `OWNER_EMAIL`. No setup link or bootstrap secret is required.
2. **One-time password setup link.** From a trusted terminal in the app directory, confirm that `DATABASE_URL`, `OWNER_EMAIL` and `BETTER_AUTH_URL` target the intended deployment. Run the following command privately.

   ```bash
   pnpm owner:link
   ```

   Open the printed URL yourself. Check the locked owner email, enter your name and choose a password. The link expires after 30 minutes. Generating a replacement invalidates the previous link. Successful setup deletes the verification record. Only a digest of the token is stored. Do not share the URL, capture terminal output in CI logs or log query strings.

**Optional headless/CI fallback.** If needed, generate a secret with `openssl rand -hex 32` and configure `OWNER_BOOTSTRAP_SECRET` on the server. Send it as `x-owner-bootstrap-secret` during owner password registration or use **Owner first-time bootstrap** on `/signup`. Remove the secret and redeploy immediately afterward. Never expose it in a URL or client environment variable.

### Controlled cutover

- [ ] Before migration, temporarily restrict public traffic to every deployment sharing the production database, including older deployment URLs. Drain in-flight signups. An older instance can still create active accounts without an invitation.
- [ ] Apply the reviewed additive schema and deploy the configured release while access is restricted. Retire old deployments or isolate them from production data.
- [ ] Check membership changes since the freeze, verify owner access and confirm uninvited password and Google registrations fail. Reopen traffic only after these checks pass. Keep the restriction in place during rollback.

### Setup and verification

1. Before deploying, verify the intended owner controls any existing account at that email. Existing accounts remain active after the schema update. Review them in Settings and suspend anyone who should lose access.
2. After review approval, confirm the database target, back up the database, run `pnpm db:migrate` from the app directory. Review the pending SQL in `migrations/` first and stop on unexpected destructive changes.
3. In Vercel Project Settings, open Environment Variables. Set `OWNER_EMAIL` for Production and confirm `BETTER_AUTH_URL` matches the HTTPS app origin. Keep preview databases separate. Redeploy.
4. Sign in or complete one of the owner setup methods above. Confirm that only the intended owner has access to member management.
5. Open **Settings → Access & Invitations (Owner)**. Create an invitation and copy the link before leaving the page. Share it privately. Password registration requires the link and matching email. Google registration requires a verified matching address with a pending invitation. Reissuing an invitation invalidates the previous link. Avoid logging query strings for signup and invitation verification.
6. Test with an invited account. Confirm it cannot see owner controls. Suspension and restoration both delete sessions and personal API keys. After restoration the member must sign in again and create new keys.

If a database outage interrupts redemption, a restricted account may remain hidden. Before retrying, have the database administrator verify the affected ID, confirm that access is revoked with no suspension date and no accepted invitation, and remove only that incomplete registration after backup. Never manually activate it.

Removing `OWNER_EMAIL` reopens signup. Only an active account can administer the workspace. Before transferring `OWNER_EMAIL` to a suspended user, restore them in Settings while the current owner still has access. Changing the variable first can lock out both administrators.

## Deploying to Vercel + Neon

1. Push this repository to GitHub.
2. Import the repository in Vercel (set the Root Directory if deploying from a monorepo, otherwise leave at `/`).
3. Configure `DATABASE_URL`, `GEMINI_API_KEY`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` (matching your production `https://...` domain) in Vercel Environment Variables.
4. Run `pnpm db:migrate` and `pnpm db:seed` against your production Neon database. A database first set up with `db:push` needs `pnpm db:baseline` once before that (see [docs/database.md](docs/database.md)).
5. Optional daily review reminder: run `scripts/setup-daily-reminders.sh` from the repo root with the `vercel` and `gh` CLIs signed in. It generates the VAPID keys and a `CRON_SECRET`, sets them in Vercel Production, adds the same `CRON_SECRET` as a GitHub Actions secret and redeploys Production. Set `APP_URL` (env for the script, repository variable for the workflow) if the app is not on `https://fluency-studio.fadl.info`. Vercel Schedules (`vercel.json`) calls the app within 15 minutes of every hour, using `CRON_SECRET` from Vercel Production. `.github/workflows/daily-reminders.yml` stays as a backup, because GitHub often skips or delays scheduled runs; each learner gets one reminder a day at the hour they pick on `/progress`, in their device's time zone, only when cards are due. On iPhone, notifications work only after Add to Home Screen.
6. Without reminders, still set `CRON_SECRET` (for example `openssl rand -hex 32`) in Vercel Production and redeploy: the hourly job that explains words saved while the AI did not answer needs it.

---

## License

[MIT](LICENSE)
