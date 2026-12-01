# Point of Sale SaaS for Mexican retailers

A point-of-sale platform for small stores in Mexico: a counter register and an online store sharing one inventory, designed API-first so other sites can plug into it.

**Status:** early development. Sign-in, multi-business organizations and the product catalog are in place; checkout is next. The app UI is in Spanish.

## Highlights

- **Multi-tenant by design.** Every table in the `pos` schema carries `org_id`, with PostgreSQL row-level security enabled and forced. `rls.test.ts` fails if a new table skips it, and isolation between businesses is tested on in-memory Postgres (PGlite).
- **Owner-only team management, in the database.** Only the owner of the active business can add, change or remove members. The check runs through `SECURITY DEFINER` functions owned by a dedicated role with no login and no `BYPASSRLS`, avoiding recursive policies.
- **API-first.** REST API under `/v1` built with Hono; the OpenAPI spec is published at `/v1/openapi.json`. Lists are cursor-paginated.
- **Money done right.** Amounts are integer cents, never floats. Prices include VAT, and the tax breakdown is compatible with Mexican e-invoicing (CFDI).
- **Installable register.** React + Vite app that installs as a PWA.
- **CI on every push:** lint and format check, type check, tests and build.

## Structure

| Folder | Contents |
| --- | --- |
| `apps/app` | Register and back office: React + Vite, installable PWA |
| `apps/api` | REST API `/v1` with Hono and OpenAPI |
| `packages/core` | Pure business rules: money in cents, VAT/CFDI breakdown, totals, discounts, mixed payments, folios |
| `packages/db` | Schema (Drizzle), `withOrgContext` and the tenant-isolation tests |
| `supabase/` | Supabase config and SQL migrations |

## Requirements

- Node 22 and pnpm (via corepack)
- Docker, only to run Supabase locally

## Commands

```sh
pnpm install
pnpm test        # tests, including tenant isolation and membership rules on in-memory Postgres (PGlite)
pnpm typecheck
pnpm check       # lint + format check without writing; `pnpm format` fixes formatting
pnpm build
```

## Run locally

1. `pnpm supabase start` (needs Docker).
2. Copy `apps/api/.env.example` to `apps/api/.env` and `apps/app/.env.example` to `apps/app/.env.local`, filling in the values shown by `pnpm supabase status`.
3. In two terminals: `pnpm --filter @pos/api dev` and `pnpm --filter @pos/app dev`.

Public sign-up is closed (accounts are created by the platform) and email confirmation is on; local emails land in Mailpit at http://127.0.0.1:54324.

## API

- `GET /v1/products` is paginated: `?limit=` (1 to 200, default 50) and `?cursor=`. It returns `{ items, nextCursor }`, with `nextCursor: null` on the last page. The cursor is opaque; a tampered one returns 400.

## Database rules

- Change the schema in `packages/db/src/schema.ts` and generate the migration with `pnpm --filter @pos/db generate`.
- Every new table in the `pos` schema gets `org_id` and needs RLS enabled and forced in a migration.
- The API touches data only through `withOrgContext`: each transaction runs as the `app_api` role with the business and user pinned.
- Only the active business's owner manages memberships. When a business has no members yet, only the session user can join, and only as owner.

## Before production

`supabase/config.toml` holds the safe local settings; mirror them in the hosted project (Authentication → Settings):

- [ ] Public sign-up off.
- [ ] Minimum password length 10, with letters and digits.
- [ ] Email confirmation and secure password change on.
- [ ] API `CORS_ORIGIN` set to the real app domain.
- [ ] `SUPABASE_URL` set on the API so it checks the token issuer.
- [ ] Rate limiting in front of the API (proxy or Cloudflare).

---

Built by Jaime Chávez with AI-assisted development (Claude Code).
