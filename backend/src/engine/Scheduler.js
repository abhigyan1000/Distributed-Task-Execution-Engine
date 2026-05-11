const PriorityQueue = require('./PriorityQueue');

class Scheduler {
  constructor({ tasksRepository, workerPool, sseManager, fairnessFactor = 0.1 }) {
    this.tasksRepository = tasksRepository;
    this.workerPool = workerPool;
    this.sseManager = sseManager;
    this.queue = new PriorityQueue({ fairnessFactor });
  }

  async enqueue(task) {
    const depthByClient = await this.tasksRepository.getQueueDepthByClient();
    const depthMap = new Map(
      depthByClient.map((row) => [row.clientApiKey, row.queuedCount])
    );

    const clientDepth = depthMap.get(task.client_api_key) || 0;
    this.queue.enqueue(task, clientDepth);
    this._dispatch();
  }

  async initializeFromDb() {
    const tasks = await this.tasksRepository.getTasks({
      status: 'queued',
      limit: 500,
      offset: 0,
    });
    const depthByClient = await this.tasksRepository.getQueueDepthByClient();
    const depthMap = new Map(
      depthByClient.map((row) => [row.clientApiKey, row.queuedCount])
    );

    tasks.forEach((task) => {
      const clientDepth = depthMap.get(task.client_api_key) || 0;
      this.queue.enqueue(task, clientDepth);
    });
    this._dispatch();
  }

  cancel(taskId) {
    return this.queue.removeById(taskId);
  }

  _dispatch() {
    while (this.queue.size() > 0 && this.workerPool.hasIdleWorker()) {
      const item = this.queue.dequeue();
      if (!item) return;

      const task = item.task;
      if (task.status === 'cancelled') {
        continue;
      }
      const now = new Date();
      this.tasksRepository.updateTaskStatus(task.id, 'running', {
        startedAt: now,
      });
      this.sseManager.broadcast('task-started', { taskId: task.id });
      this.workerPool.assignTask(task);
    }
  }
}

module.exports = Scheduler;
