const { LegacyAuthError, LegacyUnavailableError } = require('../adapter/legacyClient');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  req.log?.error({ err }, 'request failed');

  if (err instanceof LegacyAuthError) {
    return res.status(502).json({
      error: {
        code: 'LEGACY_AUTH_FAILED',
        message: 'Could not authenticate with the legacy Urja portal.',
        detail: err.message,
      },
    });
  }

  if (err instanceof LegacyUnavailableError) {
    return res.status(err.statusCode || 502).json({
      error: {
        code: 'LEGACY_UPSTREAM_ERROR',
        message: 'The legacy Urja portal returned an error or is unavailable.',
        detail: err.message,
      },
    });
  }

  if (err.statusCode) {
    return res.status(err.statusCode).json({ error: { code: err.code || 'ERROR', message: err.message } });
  }

  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' },
  });
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
}

module.exports = { errorHandler, notFoundHandler };
