# Contributing to torn.travel

Thank you for helping improve **torn.travel** — a free, privacy-first Torn City Travel 2.0 planner.

## Workflow & Branching

- **`main`**: stable production code (deployed via Vercel Hobby).
- **`develop`**: active integration branch. Open pull requests against **`develop`**, not `main`.
- Keep PRs focused and small (one bugfix, Torn mechanic update, or UI improvement per PR).

## Local Setup

Requires **Node.js 20+** and **pnpm 10+**.

```sh
pnpm install
cp apps/web/.env.example apps/web/.env.local
```

Set the public read-only Supabase env vars in `apps/web/.env.local` (no secret keys are needed for web development):

```env
NEXT_PUBLIC_SUPABASE_URL=https://saqrjdacdiaoebcapvuq.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Run checks before submitting a PR:

```sh
pnpm --filter @torn-travel/core test
pnpm --filter @torn-travel/worker typecheck
pnpm --filter @torn-travel/web typecheck
pnpm --filter @torn-travel/web build
```

## Security & Privacy Rules

- **Never commit secrets or API keys** (`.env.local`, `sb_secret_...`, Torn keys, Resend keys).
- **Never store user Torn API keys, player names, player IDs, or wallet cash in Supabase or server logs.**
- Keep any new external browser connections inside the strict `Content-Security-Policy` in `apps/web/next.config.ts` and document them in `apps/web/src/app/privacy/page.tsx`.
- Respect Torn City API rules and rate limits.

## Code Conventions

- Put shared game constants, parsers, and route solvers in `packages/core` with unit tests in `packages/core/tests/planner.test.ts`.
- Keep frontend components lightweight and mobile-first (`390×844` with zero horizontal overflow).
- Reuse shared UI tokens from `apps/web/src/lib/ui-tokens.ts` and formatters from `apps/web/src/lib/format.ts`.
- Never place `setInterval` ticks in root layout/app state when a small leaf component works.
