const rateState = new Map();

const WINDOW_MS = 60 * 1000;
const MAX_TASKS = Number(process.env.RATE_LIMIT_PER_MINUTE || 10);

function rateLimiter(req, res, next) {
  const apiKey = req.clientApiKey;
  if (!apiKey) {
    return res.status(401).json({ error: 'Missing API key' });
  }

  const now = Date.now();
  const timestamps = rateState.get(apiKey) || [];
  const recent = timestamps.filter((ts) => now - ts < WINDOW_MS);
  if (recent.length >= MAX_TASKS) {
    return res.status(429).json({ error: 'Rate limit exceeded' });
  }

  recent.push(now);
  rateState.set(apiKey, recent);
  return next();
}

module.exports = rateLimiter;
