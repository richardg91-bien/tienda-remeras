# ANATHEL local Worker API (D1 + R2)

This project reuses the existing Cloudflare prototype directory and exposes the designer's current API contract through a native Workers module. It replaces the prototype's in-memory-only identity check with D1 users and projects, and stores private design images in a local R2 simulation. It does not remove the legacy Node/Supabase backend used by other app routes.

## Local-only boundaries

- `wrangler.jsonc` has placeholder D1 identity, a local-only R2 bucket name, and `workers_dev: false`.
- All database commands and the automated test runner pass Wrangler's `--local` flag and use the isolated state directory `.wrangler/phase1c-state`.
- R2 local simulation and D1 local storage are separate from Cloudflare account resources. No remote bucket, database, account credential, deploy, or Supabase connection is used by this Worker.
- `.dev.vars` contains local-only signing secrets and is ignored by Git. `npm run test:local` generates random values there only when the file does not exist. Never copy production secrets into it.
- Local state is persistent across Wrangler restarts. The integration test creates synthetic records, restarts `workerd`, verifies them, then removes its own rows and R2 objects.

## Run the required local integration test

Prerequisites: Node and Wrangler dependencies already installed in this directory, and PowerShell available on Windows.

```powershell
npm run test:local
```

This applies local D1 migrations, starts the Worker against local D1/R2 bindings, creates synthetic accounts, tests profile/preferences, orders, simulated payments, avatars, projects/assets/designs, restarts Wrangler, verifies persistence and user isolation, and cleans generated records and R2 objects. It never uses `--remote`. `npm run test:unit` runs isolated validation tests; `npm run build` runs Wrangler's local dry-run bundle only.

For a persistent local API server instead:

```powershell
npm run migrate:local
npm run dev
```

Then open another terminal and point the Vite app at this Worker (same host for the local refresh cookie):

```powershell
$env:VITE_BACKEND_URL = "http://127.0.0.1:8787"
npm run dev -- --host 127.0.0.1
```

Register a synthetic account in the local app. The designer endpoints remain `/api/products/models`, `/api/projects`, and `/api/private-assets`; the access JWT format remains a bearer token and refresh remains an HTTP-only cookie. This Worker supports auth, profile editing and password changes, private avatars, owner-scoped orders, simulated payments, product model reads, projects, private project images, the R2 asset catalog and community designs. Account deletion remains unported.

The designer's `AssetLibrary` detects this Worker at `/health` and loads the current project's private files from authenticated `GET /api/private-assets?projectId=...`. The gallery uses `/api/assets` for the approved public catalog. Both flows return temporary signed Worker URLs backed by the private R2 binding; there is no public R2 access.

## Contract mapping

| Existing API contract | Local Cloudflare implementation |
| --- | --- |
| `POST /api/projects` | Creates a D1 project. A client UUID `draftId` lets uploads made before the first save live under that project's R2 prefix. Existing clients that omit it receive a Worker-generated UUID. |
| `GET /api/projects`, `GET /api/projects/:id` | D1 list and full project read scoped by verified JWT subject. Foreign projects return 404. |
| `PUT /api/projects/:id`, `DELETE /api/projects/:id` | Update/delete by route ID plus verified owner. Body `id` and `owner_id` do not select ownership. Project deletion removes R2 objects under that user's project prefix. |
| `POST /api/private-assets` | Multipart image upload to `<userId>/<projectId>/<uuid>.<extension>` in private local R2. Max 8 MB; PNG, JPEG, WebP and SVG are accepted with content-type/signature checks. |
| `GET /api/private-assets?projectId=...` | Lists private objects only in the current user's project folder. |
| `GET /api/private-assets/file?path=...` | Authenticated request returns a five-minute HMAC-signed Worker URL. The URL streams the private R2 object without exposing the bucket. |
| `GET /api/products/models` | D1 model seeds from the existing repository catalog, including print surfaces and production templates. |
| `GET /api/assets`, `GET /api/assets/categories` | Public catalog metadata with temporary signed image URLs; authenticated `scope=mine` lists the current user's private assets. |
| `POST/GET/PUT/DELETE /api/assets` | Asset upload and owner-scoped management; image binaries are private R2 objects and metadata is stored in D1. Public visibility requires admin. |
| `GET/POST/PUT/DELETE /api/designs`, `/api/designs/mine`, `/api/designs/:id/like` | Community design CRUD and lists; only admin-approved public designs appear in the gallery, with previews stored in R2. |

