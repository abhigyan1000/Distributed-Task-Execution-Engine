const express = require('express');

function tasksRouter({ tasksRepository, scheduler, sseManager }) {
  const router = express.Router();

  router.post('/', async (req, res) => {
    const { type, priority, payload } = req.body;
    if (!type || !priority) {
      return res.status(400).json({ error: 'type and priority are required' });
    }

    const id = await tasksRepository.createTask({
      type,
      priority: Number(priority),
      payload: payload || {},
      clientApiKey: req.clientApiKey,
      status: 'queued',
    });

    const task = await tasksRepository.getTaskById(id);
    if (task) {
      await scheduler.enqueue(task);
    }

    sseManager.broadcast('task-queued', { taskId: id });
    return res.status(201).json({ id });
  });

  router.delete('/:id', async (req, res) => {
    const taskId = Number(req.params.id);
    const updated = await tasksRepository.cancelTask(taskId);
    scheduler.cancel(taskId);
    if (!updated) {
      return res.status(404).json({ error: 'Task not found or not queued' });
    }
    sseManager.broadcast('task-cancelled', { taskId });
    return res.json({ status: 'cancelled' });
  });

  router.get('/', async (req, res) => {
    const { status, limit = 50, offset = 0 } = req.query;
    const tasks = await tasksRepository.getTasks({
      status,
      limit: Number(limit),
      offset: Number(offset),
      clientApiKey: req.query.clientApiKey,
    });
    return res.json({ tasks });
  });

  router.get('/sse', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const clientId = sseManager.addClient(res);
    res.write('event: connected\n');
    res.write('data: {}\n\n');

    req.on('close', () => {
      sseManager.removeClient(clientId);
    });
  });

  router.post('/:id/retry', async (req, res) => {
    const taskId = Number(req.params.id);
    const task = await tasksRepository.getTaskById(taskId);
    if (!task || task.status !== 'dead_letter') {
      return res.status(404).json({ error: 'Task not found or not dead-lettered' });
    }
    await tasksRepository.updateTaskStatus(taskId, 'queued', {
      isDeadLettered: 0,
      errorMessage: null,
    });
    await scheduler.enqueue({ ...task, status: 'queued' });
    sseManager.broadcast('task-requeued', { taskId });
    return res.json({ status: 'requeued' });
  });

  return router;
}

module.exports = tasksRouter;
