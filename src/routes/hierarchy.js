const { Router } = require('express');

function hierarchyRouter(legacyClient) {
  const router = Router();

  /**
   * GET /api/v1/hierarchy
   * (Optional extension) Retrieve the organized network/org tree.
   */
  router.get('/', async (req, res) => {
    const result = await legacyClient.getHierarchy();
    res.json({
      data: result.tree,
      _meta: result._meta,
    });
  });

  return router;
}

module.exports = hierarchyRouter;
