# Urja Meter Ops API

A clean REST API wrapper around the legacy **Urja Meter Ops** portal
(`https://urja-ops.flockenergy.tech`). Handles login/session management
against the legacy portal internally; consumers of this API never see a
cookie jar or an HTML table.

> ⚠️ **Read `PROTOCOL.md` first.** The exact login field names, CSRF
> handling, and whether the portal has a hidden JSON API were **not**
> verified against live DevTools traffic — this build environment can only
> issue read-only GET requests, not drive a real browser. Every assumption
> is isolated in `src/adapter/config.js` and `src/adapter/selectors.js` so
> you can correct them in one place once you've inspected the real portal.

## Architecture at a glance

```
Client → Express routes → LegacyClient (adapter) → axios + cookie jar → legacy portal
                                │
                                ├─ tries JSON endpoint first (if preferJsonEndpoints)
                                └─ falls back to HTML, parsed via cheerio + selectors.js
```

- **`src/adapter/legacyClient.js`** — owns the cookie jar, login flow,
  auto-reauth-on-expiry, retry/backoff, and a short-TTL in-memory cache.
  Knows nothing about Express.
- **`src/adapter/htmlParser.js` + `selectors.js`** — turns legacy HTML
  tables/trees into structured JSON, normalizing whitespace, numbers, and
  dates via `src/utils/normalize.js`. Rows it can't confidently classify go
  into `_meta.unparsedRows` instead of being dropped.
- **`src/routes/*.js`** — thin Express routers; validate input, call the
  adapter, shape the JSON response envelope (`{ data, _meta }`).
- **`docs/openapi.yaml`** — served at `/docs` (Swagger UI) and `/openapi.json`.

## Setup

```bash
npm install
cp .env.example .env   # adjust credentials/base URL if needed
npm start               # http://localhost:3000
# or, for auto-reload during development:
npm run dev
```

Run the test suite (unit tests for parsing/normalization + an app smoke
test using a mocked legacy client, so no live network is required):

```bash
npm test
```

## Sample requests

```bash
# List meters
curl http://localhost:3000/api/v1/meters

# Get one meter
curl http://localhost:3000/api/v1/meters/MTR-001

# Consumption history, optionally bounded by date
curl "http://localhost:3000/api/v1/meters/MTR-001/consumption?from=2026-07-01&to=2026-07-31"

# Org/network hierarchy
curl http://localhost:3000/api/v1/hierarchy

# Explicitly warm/verify the legacy session (usually unnecessary — happens automatically)
curl -X POST http://localhost:3000/api/v1/auth/login
```

Sample response shape (`GET /api/v1/meters`):

```json
{
  "data": [
    {
      "id": "MTR-001",
      "meterId": "MTR-001",
      "serialNumber": null,
      "name": "Block A Meter",
      "location": "Sector 12",
      "status": "Active",
      "lastReading": 1245.5,
      "lastReadingDate": { "iso": "2026-07-20T00:00:00.000Z", "raw": "20/07/2026" },
      "_extra": {}
    }
  ],
  "_meta": { "source": "html", "unparsedRows": [] }
}
```

Every list/detail response includes `_meta.source` (`"json"` or `"html"`)
so downstream clients can tell which path served the data, and — for HTML
sources — `_meta.unparsedRows`, so nothing from the legacy portal is ever
silently lost, only surfaced as "couldn't classify this."

## Interactive docs

Start the server and open **http://localhost:3000/docs** for Swagger UI, or
fetch the raw spec at **http://localhost:3000/openapi.json**.

## Architectural trade-offs

- **JSON-first, HTML-fallback, not HTML-only.** Since it wasn't confirmed
  whether the portal has a real internal JSON API, the adapter always tries
  the JSON path first and falls back to HTML parsing. This costs one extra
  request in the "no JSON API exists" case, but avoids brittle HTML-only
  code if it turns out the frontend does call a JSON API under the hood.
- **Config-driven parsing over hardcoded parsing.** All selectors/field
  names live in `config.js`/`selectors.js` rather than inline in the parser,
  specifically because the real DOM/API shape is unverified — this makes
  correcting assumptions a one-file edit instead of a rewrite.
- **"Never silently drop data."** Rows the parser can't classify are
  surfaced in `_meta.unparsedRows` rather than discarded. This trades a
  slightly noisier response for auditability, which matters more for
  utility/metering data than for a typical CRUD API.
- **In-memory cache, not Redis.** A short TTL (`node-cache`) is enough to
  avoid hammering the legacy portal on repeated reads within a single
  process; a distributed cache was judged out of scope for a wrapper API
  fronting one legacy system with a single Node process.
- **Cookie-session assumption over JWT.** Given the login page is a classic
  server-rendered form (not an SPA), a cookie-jar-based session was assumed
  rather than bearer-token auth. `legacyClient.js` isolates this so a bearer
  auth flow could be swapped in without touching the route layer.
- **Auto-reauth is best-effort, not guaranteed.** Since the exact
  "session expired" signal (401 vs. redirect-to-login vs. re-rendered login
  HTML) is unverified, the client checks *all three* heuristics. This is
  intentionally permissive to avoid false negatives, at some risk of a false
  positive triggering an unnecessary re-login.

## Intentional omissions

- **No API-level auth in front of this wrapper.** The task focuses on the
  legacy-portal integration; adding an API key / JWT layer for *this* API's
  own consumers was left out to keep scope focused, but would be a one-line
  `express` middleware addition (`app.use('/api', apiKeyMiddleware)`).
- **No pagination pass-through implemented beyond a `nextLinkSelector`
  hook** — the legacy portal's real pagination behavior is unverified, so
  wiring it fully (looping through pages automatically for `getMeters()`)
  was deferred rather than guessed at length.
- **No persistent session store.** Sessions live in memory for the process
  lifetime; a multi-instance deployment would need a shared cookie
  store (e.g. Redis-backed `tough-cookie` jar) — noted but not built, since
  it's a scaling concern beyond a single-instance wrapper.
- **No live integration test against the real portal**, for the reason
  explained at the top of this file and in `PROTOCOL.md`.

## Next step for you

1. Open DevTools on `https://urja-ops.flockenergy.tech`, log in with
   `operator@urja.local` / `urja-ops-2026`, and record the real login
   request/response and any internal API calls (see `PROTOCOL.md` §6).
2. Update `src/adapter/config.js` and `src/adapter/selectors.js` with the
   real values.
3. Run `npm start` and hit `/api/v1/meters` against the live portal.
