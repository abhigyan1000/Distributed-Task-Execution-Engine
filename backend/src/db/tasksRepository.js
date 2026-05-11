const { pool } = require('./pool');

async function createTask({
  type,
  priority,
  payload,
  clientApiKey,
  status,
}) {
  const [result] = await pool.execute(
    `INSERT INTO tasks
      (type, priority, payload, status, client_api_key, progress, retry_count, is_dead_lettered)
     VALUES (:type, :priority, :payload, :status, :clientApiKey, 0, 0, 0)`,
    {
      type,
      priority,
      payload: JSON.stringify(payload),
      status,
      clientApiKey,
    }
  );

  return result.insertId;
}

async function updateTaskStatus(id, status, extra = {}) {
  const fields = ['status = :status'];
  const params = { status, id };

  if (typeof extra.progress === 'number') {
    fields.push('progress = :progress');
    params.progress = extra.progress;
  }

  if (extra.workerId) {
    fields.push('worker_id = :workerId');
    params.workerId = extra.workerId;
  }

  if (extra.startedAt) {
    fields.push('started_at = :startedAt');
    params.startedAt = extra.startedAt;
  }

  if (extra.completedAt) {
    fields.push('completed_at = :completedAt');
    params.completedAt = extra.completedAt;
  }

  if (extra.errorMessage) {
    fields.push('error_message = :errorMessage');
    params.errorMessage = extra.errorMessage;
  }

  if (typeof extra.isDeadLettered === 'number') {
    fields.push('is_dead_lettered = :isDeadLettered');
    params.isDeadLettered = extra.isDeadLettered;
  }

  await pool.execute(
    `UPDATE tasks SET ${fields.join(', ')} WHERE id = :id`,
    params
  );
}

async function incrementRetry(id) {
  await pool.execute(
    `UPDATE tasks SET retry_count = retry_count + 1 WHERE id = :id`,
    { id }
  );
}

async function cancelTask(id) {
  const [result] = await pool.execute(
    `UPDATE tasks SET status = 'cancelled' WHERE id = :id AND status = 'queued'`,
    { id }
  );
  return result.affectedRows > 0;
}

async function markDeadLetter(id, errorMessage) {
  await pool.execute(
    `UPDATE tasks
     SET status = 'dead_letter', is_dead_lettered = 1, error_message = :errorMessage
     WHERE id = :id`,
    { id, errorMessage }
  );
}

async function getTasks({ status, limit, offset, clientApiKey, priority, type, dateFrom, dateTo }) {
  const conditions = [];
  const params = { limit, offset };

  if (status) {
    conditions.push('status = :status');
    params.status = status;
  }

  if (clientApiKey) {
    conditions.push('client_api_key = :clientApiKey');
    params.clientApiKey = clientApiKey;
  }

  if (priority) {
    conditions.push('priority = :priority');
    params.priority = priority;
  }

  if (type) {
    conditions.push('type = :type');
    params.type = type;
  }

  if (dateFrom) {
    conditions.push('created_at >= :dateFrom');
    params.dateFrom = dateFrom;
  }

  if (dateTo) {
    conditions.push('created_at <= :dateTo');
    params.dateTo = dateTo;
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(' AND ')}`
    : '';

  const [rows] = await pool.execute(
    `SELECT id, type, priority, payload, status, client_api_key, progress,
            retry_count, worker_id, created_at, started_at, completed_at,
            error_message, is_dead_lettered
     FROM tasks
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT :limit OFFSET :offset`,
    params
  );

  return rows.map((row) => ({
    ...row,
    payload: row.payload ? JSON.parse(row.payload) : null,
  }));
}

async function getTaskById(id) {
  const [rows] = await pool.execute(
    `SELECT * FROM tasks WHERE id = :id`,
    { id }
  );
  if (!rows.length) return null;
  const row = rows[0];
  return {
    ...row,
    payload: row.payload ? JSON.parse(row.payload) : null,
  };
}

async function getQueueDepthByClient() {
  const [rows] = await pool.execute(
    `SELECT client_api_key AS clientApiKey, COUNT(*) AS queuedCount
     FROM tasks
     WHERE status = 'queued'
     GROUP BY client_api_key`,
    {}
  );
  return rows;
}

async function getAnalyticsSummary() {
  const [avgByType] = await pool.execute(
    `SELECT type,
            AVG(TIMESTAMPDIFF(SECOND, started_at, completed_at)) AS avgExecutionSeconds,
            COUNT(*) AS total
     FROM tasks
     WHERE status = 'completed' AND started_at IS NOT NULL AND completed_at IS NOT NULL
     GROUP BY type`,
    {}
  );

  const [failureRates] = await pool.execute(
    `SELECT type,
            SUM(CASE WHEN status IN ('failed', 'dead_letter') THEN 1 ELSE 0 END) AS failures,
            COUNT(*) AS total
     FROM tasks
     GROUP BY type`,
    {}
  );

  const [throughput] = await pool.execute(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d %H:00:00') AS bucket,
            COUNT(*) AS total
     FROM tasks
     GROUP BY bucket
     ORDER BY bucket DESC
     LIMIT 24`,
    {}
  );

  const [waitTimes] = await pool.execute(
    `SELECT TIMESTAMPDIFF(SECOND, created_at, started_at) AS waitSeconds
     FROM tasks
     WHERE started_at IS NOT NULL
     ORDER BY created_at DESC
     LIMIT 500`,
    {}
  );

  return {
    avgByType,
    failureRates,
    throughput: throughput.reverse(),
    waitTimes,
  };
}

module.exports = {
  createTask,
  updateTaskStatus,
  incrementRetry,
  cancelTask,
  markDeadLetter,
  getTasks,
  getTaskById,
  getQueueDepthByClient,
  getAnalyticsSummary,
};
