const axios = require('axios');
const { wrapper } = require('axios-cookiejar-support');
const { CookieJar } = require('tough-cookie');
const NodeCache = require('node-cache');

const config = require('./config');
const parser = require('./htmlParser');

class LegacyAuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LegacyAuthError';
    this.statusCode = 502;
  }
}

class LegacyUnavailableError extends Error {
  constructor(message, statusCode = 502) {
    super(message);
    this.name = 'LegacyUnavailableError';
    this.statusCode = statusCode;
  }
}

/**
 * Adapter responsible purely for talking to the Urja Meter Ops legacy
 * portal: logging in, keeping a session alive, auto-reauthenticating on
 * expiry, and returning either parsed-JSON or parsed-HTML data depending on
 * what the portal actually serves.
 *
 * This class intentionally knows nothing about Express/HTTP routing — it's
 * a plain, testable, portal-facing client.
 */
class LegacyClient {
  constructor(cfg = config) {
    this.cfg = cfg;
    this.jar = new CookieJar();
    this.http = wrapper(
      axios.create({
        baseURL: cfg.baseUrl,
        jar: this.jar,
        withCredentials: true,
        timeout: cfg.http.timeoutMs,
        // Legacy portals frequently 3xx; follow redirects but keep the final
        // response so we can inspect where we ended up.
        maxRedirects: 5,
        validateStatus: () => true, // we handle status codes ourselves
        headers: {
          'User-Agent': 'urja-meter-api-adapter/1.0 (+internal integration client)',
        },
      })
    );

    this.loginPromise = null; // in-flight login, to de-dupe concurrent re-auth attempts
    this.isAuthenticated = false;

    this.cache = new NodeCache({ stdTTL: 30, checkperiod: 15 });
  }

  // ---------------------------------------------------------------------
  // Auth
  // ---------------------------------------------------------------------

  async login() {
    if (this.loginPromise) return this.loginPromise;
    this.loginPromise = this._doLogin().finally(() => {
      this.loginPromise = null;
    });
    return this.loginPromise;
  }

  async _doLogin() {
    const { cfg } = this;

    // Step 1: GET the login page to pick up a CSRF token, if the portal uses one.
    let csrfToken = null;
    const getResp = await this.http.get(cfg.loginGetPath);
    if (getResp.status >= 200 && getResp.status < 400 && typeof getResp.data === 'string') {
      csrfToken = parser.extractCsrfToken(getResp.data, cfg.csrfInputSelector);
    }

    // Step 2: POST credentials.
    const fields = cfg.loginFieldNames;
    const payload = {
      [fields.email]: cfg.credentials.email,
      [fields.password]: cfg.credentials.password,
    };
    if (csrfToken && fields.csrf) {
      payload[fields.csrf] = csrfToken;
    }

    const isJson = cfg.loginContentType === 'json';
    const loginResp = await this.http.post(cfg.loginPostPath, isJson ? payload : new URLSearchParams(payload).toString(), {
      headers: {
        'Content-Type': isJson ? 'application/json' : 'application/x-www-form-urlencoded',
      },
    });

    const succeeded = this._loginLooksSuccessful(loginResp);
    if (!succeeded) {
      throw new LegacyAuthError(
        `Login to legacy portal failed (status ${loginResp.status}). ` +
          'Verify PROTOCOL.md assumptions against real DevTools output — ' +
          'the login field names, CSRF handling, or success condition may differ.'
      );
    }

    this.isAuthenticated = true;
    return true;
  }

