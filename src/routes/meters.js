const { Router } = require('express');
const { requireMeterId, optionalDateRange } = require('../utils/validate');

function metersRouter(legacyClient) {
  const router = Router();

  /**
   * GET /api/v1/meters
   * List all smart meters known to the portal.
   */
  router.get('/', async (req, res) => {
    const result = await legacyClient.getMeters();
    res.json({
      data: result.meters,
      _meta: result._meta,
    });
  });

  /**
   * GET /api/v1/meters/:id
   * Fetch a single meter's details.
   */
  router.get('/:id', async (req, res) => {
    const id = requireMeterId(req);
    const result = await legacyClient.getMeterById(id);
    res.json({
      data: result.detail,
      _meta: result._meta,
    });
  });

  /**
   * GET /api/v1/meters/:id/consumption?from=&to=
   * Fetch consumption history for a meter, optionally bounded by date range.
   */
  router.get('/:id/consumption', async (req, res) => {
    const id = requireMeterId(req);
    const { from, to } = optionalDateRange(req);
    const result = await legacyClient.getConsumption(id, { from, to });
    res.json({
      data: result.readings,
      _meta: result._meta,
    });
  });

  return router;
}

module.exports = metersRouter;
