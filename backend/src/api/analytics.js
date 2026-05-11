const express = require('express');

function analyticsRouter({ tasksRepository, workerPool }) {
  const router = express.Router();

  router.get('/summary', async (req, res) => {
    const summary = await tasksRepository.getAnalyticsSummary();
    return res.json(summary);
  });

  router.get('/workers', (req, res) => {
    if (!workerPool) {
      return res.json({ workerCount: 0, idleCount: 0, busyCount: 0, utilization: 0 });
    }
    const workerCount = workerPool.workerCount || 0;
    const idleCount = workerPool.idleWorkers?.size || 0;
    const busyCount = workerCount - idleCount;
    const utilization = workerCount > 0 ? Math.round((busyCount / workerCount) * 100) : 0;
    return res.json({ workerCount, idleCount, busyCount, utilization });
  });

  return router;
}

module.exports = analyticsRouter;