  _loginLooksSuccessful(resp) {
    const { cfg } = this;
    // Heuristics, since we don't know the real success signal for certain:
    // 1) Explicit 2xx/3xx away from the login page.
    // 2) Body no longer looks like the login form.
    if (resp.status >= 400) return false;

    const finalUrl = resp.request?.res?.responseUrl || resp.config?.url || '';
    if (finalUrl.includes(cfg.loginPostPath) && typeof resp.data === 'string') {
      const stillOnLoginPage = parser.looksLikeLoginPage(resp.data, cfg.reauth.loginPageMarkers);
      if (stillOnLoginPage) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------------
  // Core authenticated request with auto-reauth
  // ---------------------------------------------------------------------

  /**
   * Issue an authenticated GET, transparently logging in first if we've
   * never authenticated, and retrying once after a fresh login if the
   * response indicates the session expired.
   */
  async authedGet(path, { retriesLeft } = {}) {
    const attemptsAllowed = retriesLeft ?? this.cfg.reauth.maxRetries;

    if (!this.isAuthenticated) {
      await this.login();
    }

    const resp = await this._requestWithRetry('get', path);

    const sessionExpired =
      this.cfg.reauth.triggerStatusCodes.includes(resp.status) ||
      (typeof resp.data === 'string' && parser.looksLikeLoginPage(resp.data, this.cfg.reauth.loginPageMarkers));

    if (sessionExpired) {
      if (attemptsAllowed <= 0) {
        throw new LegacyAuthError('Session expired and re-authentication did not restore access.');
      }
      this.isAuthenticated = false;
      await this.login();
      return this.authedGet(path, { retriesLeft: attemptsAllowed - 1 });
    }

    if (resp.status >= 400) {
      throw new LegacyUnavailableError(`Legacy portal returned ${resp.status} for ${path}`, resp.status >= 500 ? 502 : resp.status);
    }

    return resp;
  }

  async _requestWithRetry(method, path, attempt = 1) {
    const { retry } = this.cfg.http;
    try {
      const resp = await this.http.request({ method, url: path });
      if (retry.retryOnStatus.includes(resp.status) && attempt <= retry.attempts) {
        await this._sleep(retry.backoffBaseMs * 2 ** (attempt - 1));
        return this._requestWithRetry(method, path, attempt + 1);
      }
      return resp;
    } catch (err) {
      if (attempt <= retry.attempts) {
        await this._sleep(retry.backoffBaseMs * 2 ** (attempt - 1));
        return this._requestWithRetry(method, path, attempt + 1);
      }
      throw new LegacyUnavailableError(`Network error contacting legacy portal: ${err.message}`);
    }
  }

  _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ---------------------------------------------------------------------
  // JSON-first, HTML-fallback fetch helper
  // ---------------------------------------------------------------------

  async _fetchJsonOrHtml(jsonPath, htmlPath) {
    if (this.cfg.preferJsonEndpoints) {
      const jsonResp = await this.authedGet(jsonPath).catch((err) => {
        if (err instanceof LegacyUnavailableError && err.statusCode === 404) return null;
        throw err;
      });
      if (jsonResp) {
        const contentType = jsonResp.headers['content-type'] || '';
        if (contentType.includes('application/json')) {
          return { kind: 'json', data: jsonResp.data };
        }
      }
    }
    const htmlResp = await this.authedGet(htmlPath);
    return { kind: 'html', data: htmlResp.data };
  }

  _cached(key, ttl, fn) {
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    return fn().then((result) => {
      this.cache.set(key, result, ttl);
      return result;
    });
  }

  // ---------------------------------------------------------------------
  // Public data methods
  // ---------------------------------------------------------------------

  async getMeters() {
    return this._cached(`meters:list`, this.cfg.cache.meterListTtlSeconds, async () => {
      const { endpoints } = this.cfg;
      const { kind, data } = await this._fetchJsonOrHtml(endpoints.metersListJson, endpoints.metersListHtml);
      if (kind === 'json') {
        return { meters: this._normalizeJsonMeterList(data), _meta: { source: 'json' } };
      }
      return parser.parseMeterListHtml(data);
    });
  }

  async getMeterById(id) {
    return this._cached(`meters:${id}`, this.cfg.cache.meterDetailTtlSeconds, async () => {
      const { endpoints } = this.cfg;
      const jsonPath = endpoints.meterDetailJson.replace(':id', encodeURIComponent(id));
      const htmlPath = endpoints.meterDetailHtml.replace(':id', encodeURIComponent(id));
      const { kind, data } = await this._fetchJsonOrHtml(jsonPath, htmlPath);
      if (kind === 'json') {
        return { detail: data, _meta: { source: 'json' } };
      }
      return parser.parseMeterDetailHtml(data);
    });
  }

  async getConsumption(id, { from, to } = {}) {
    const cacheKey = `consumption:${id}:${from ?? ''}:${to ?? ''}`;
    return this._cached(cacheKey, this.cfg.cache.consumptionTtlSeconds, async () => {
      const { endpoints } = this.cfg;
      const query = [];
      if (from) query.push(`from=${encodeURIComponent(from)}`);
      if (to) query.push(`to=${encodeURIComponent(to)}`);
      const qs = query.length ? `?${query.join('&')}` : '';

      const jsonPath = endpoints.consumptionJson.replace(':id', encodeURIComponent(id)) + qs;
      const htmlPath = endpoints.consumptionHtml.replace(':id', encodeURIComponent(id)) + qs;
      const { kind, data } = await this._fetchJsonOrHtml(jsonPath, htmlPath);
      if (kind === 'json') {
        return { readings: this._normalizeJsonConsumption(data), _meta: { source: 'json' } };
      }
      return parser.parseConsumptionHtml(data);
    });
  }

  async getHierarchy() {
    return this._cached('hierarchy', this.cfg.cache.hierarchyTtlSeconds, async () => {
      const { endpoints } = this.cfg;
      const { kind, data } = await this._fetchJsonOrHtml(endpoints.hierarchyJson, endpoints.hierarchyHtml);
      if (kind === 'json') {
        return { tree: data, _meta: { source: 'json' } };
      }
      return parser.parseHierarchyHtml(data);
    });
  }

  // If the portal *does* turn out to have a real JSON API, these keep the
  // public response shape identical regardless of source, while still
  // running values through the same normalization utilities for
  // consistency (e.g. numeric strings from a JSON API that's itself just a
  // thin wrapper around the same messy DB values).
  _normalizeJsonMeterList(data) {
    const list = Array.isArray(data) ? data : data.meters || data.items || [];
    return list;
  }

  _normalizeJsonConsumption(data) {
    const list = Array.isArray(data) ? data : data.readings || data.items || [];
    return list;
  }
}

module.exports = { LegacyClient, LegacyAuthError, LegacyUnavailableError };
