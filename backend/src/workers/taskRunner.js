const { parentPort, workerData } = require('worker_threads');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

parentPort.on('message', async (message) => {
  const { taskId, workerId } = message;
  if (!taskId) return;

  try {
    const totalMs = 5000 + Math.floor(Math.random() * 25000);
    let elapsed = 0;

    while (elapsed < totalMs) {
      await sleep(2000);
      elapsed += 2000;
      const progress = Math.min(100, Math.round((elapsed / totalMs) * 100));
      parentPort.postMessage({
        taskId,
        status: 'progress',
        progress,
        workerId: workerId || workerData.workerId,
      });
    }

    parentPort.postMessage({ taskId, status: 'completed', workerId });
  } catch (error) {
    parentPort.postMessage({
      taskId,
      status: 'failed',
      errorMessage: error.message,
      workerId,
    });
  }
});
