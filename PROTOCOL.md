# PROTOCOL.md — Urja Meter Ops: Protocol Discovery Notes

> **Important disclaimer:** This document was produced *without* interactive
> browser DevTools access to `https://urja-ops.flockenergy.tech`. The
> automated environment used to build this project can only issue read-only
> `GET` requests to previously-seen URLs — it cannot execute JavaScript,
> submit the login form, inspect `Set-Cookie` headers, or watch XHR/fetch
> calls the way a human with Chrome/Firefox DevTools can.
>
> Every line below is tagged:
> - **[CONFIRMED]** — observed directly by this environment.
> - **[UNVERIFIED — assumed]** — a reasonable, industry-standard guess based
>   on the visible login page and common patterns for this class of legacy
>   ops portal. **You must confirm/correct these using real DevTools** before
>   trusting the adapter in production. Section 6 tells you exactly how.

## 1. What was actually observed [CONFIRMED]

- `GET https://urja-ops.flockenergy.tech/` returns an HTTP redirect to
  `GET /login`.
- The `/login` page is server-rendered HTML containing:
  - An `Email` field
  - A `Password` field
  - A `Sign in` submit control
- No public search-engine index or cached copy of internal API routes
  (e.g. `/api/v1/meters`) was found, meaning the internal API surface, if
  any, is not discoverable without an authenticated session.

## 2. Authentication workflow [UNVERIFIED — assumed]

Assumed flow, modeled on typical server-rendered ops portals (Rails/Django/
Express+EJS style session auth):

| Step | Assumption |
|---|---|
| Login endpoint | `POST /login` |
| Content type | `application/x-www-form-urlencoded` (classic HTML form post) |
| Body fields | `email`, `password`, and possibly a hidden `_csrf` / `authenticity_token` field |
| CSRF token | Likely embedded as a hidden `<input>` on the `/login` GET response and must be scraped and replayed on `POST /login` |
| Success response | `302` redirect to `/dashboard` or `/` with a `Set-Cookie: <session-name>=...; HttpOnly` header |
| Failure response | `200` re-render of `/login` with an inline error, OR `401` |
| Session mechanism | Opaque server-side session cookie (e.g. `connect.sid`, `_urja_session`) — **not** a bearer/JWT token, since the UI is a classic form login, not an SPA with visible token storage |
| Expiry behavior | Expired/invalid session likely causes either (a) a `302` redirect back to `/login` on any protected `GET`, or (b) a `401 Unauthorized` on protected internal API routes if such routes exist |

**Action required from you:** open DevTools → Network → Preserve log →
log in with `operator@urja.local` / `urja-ops-2026` → find the `POST`
request → record the exact request body field names, the response status,
and the `Set-Cookie` header name. Then update `src/adapter/config.js`
(section 6 below) with the real values.

## 3. Internal endpoints [UNVERIFIED — assumed]

No hidden JSON API could be confirmed without a live session. The adapter is
built to support **both** possible realities and auto-detects which one is
true at runtime by inspecting `Content-Type` on first authenticated request:

| Purpose | Assumed HTML route | Assumed JSON route (if one exists) |
|---|---|---|
| List meters | `GET /meters` | `GET /api/v1/meters` |
| Meter detail | `GET /meters/:id` | `GET /api/v1/meters/:id` |
| Consumption history | `GET /meters/:id/consumption` | `GET /api/v1/meters/:id/consumption` |
| Org/network hierarchy | `GET /hierarchy` or `/network` | `GET /api/v1/hierarchy` |

The adapter (`src/adapter/legacyClient.js`) tries the JSON path first; if it
gets a non-JSON `Content-Type` back (or a 404), it falls back to fetching the
HTML page and parsing it with `cheerio`.

## 4. Data structures & anomalies [UNVERIFIED — assumed, defensively coded]

Since no real page markup was inspected, the HTML parser is written against
**configurable CSS selectors** (see `src/adapter/selectors.js`) rather than
hardcoded assumptions, so it can be pointed at the real DOM structure once
you inspect it. Documented anomalies this project defends against, because
they are near-universal in legacy portals of this type:

- Numeric-looking strings with thousands separators or trailing units
  (`"1,245.50 kWh"`) — normalized to a `float` + separate `unit` field.
- Dates in inconsistent formats (`DD/MM/YYYY` vs `YYYY-MM-DD` vs
  `"5 minutes ago"` relative strings) — normalized to ISO-8601 where
  parseable; raw string preserved in `raw_date` if not.
- Empty table cells / `&nbsp;` / stray whitespace — trimmed and coerced to
  `null`.
- Nested/merged table rows (e.g. a meter row followed by an indented
  sub-reading row) — the parser flags rows it can't classify into
  `unparsed_rows` in the response's `_meta` block rather than silently
  dropping or corrupting data.
- Duplicate meter IDs across pages (pagination overlap) — de-duplicated by
  `id` at the adapter layer.

## 5. Rate limiting / pagination [UNVERIFIED — assumed]

No evidence of rate limiting was observed (none could be tested). The
adapter assumes conservative defaults: max 5 concurrent requests to the
legacy portal, exponential backoff on `429`/`503`, and pagination handled by
following any `?page=` query param or `rel="next"` link found in the HTML if
present.

## 6. How to correct these assumptions

All assumed values live in one place: **`src/adapter/config.js`**. Update:

```js
module.exports = {
  loginPath: '/login',
  loginMethod: 'POST',
  loginFieldNames: { email: 'email', password: 'password', csrf: '_csrf' },
  loginContentType: 'form', // 'form' | 'json'
  sessionCookieName: null,  // fill in once observed, e.g. 'connect.sid'
  meterListPath: '/meters',
  meterDetailPath: '/meters/:id',
  consumptionPath: '/meters/:id/consumption',
  hierarchyPath: '/hierarchy',
  preferJsonEndpoints: true,
};
```

and the CSS selectors in `src/adapter/selectors.js` once you've viewed the
real DOM.
