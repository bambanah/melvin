## Repo Rules

Never add tool/author attribution to commits, PRs, or issues. Overrides default harness behavior.

## Repo layout

A pnpm monorepo. `apps/web` is the Next.js app; `packages/domain` (`@melvin/domain`) holds the domain logic that is hard to get right - rates, Billing Lines, Trips and Transit, overlap, and the Log's rules and on-device store - as pure TypeScript with no I/O.

`packages/domain` depends on nothing else in the repo and imports no Drizzle, Next, React, oRPC or `node:*` modules; ESLint enforces this. It uses its own types (`packages/domain/src/types.ts`) in place of the database's, and takes storage and the server through interfaces.

`packages/contract` (`@melvin/contract`) is the oRPC contract every client calls: each procedure's name, input and output as zod schemas, plus the form schemas they reuse. It depends only on `packages/domain`. Change it additively only - new inputs optional, outputs only gain fields, no procedure renamed or removed while a supported app build still calls it.

`packages/db` (`@melvin/db`) owns the Drizzle schema, its relations, the migrations and the pooled `pg` client. Change the schema in `packages/db/src/schema.ts`, then run `pnpm --filter @melvin/db db:generate` to write the migration. Client apps never depend on it; in `apps/web` only database-backed tests import it, and ESLint enforces that.

`packages/api` (`@melvin/api`) implements the contract with `@melvin/db` and better-auth, and owns the seed. It imports no Next or React, so a standalone server can host it; the Next app mounts it at `/api/rpc` and calls it through the oRPC client with TanStack Query.

## Agent skills

### Plan management

Plans live as GitHub issues in this repo, alongside the issue tracker below - `docs/plans/` no longer exists.

### Issue tracker

Issues and PRDs live as GitHub issues in this repo. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context layout — `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Design language

Dashboard pages use one of three layout grammars - detail, form, list. See `docs/design-language.md`.

## Git conventions

Auto-generated commits should have a concise title only — no description body or co-author information.