Project canvas JSON rejects embedded `data:image/...` payloads so image bytes are not placed in D1. Private object paths must match both authenticated owner and project. Project saves verify each referenced R2 object exists. Updating a project removes its no-longer-referenced objects after the D1 update; delete cleanup is best-effort and logs only an error code.

## Authentication and security notes

- Passwords use Web Crypto PBKDF2-HMAC-SHA-256 with 600,000 iterations and per-user random salts. This is a new local Worker identity store; existing Supabase users/password hashes are not migrated.
- Access and refresh JWTs use distinct secrets. Refresh tokens are stored only as SHA-256 hashes in D1 and rotate on refresh. Logout and password change increment `auth_version`, revoking existing access and refresh JWTs immediately. Migration `0005_auth_session_revocation.sql` introduces this version; existing sessions must sign in again after it is applied.
- Auth attempts are limited per client IP using a D1 window counter. Local tests use a higher cap to keep repeatable runs practical; the Worker default is 10 attempts per 15 minutes.
- CORS accepts only configured local Vite origins with credentials. Signed R2 URLs expire after five minutes and are also owner/project path scoped when issued.
- No code is claimed to be invulnerable. Password CPU cost and account-level Worker limits still require a separately authorized hosted measurement before choosing a Cloudflare plan.

## Migration and resources

- D1 migrations: `0001_mvp.sql` creates users, projects, auth rate limits and the tee model. `0002_catalog_and_designs.sql` adds product variants, asset metadata, community design records and five known product models. `0003_assets_designs_api.sql` adds response-compatible image metadata and moderation state. `0004_orders_payments_preferences.sql` additively adds user preferences, the current store price/size catalog, orders, simulated payments and status histories. `0005_auth_session_revocation.sql` adds the per-user session version used to revoke access JWTs immediately. No users, orders, payment records or images are imported.
- R2 local bucket binding: `PRIVATE_ASSETS` in `wrangler.jsonc`. No remote bucket was created.
- No duplicate database/table is used to work around an API failure; project state and user state are in D1, private image bytes are in R2.

## Later remote activation checklist (not performed)

1. Review and apply the D1 migration to a dedicated non-production D1 database through an explicitly approved remote setup.
2. Create a dedicated private R2 bucket and bind it under the expected name; keep public access disabled.
3. Store independent JWT, refresh JWT, asset-signing and rate-limit secrets using Cloudflare's secret management. Never put them in `vars`, frontend environment, or Git.
4. Configure exact production frontend origins and the frontend API URL, then verify secure cookies, TLS and CORS.
5. Run hosted security, CPU, storage, backup/retention and concurrency checks in a non-production environment before any production cutover.
6. Plan user migration separately. Existing Supabase identity rows and bcrypt hashes are not compatible with this new D1 auth store without an approved migration strategy.

No remote resource creation, data import, migration, deployment or production change has been performed. See `API_CONTRACT.md` for implemented routes and remaining gaps; the Worker is not yet a drop-in replacement for every frontend/backend route.

## Configurar un entorno Cloudflare no productivo

These commands are instructions only; they have not been run. Use a dedicated test account/database/bucket and a non-production frontend origin.

1. Create a D1 database and a **private** R2 bucket. Copy `wrangler.production.example.jsonc` to `wrangler.production.jsonc`; replace the database name/UUID, bucket name and exact frontend origin. Keep the filled config out of Git.
2. Set four independent random secrets (at least 32 random bytes) through Wrangler. Never put them in JSON, `vars` or frontend env:

   ```powershell
   npx wrangler secret put JWT_SECRET --config wrangler.production.jsonc
   npx wrangler secret put JWT_REFRESH_SECRET --config wrangler.production.jsonc
   npx wrangler secret put ASSET_URL_SECRET --config wrangler.production.jsonc
   npx wrangler secret put RATE_LIMIT_SECRET --config wrangler.production.jsonc
   ```

3. Review the SQL and apply only to the dedicated test database: `npx wrangler d1 migrations apply REEMPLAZAR-POR-D1-DE-PRUEBA --remote --config wrangler.production.jsonc`.
4. The example config sets `workers_dev: false`. Add an explicit test route or enable `workers_dev` only in the private test config. Point `VITE_BACKEND_URL` to the test Worker, then run synthetic end-to-end tests, including R2 readback, isolation and persistence after an update/deploy.
5. Deploy the test Worker only after checking account, D1 ID, R2 bucket, origin, secrets and route coverage: `npx wrangler deploy --config wrangler.production.jsonc`.
6. Do not switch production traffic until missing routes, legacy user import, backups/restore, quotas and rollback have a reviewed plan. No production cutover is authorized by this repository task.
