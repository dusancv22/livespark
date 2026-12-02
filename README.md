# LiveSpark

Self-hostable live chat for WordPress sites: a Preact chat widget that asks visitors for their name and email, a real-time React dashboard for your team, and a WordPress plugin, all running on Supabase.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<img src="docs/images/hero.png" alt="Left: a demo business website with the LiveSpark chat widget open, asking the visitor for their name and email. Right: the LiveSpark agent dashboard with a conversation list, an open chat and the visitor's details." width="100%">

## What it does

Small businesses want to talk to visitors while they are on the website, without paying a hosted chat service per agent, per month. LiveSpark is a self-hostable alternative. Visitors leave their name and email in a small widget on your site and start a chat; your team answers from a web dashboard that updates in real time and shows who they are talking to. Everything runs on your own Supabase project (Postgres, Auth and Realtime).

> **Status:** the chat works end to end on a local setup: a visitor registers, chats, and an agent replies in real time. The WordPress plugin is not connected to the widget yet, and production hosting of the widget is not documented yet. Details in [Status and roadmap](#status-and-roadmap).

## Features

- **Know who you are talking to.** Visitors give their name and email before the chat starts, and agents see them next to the conversation.
- **Reply in real time.** Visitor messages appear in the dashboard and agent replies appear in the widget as they are sent, without reloading (Supabase Realtime).
- **One inbox for the team.** Agents sign in with email and password and see waiting and active conversations, unread counts and a waiting queue.
- **Each website's chats stay private.** An agent sees only the chats of websites they own, or chats assigned to them, and a visitor sees only their own conversation. Row-level security is on for all 15 database tables.
- **Add the widget with one script tag.** Paste a `<script>` tag with your website ID; set the position and colour with `data-*` attributes.
- **Runs on your own infrastructure.** Use the Supabase CLI locally or your own Supabase project. No third-party chat service is involved.
- **Demo data included.** The seed script creates three demo agents, three websites, four registered visitors and sample conversations.

## Screenshots

<img src="docs/images/demo.gif" alt="Two windows side by side: on a demo website a visitor enters a name and email in the LiveSpark widget and asks a question; the message appears in the agent dashboard, the agent replies, and the reply appears in the widget." width="100%">

*A full chat in 16 seconds: the visitor registers and asks a question, the agent sees it arrive, replies, and the reply appears in the widget.*

<img src="docs/images/dashboard.png" alt="LiveSpark agent dashboard: conversation list with registered visitors, an open conversation, and a panel with the visitor's name, email and registration time" width="100%">

*The agent dashboard with demo data: the conversation list, an open chat and the visitor's details.*

<img src="docs/images/widget-registration.png" alt="A demo website with the LiveSpark widget open on the step that asks for the visitor's name and email" width="100%">

*The widget on a demo website, asking for the visitor's name and email before the chat starts.*

<img src="docs/images/wordpress.png" alt="WordPress admin page titled LiveSpark Chat Settings with fields for Supabase URL, anon key, website ID and widget options" width="100%">

*The WordPress plugin's settings page, running on WordPress 7.1.5.*

## How it works

The widget and the dashboard never talk to each other directly; both talk to Supabase. Each visitor gets an anonymous Supabase sign-in, so the database can tell visitors apart without asking them for a password. The widget saves the visitor, their chat session and messages; agents sign in with email and password. When a message is saved, Supabase Realtime pushes it to every subscriber who is allowed to read it, and row-level security policies in Postgres decide who that is: the website's owner, an agent assigned to the chat, and the visitor who started it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-dark.png">
  <img src="docs/images/architecture-light.png" alt="Architecture: the chat widget on your website saves sessions and messages to Postgres in Supabase; Realtime pushes new messages to the agent dashboard, whose replies go back to Postgres and reach the widget through Realtime. Agents and visitors sign in with Supabase Auth. The WordPress plugin, meant to add the widget to pages, is not wired up yet." width="100%">
</picture>

The diagram's source is [`docs/diagrams/architecture.html`](docs/diagrams/architecture.html).

More detail:

- [Backend and row-level security](docs/database/setup/supabase-backend.md)
- [Architecture and roadmap plan](docs/planning/PROJECT_PLAN.md)
- [Deployment guide](docs/deployment/guides/DEPLOYMENT.md) (written for Vercel and hosted Supabase; not checked for this release)
- [All documentation](docs/INDEX.md)

## Tech stack

| Part | Built with |
|---|---|
| Widget | Preact 10, TypeScript, Vite 5, Tailwind CSS 3; 47 KB of gzipped JavaScript plus 5 KB of CSS |
| Dashboard | React 18, TypeScript, Vite 5, Tailwind CSS 3, shadcn/ui-style components, Zustand 4, React Router 6 |
| Backend | Supabase: Postgres 15, row-level security, Realtime, Auth (email and anonymous sign-ins) |
| WordPress plugin | PHP; activates on WordPress 7.1.5 with PHP 8.2 |
| Shared code | TypeScript types and utilities in `packages/shared` |
| Tests | Vitest, Testing Library, Playwright; GitHub Actions runs the build and unit tests |
| Tooling | pnpm workspace |

Built with AI-assisted development (Claude). Architecture, review and testing by Dusan.

## Getting started

### Prerequisites

- Node.js 18 or newer (tested with 23.8; CI uses 20)
- pnpm 8 (the repo pins 8.15.1)
- Docker, for the local Supabase stack
- [Supabase CLI](https://supabase.com/docs/guides/cli) (tested with 2.101)

### Install and run

```bash
git clone https://github.com/dusancv22/livespark.git
cd livespark
pnpm install

# Start a local Supabase stack. This applies the migrations in supabase/migrations
# and loads supabase/seed.sql. The first run downloads Docker images.
supabase start

# Print the local URL and keys. You need API_URL and ANON_KEY.
supabase status -o env

# Create the two env files, then set VITE_SUPABASE_ANON_KEY in both to ANON_KEY
# (and VITE_SUPABASE_URL to API_URL if it isn't http://127.0.0.1:54321)
cp apps/widget/.env.example apps/widget/.env.local
cp apps/dashboard/.env.example apps/dashboard/.env.local

# Run each app in its own terminal
pnpm dev:widget      # widget test page: http://localhost:4005
pnpm dev:dashboard   # agent dashboard:  http://localhost:4000
```

Open the widget test page, enter a name and email, and send a message. Then sign in to the dashboard as the owner of that demo website: `john.smith@example.com`, password `password123`. The other demo agents are `sarah.johnson@example.com` and `mike.wilson@example.com`, with the same password. These accounts exist only in your local database.

Every variable is listed with a comment in [`.env.example`](.env.example). The widget and the dashboard read their own `.env.local` files because Vite loads env files from each app's folder.

To start again from clean demo data, run `supabase db reset`. If dashboard sign-in then fails with a 502 error, restart the stack with `supabase stop` and `supabase start`.

### Accounts and websites

Sign-up in the dashboard is open, but a new account sees no chats until it owns a website or is assigned a chat. There is no screen for adding websites yet, so add one in SQL (for example in Supabase Studio at http://127.0.0.1:54323):

```sql
insert into public.websites (name, domain, owner_id)
values ('My site', 'example.com', (select id from auth.users where email = 'you@example.com'));
```

### Using a hosted Supabase project

The widget signs visitors in anonymously, so turn on **anonymous sign-ins** in the project's Auth settings, as `supabase/config.toml` does locally. Anonymous sign-ins let anyone create auth users, so also turn on CAPTCHA protection or keep the anonymous sign-in rate limit low, as Supabase recommends.

### Load the widget on a test page

`pnpm dev:widget` serves a test page at http://localhost:4005 that already points at the demo website. To try the widget on another page during development, add this tag to it:

```html
<script type="module" src="http://localhost:4005/src/main.tsx"
  data-website-id="11111111-1111-1111-1111-111111111111"
  data-position="bottom-right"
  data-primary-color="#0066CC"></script>
```

`data-website-id` is required and must match a row in the `websites` table. Optional attributes include `data-position` (`bottom-right`, `bottom-left`, `top-right`, `top-left`), `data-theme`, `data-primary-color`, `data-welcome-message` and `data-placeholder`.

`pnpm build:widget` builds the widget into `apps/widget/dist` and fails if its gzipped JavaScript goes over the 50 KB budget.

## Tests

```bash
pnpm test             # Vitest unit and component tests (widget, dashboard, shared package)
pnpm test:e2e         # Playwright end-to-end tests (needs the local stack and env files above)
pnpm test:rls         # 32 row-level security checks against the local database
pnpm test:bundle-size # builds the widget, then checks its size
```

- **Unit tests:** 584 tests in 20 files, all passing: 271 for the widget (including 17 bundle-size checks, which need a build and are skipped without one), 210 for the dashboard and 103 for the shared package. They cover registration, chat sessions and messages, input sanitising, auth forms and the auth store, visitor display, the message queue and realtime reconnects.
- **End-to-end:** 3 Playwright tests in Chromium: unauthenticated users are sent to the login page; a visitor's message reaches the website owner live and the reply comes back live; agents only see chats on websites they own. Run them after `supabase db reset`.
- **Row-level security:** [`supabase/tests/check-chat-access.cjs`](supabase/tests/check-chat-access.cjs) runs 32 cases as real users (two website owners, an assigned agent, two visitors and the plain anon key) in rolled-back transactions: what each can read, 14 writes that must be refused and 6 that must work. Run it after `supabase db reset`.
- **CI:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) installs, builds the widget with its size check and runs the unit tests on every push and pull request.

## Project structure

```
apps/
  widget/            Chat widget for visitors (Preact)
  dashboard/         Agent dashboard (React)
packages/
  shared/            Shared types and utilities
supabase/
  migrations/        Database schema and row-level security policies
  functions/         Edge functions
  tests/             Row-level security checks
  seed.sql           Demo data for local development
wordpress-plugin/
  livespark-chat/    WordPress plugin
e2e/                 Playwright tests
scripts/             Build, bundle-size and database helper scripts
docs/                Design notes, guides, diagrams and images
```

## Status and roadmap

Checked on a fresh local setup in December 2026.

**Works today**

- `supabase start` and `supabase db reset` apply all migrations and load the demo data.
- A visitor registers with name and email in the widget, starts a chat and sends messages.
- The website's owner sees the chat appear live in the dashboard, with the visitor's name and email, and replies; the reply appears in the widget live.
- Chats are private per website: owners see their own websites' chats, an assigned agent sees the chats assigned to them, and a visitor sees only their own (checked by `pnpm test:rls` and the end-to-end tests).
- The widget build stays within its 50 KB JavaScript budget (47 KB).
- The WordPress plugin activates on WordPress 7.1.5 (PHP 8.2) and shows its settings page.

**Not done yet, and next steps**

1. **WordPress plugin to widget connection.** The plugin passes its settings in a `data-config` element and calls `window.LiveSparkWidget.init()`, but the widget reads `data-*` attributes from its own script tag and has no such function. The plugin's default script URL points to an npm package (`livespark-widget`) that is not published. Next: host the widget build and match the two sides.
2. **Production hosting of the widget.** The build produces `widget.js` (an ES module) and `widget.css`; how to host and embed them on a live site is not documented or tested yet.
3. **Teams and website management.** Access follows `websites.owner_id` (one owner per website) plus agents assigned to individual chats. There is no way yet to add a teammate to a website, and no screen for creating websites.
4. **Smaller known issues**, found while writing the tests and not fixed in this release: some `aria-describedby` references point to missing elements; "Remember me" on the login form is not used; the concurrent-session limit stops updates for older chats instead of removing them; an unused `useRequireAuth` hook would redirect in a loop; the session list nests buttons inside a button; a chat that arrives live shows its "Registered" badge only after a reload. In the widget, the registration check that runs after a chat starts never logs its warning, and network errors are matched case-sensitively, so "Network error" is not retried. The Customers, Analytics and Settings pages were not reviewed.
5. **Type checking.** The widget type-checks cleanly (`tsc` reports 0 errors in `apps/widget`, tests included). The dashboard still has 68 type errors in app code, and about 240 more in its tests, mostly because jest-dom's matcher types are not registered.

## License

MIT. See [LICENSE](LICENSE). The WordPress plugin in `wordpress-plugin/livespark-chat` uses the same license.

---

Built by Dusan Cvetković. I build websites and small apps for businesses. [Upwork profile](https://www.upwork.com/freelancers/~0179899f9004c4dd00)
