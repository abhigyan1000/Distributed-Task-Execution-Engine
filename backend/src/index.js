const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

const tasksRouter = require('./api/tasks');
const analyticsRouter = require('./api/analytics');
const rateLimiter = require('./middleware/rateLimiter');
const apiKeyAuth = require('./middleware/apiKeyAuth');
const SseManager = require('./sse/SseManager');
const WorkerPool = require('./engine/WorkerPool');
const Scheduler = require('./engine/Scheduler');
const tasksRepository = require('./db/tasksRepository');
const logger = require('./utils/logger');

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// JSON logging middleware
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info({
      method: req.method,
      path: req.path,
      status: res.statusCode,
      duration,
      ip: req.ip,
    });
  });
  next();
});

const sseManager = new SseManager();
const workerPool = new WorkerPool({
  workerCount: Number(process.env.WORKER_COUNT || 2),
  workerScript: path.join(__dirname, 'workers', 'taskRunner.js'),
  maxRetries: Number(process.env.MAX_RETRIES || 3),
  sseManager,
  tasksRepository,
});

const scheduler = new Scheduler({
  tasksRepository,
  workerPool,
  sseManager,
  fairnessFactor: Number(process.env.FAIRNESS_FACTOR || 0.1),
});

workerPool.on('workerAvailable', () => scheduler._dispatch());
workerPool.on('taskRetry', (task) => scheduler.enqueue(task));

app.use('/api/tasks', apiKeyAuth, rateLimiter, tasksRouter({
  tasksRepository,
  scheduler,
  sseManager,
}));
app.use('/api/analytics', apiKeyAuth, rateLimiter, analyticsRouter({ tasksRepository, workerPool }));

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

const PORT = Number(process.env.PORT || 3000);

async function start() {
  await workerPool.start();
  await scheduler.initializeFromDb();
  app.listen(PORT, () => {
    logger.info(`Backend listening on port ${PORT}`);
  });
}

start().catch((error) => {
  logger.error('Failed to start server', error);
  process.exit(1);
});
