# Testing & snapshot guide

## Layers

| Layer                                                 | Command          | Where snapshots live                           |
| ----------------------------------------------------- | ---------------- | ---------------------------------------------- |
| Pricing unit tests + PDF text golden masters          | `pnpm test:unit` | `packages/api/src/pdf/__pdf_text__/*.txt`      |
| PDF visual snapshots (PNG renders of sample invoices) | `pnpm test:unit` | `packages/api/src/pdf/__pdf_snapshots__/*.png` |
| e2e invoice → PDF flow                                | `pnpm test:e2e`  | —                                              |

The `.txt` golden masters are the correctness guarantee: each one is a
human-readable rendering of an invoice's full text (line items, codes, rates,
totals, payment footer) that diffs verbatim in PR review. The committed PNGs
exist so GitHub renders old-vs-new swipe/onion-skin image diffs directly in
PRs.

## Snapshot philosophy: Linux is authoritative

PDF PNG baselines are generated on ubuntu — CI's platform — never on dev
machines.

- **PDF PNG renders** are near platform-independent (jsPDF built-in Helvetica
  is substituted with pdfjs's bundled Foxit fonts and rasterized with
  bundled Skia — no OS font stack), and this was verified: Windows-rendered
  output passes comparison against the same baselines inside a Linux
  container. If drift ever appears, gate the render test with
  `test.skipIf(process.platform !== "linux" && !process.env.PDF_SNAPSHOTS)`
  and let CI be the sole enforcer.
- **Text golden masters** are platform-independent and run everywhere; they
  carry the correctness guarantee regardless.

## Updating baselines

**Text golden masters** update locally like any Vitest snapshot:
`pnpm --filter @melvin/api exec vitest run src/pdf/pdf-generation.text.test.ts -u`. Review every
changed line — these files encode NDIS pricing.

**PDF PNGs locally (optional):** `pnpm --filter @melvin/api test:pdf-snapshots:update` works on
any OS (renders are platform-stable, see above). To be strict about
generating them on Linux, use docker:

```bash
docker run --rm -v "$PWD":/repo -w /repo -v melvin_nm:/repo/node_modules -v melvin_web_nm:/repo/apps/web/node_modules -v melvin_domain_nm:/repo/packages/domain/node_modules -v melvin_contract_nm:/repo/packages/contract/node_modules -v melvin_api_nm:/repo/packages/api/node_modules node:24-bookworm \
  bash -c "corepack enable && pnpm install --frozen-lockfile && pnpm --filter @melvin/api test:pdf-snapshots:update"
```

Run it from the repo root. The named volumes keep Linux `node_modules` out of the Windows host tree;
`prisma generate` runs via postinstall and needs no database. On comparison
failure, the actual and diff images land in
`packages/api/src/pdf/__pdf_snapshots__/__diff_output__/` (gitignored).

## pdfjs version pin

`pdfjs-dist` is pinned **exactly** to the version bundled by `react-pdf`
(react-pdf 10.4.1 → pdfjs-dist 5.4.296) so only one copy exists in the tree.
When react-pdf is bumped: re-pin `pdfjs-dist` to the new bundled version and
regenerate all PDF snapshots (text + PNG) — pdfjs updates can shift text
extraction whitespace and rasterization output.

## e2e seed notes

- The seeded `testUser` includes ABN/bank fields; without all five payment
  fields the PDF footer never renders.
- `createRichInvoice()` seeds via direct Prisma writes because the
  invoice-create UI path cannot persist transport items
  (`invoice-schema.ts`'s `activitiesToCreate` omits them).
