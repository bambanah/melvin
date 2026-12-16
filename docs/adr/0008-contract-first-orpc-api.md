# One contract-first oRPC API for every client

## Status

accepted

## Context

The web app and a future native mobile app need the same API, with no business logic that only one client can reach. Installed app builds lag behind the server, sometimes by months, so a change that breaks an old build's calls breaks the app for everyone who hasn't updated. The tRPC API was defined by its implementation, so nothing marked where such a break could happen.

## Decision

The API is an oRPC contract in `packages/contract`: every procedure's name, input and output as zod schemas, depending only on `packages/domain`. `packages/api` implements it with Prisma and better-auth and imports nothing from Next, so a standalone server can host it later. The Next app mounts it at `/api/rpc`, and every page calls it through the oRPC client with TanStack Query.

The contract changes additively only: new inputs are optional, outputs only gain fields, and no procedure is renamed or removed while a supported build still calls it. Every Log mutation stays idempotent, so a device can replay its offline queue against a newer server.

We chose oRPC over tRPC because the contract gives one place to review the changes old builds depend on, procedures can return files, and it can produce an OpenAPI document if a non-TypeScript client ever needs one. We rejected framework server functions (Next.js or TanStack Start) because their endpoints are generated at build time and assume the client and server always deploy together, which installed apps break.

## Consequences

- Outputs are validated against the contract on the way out, so a procedure sends only the fields its schema names.
- Decimal columns, and the ABN and bank account number, are sent as their exact strings. No client loses precision on a money amount, and every output converts to an OpenAPI document, which a contract test generates.
- Invoice PDFs come back from `pdf.forInvoice` as a file rather than a base64 string inside JSON.
- Invalid input is answered with the schema's own messages, so the Log can show the Provider why the server rejected a queued capture.
