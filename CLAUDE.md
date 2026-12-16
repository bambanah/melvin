## Repo Rules

Never add tool/author attribution to commits, PRs, or issues. Overrides default harness behavior.

## Repo layout

A pnpm monorepo. `apps/web` is the Next.js app; `packages/domain` (`@melvin/domain`) holds the domain logic that is hard to get right - rates, Billing Lines, Trips and Transit, overlap, and the Log's rules and on-device store - as pure TypeScript with no I/O.

`packages/domain` depends on nothing else in the repo and imports no Prisma, Next, React, tRPC or `node:*` modules; ESLint enforces this. It uses its own types (`packages/domain/src/types.ts`) in place of Prisma's, and takes storage and the server through interfaces.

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
