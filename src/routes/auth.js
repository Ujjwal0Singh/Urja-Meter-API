const { Router } = require('express');

function authRouter(legacyClient) {
  const router = Router();

  /**
   * POST /api/v1/auth/login
   * Session management against the legacy portal is normally automatic
   * (every data route logs in transparently on first use and re-logs-in on
   * expiry). This endpoint exists for operators who want to explicitly
   * warm the session / verify credentials are working, e.g. from a health
   * dashboard or CI smoke test.
   */
  router.post('/login', async (req, res) => {
    await legacyClient.login();
    res.json({ data: { authenticated: true } });
  });

  return router;
}

module.exports = authRouter;
