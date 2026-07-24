/**
 * Single source of truth for how we talk to the legacy Urja Meter Ops
 * portal. Every value here is derived from PROTOCOL.md.
 *
 * NOTE: Several values are UNVERIFIED ASSUMPTIONS (see PROTOCOL.md §2-3)
 * because live DevTools inspection was not available when this project was
 * generated. Update this file after you confirm the real request/response
 * shapes, and the rest of the codebase does not need to change.
 */

require('dotenv').config();

module.exports = {
  baseUrl: process.env.URJA_BASE_URL || 'https://urja-ops.flockenergy.tech',

  credentials: {
    email: process.env.URJA_EMAIL || 'operator@urja.local',
    password: process.env.URJA_PASSWORD || 'urja-ops-2026',
  },

  // --- Auth [UNVERIFIED — assumed, see PROTOCOL.md §2] ---
  loginGetPath: '/login', // GET first, to scrape a CSRF token if present
  loginPostPath: '/login',
  loginMethod: 'POST',
  loginContentType: 'form', // 'form' | 'json'
  loginFieldNames: {
    email: 'email',
    password: 'password',
    csrf: '_csrf',
  },
  // CSS selector used to scrape a hidden CSRF token from the login GET page,
  // if the portal uses one. Set to null if confirmed there is none.
  csrfInputSelector: 'input[name="_csrf"], input[name="authenticity_token"], input[name="csrf_token"]',

  // Cookie name used for the session. Left null = "don't care", the cookie
  // jar tracks whatever cookies the server sets regardless of name.
  sessionCookieName: null,

  // How to detect "you are no longer logged in" on a protected request.
  reauth: {
    triggerStatusCodes: [401, 403],
    // If the portal instead does a 200 render of the login page again,
    // detect that by looking for this marker string in the HTML body.
    loginPageMarkers: ['Sign in', 'name="password"', 'id="login-form"'],
    maxRetries: 1,
  },

  // --- Data endpoints [UNVERIFIED — assumed, see PROTOCOL.md §3] ---
  preferJsonEndpoints: true,

  endpoints: {
    metersListJson: '/api/v1/meters',
    metersListHtml: '/meters',
    meterDetailJson: '/api/v1/meters/:id',
    meterDetailHtml: '/meters/:id',
    consumptionJson: '/api/v1/meters/:id/consumption',
    consumptionHtml: '/meters/:id/consumption',
    hierarchyJson: '/api/v1/hierarchy',
    hierarchyHtml: '/hierarchy',
  },

  // --- Resilience defaults [UNVERIFIED — assumed, see PROTOCOL.md §5] ---
  http: {
    timeoutMs: 15000,
    maxConcurrent: 5,
    retry: {
      attempts: 3,
      backoffBaseMs: 500,
      retryOnStatus: [429, 502, 503, 504],
    },
  },

  cache: {
    // Short TTL cache to avoid hammering the legacy portal for repeated
    // reads of the same resource within a short window.
    meterListTtlSeconds: 30,
    meterDetailTtlSeconds: 30,
    consumptionTtlSeconds: 60,
    hierarchyTtlSeconds: 60,
  },
};
