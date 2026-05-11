const { Worker } = require('worker_threads');
const path = require('path');
const EventEmitter = require('events');

class WorkerPool extends EventEmitter {
  constructor({
    workerCount = 2,
    workerScript,
    maxRetries = 3,
    sseManager,
    tasksRepository,
  }) {
    super();
    this.workerCount = workerCount;
    this.workerScript = workerScript;
    this.maxRetries = maxRetries;
    this.sseManager = sseManager;
    this.tasksRepository = tasksRepository;
    this.workers = new Map();
    this.idleWorkers = new Set();
  }

  async start() {
    for (let index = 0; index < this.workerCount; index += 1) {
      this._spawnWorker(index + 1);
    }
  }

  hasIdleWorker() {
    return this.idleWorkers.size > 0;
  }

  assignTask(task) {
    const idleIterator = this.idleWorkers.values();
    const workerId = idleIterator.next().value;
    if (!workerId) return false;

    this.idleWorkers.delete(workerId);
    const workerMeta = this.workers.get(workerId);
    workerMeta.currentTaskId = task.id;

    workerMeta.worker.postMessage({
      taskId: task.id,
      payload: task.payload,
      type: task.type,
      workerId: workerMeta.workerId,
    });
    return true;
  }

  _spawnWorker(workerId) {
    const worker = new Worker(path.resolve(this.workerScript), {
      workerData: { workerId },
    });
    const workerMeta = {
      worker,
      workerId,
      currentTaskId: null,
    };
    this.workers.set(workerId, workerMeta);
    this.idleWorkers.add(workerId);

    worker.on('message', (message) => {
      this._handleWorkerMessage(workerMeta, message);
    });

    worker.on('error', (error) => {
      this._handleWorkerError(workerMeta, error);
    });

    worker.on('exit', (code) => {
      if (code !== 0) {
        this._handleWorkerError(workerMeta, new Error(`Worker exited ${code}`));
      }
    });
  }

  async _handleWorkerMessage(workerMeta, message) {
    const { taskId, status, progress, errorMessage, workerId } = message;
    if (!taskId) return;

    if (status === 'progress') {
      await this.tasksRepository.updateTaskStatus(taskId, 'running', {
        progress,
        workerId: workerId ? `worker-${workerId}` : undefined,
      });
      this.sseManager.broadcast('task-progress', {
        taskId,
        progress,
      });
      return;
    }

    if (status === 'completed') {
      await this.tasksRepository.updateTaskStatus(taskId, 'completed', {
        progress: 100,
        completedAt: new Date(),
        workerId: workerId ? `worker-${workerId}` : undefined,
      });
      this.sseManager.broadcast('task-completed', { taskId });
      workerMeta.currentTaskId = null;
      this.idleWorkers.add(workerMeta.workerId);
      this.emit('workerAvailable');
      return;
    }

    if (status === 'failed') {
      await this.tasksRepository.updateTaskStatus(taskId, 'failed', {
        errorMessage,
      });
      await this._handleTaskFailure(taskId, errorMessage);
      workerMeta.currentTaskId = null;
      this.idleWorkers.add(workerMeta.workerId);
      this.emit('workerAvailable');
    }
  }

  async _handleWorkerError(workerMeta, error) {
    const { currentTaskId } = workerMeta;
    if (currentTaskId) {
      await this._handleTaskFailure(currentTaskId, error.message);
    }
    this.workers.delete(workerMeta.workerId);
    this.idleWorkers.delete(workerMeta.workerId);
    this._spawnWorker(workerMeta.workerId);
    this.emit('workerAvailable');
  }

  async _handleTaskFailure(taskId, errorMessage) {
    const task = await this.tasksRepository.getTaskById(taskId);
    if (!task) return;

    if (task.retry_count + 1 >= this.maxRetries) {
      await this.tasksRepository.incrementRetry(taskId);
      await this.tasksRepository.markDeadLetter(taskId, errorMessage);
      this.sseManager.broadcast('task-dead-letter', { taskId, errorMessage });
      return;
    }

    await this.tasksRepository.incrementRetry(taskId);

    await this.tasksRepository.updateTaskStatus(taskId, 'queued', {
      errorMessage,
      progress: 0,
    });
    this.sseManager.broadcast('task-retry', { taskId, errorMessage });
    this.emit('taskRetry', task);
  }
}

module.exports = WorkerPool;
