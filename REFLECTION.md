# REFLECTION.md

## What assumptions did you make, and why?

The single biggest assumption cascades from one constraint: **I could not
perform live DevTools reconnaissance against `urja-ops.flockenergy.tech`.**
My tooling can only issue read-only GET requests to URLs already surfaced
in the conversation/search results — no JavaScript execution, no POST-based
login, no cookie/header inspection the way a human would with Chrome
DevTools. I confirmed the portal exists and that `/login` renders an
Email/Password form, and nothing more.

From there, every protocol detail (login field names, CSRF handling,
session cookie name, whether a hidden JSON API exists, the real HTML
structure of the meter tables) is a **reasoned guess based on common
patterns** for this class of server-rendered ops portal, not an observed
fact. I chose to make that guess *safe to be wrong* rather than pretend
certainty: all assumptions live in two files (`config.js`, `selectors.js`),
every one is flagged `[UNVERIFIED — assumed]` in `PROTOCOL.md`, and the
adapter is written defensively (multiple selector candidates, "don't drop
unparseable rows, surface them" behavior, auto-reauth on *any* plausible
expiry signal) so that pointing it at the real portal is a config edit, not
a rewrite.

I also assumed cookie-session auth over bearer/JWT, based on the login page
being a classic server form rather than an SPA — a reasonable but genuinely
uncertain inference.

## What was the most difficult part?

Working productively under the "no live inspection" constraint. The
temptation with this kind of exercise is to either (a) silently pretend to
have inspected a real network tab and fabricate a totally specific-sounding
protocol, or (b) refuse to build anything until the details are confirmed.
Both felt wrong: (a) would hand you a document that *looks* verified but
isn't, which is worse than useless for someone who'll trust it; (b) would
waste the value of having a working scaffold ready the moment you *do* have
the real details. The difficult part was building something genuinely
useful and testable *despite* the uncertainty, while being unambiguous
about where the uncertainty lives.

A close second: writing an HTML table parser that's forgiving of legacy
markup quirks (colspan'd footer rows, missing cells, `&nbsp;`-only cells)
without silently mangling data. The colspan case actually caught a real bug
during testing — see below.

## What mistakes occurred, and how were they caught?

While writing unit tests against a fixture HTML table that included a
colspan'd footer row (`<td colspan="5">Some unrelated footer note</td>`),
the parser initially misclassified it as a real data row and stuffed the
footer text into the `meterId` field, because it only checked "does this
row have any `<td>` cells" rather than "does this row's cell count/shape
actually match the header." The test suite (`htmlParser.test.js`) caught
this immediately — `2 !== 3` on expected meter count. Fixed by explicitly
detecting `colspan` attributes and routing those rows to `unparsedRows`
instead of attempting to map them onto columns. This is exactly the kind of
bug that would have silently corrupted real data in production, which is
why the parser design principle became "never guess past a colspan," and
more generally "when in doubt, surface as unparsed rather than misassign."

## What would you improve given more time / real access?

1. **Do the actual DevTools reconnaissance** — this is the real blocker.
   Everything downstream of it (field names, real JSON-vs-HTML question,
   real selectors) is currently a placeholder good enough to build and test
   *around*, not a verified integration.
2. **Contract tests against recorded fixtures.** Once real HTML/JSON
   samples are available, I'd capture them as fixtures (with credentials
   scrubbed) and replace my synthetic fixtures, so the test suite validates
   against reality instead of my best guess at reality.
3. **Pagination.** I stubbed a `nextLinkSelector` hook but didn't wire full
   auto-pagination for `getMeters()`/`getConsumption()`, since I don't know
   whether the portal paginates by page number, offset, or infinite-scroll
   XHR — guessing this in detail felt lower-value than flagging it clearly.
4. **Rate-limit-aware backoff tuned to the real portal**, once its actual
   behavior under load is observed, instead of generic exponential backoff.
5. **A lightweight API key layer** in front of this wrapper API itself, if
   it's ever exposed beyond localhost/internal network.
