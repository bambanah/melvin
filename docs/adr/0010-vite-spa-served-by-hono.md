# A Vite SPA served with the API by one Hono server

## Status

accepted

## Context

The web app should be a plain client of the API, the same kind of thing as the future mobile app (ADR 0008). Under Next.js it could still hold logic only it could reach, in `getServerSideProps` and in API routes outside the contract. Every page sits behind a login and nothing needs SEO, so server rendering bought little, and the app had two runtime models to understand.

## Decision

`apps/web` is a Vite + React single-page app using TanStack Router, TanStack Query and the oRPC client. TanStack Router gives typed routes and typed, validated search params, which the list filters and the reports screen use.

`apps/api` is a Hono server on `@hono/node-server`. One Node process serves better-auth at `/api/auth`, the API at `/api/rpc`, the invoice PDF download, and the SPA's static build with an `index.html` fallback for client routes. Because the API and the SPA share a domain, auth cookies work without CORS configuration. Database and auth clients are created once per process, and configuration comes from environment variables.

Hosting stays on Coolify, behind the existing Cloudflare Tunnel, deployed from the Dockerfile on every push to `main` with preview deployments per PR. If Melvin ever needs a marketing site, it is a separate static site.

## Consequences

- Redirects that used to run on the server, such as sending a signed-in user from `/login` to the dashboard, run in the router's `beforeLoad`.
- The Log keeps its offline behaviour from ADR 0006 unchanged: it was already client-side, persisted in IndexedDB.
- In development the Vite dev server proxies `/api` to the API server, so the browser still sees one origin.
