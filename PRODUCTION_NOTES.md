# Production Implementation Notes

## What Would Change for Production

### 1. Task Queue Persistence
**Current**: In-memory PriorityQueue (heap)
**Problem**: 
- Tasks in flight lost if backend crashes
- Cannot scale horizontally (no shared queue)
- Rate limiting state lost on restart

**Production Solution**:
```javascript
// Use Redis Streams instead of in-memory heap
const redis = require('redis');
const client = redis.createClient({ host: process.env.REDIS_HOST });

// Enqueue
await client.xadd('task:queue', '*', 'task_id', id, 'priority', priority, 'client', clientApiKey);

// Dequeue with priority
const tasks = await client.xread({ key: 'task:queue', count: 1 });

// This ensures all backend instances share the same queue
```

**Trade-off**: Additional Redis infrastructure complexity but enables true horizontal scaling.

### 2. Rate Limiting Persistence
**Current**: In-memory Map (resets on restart)
**Problem**:
- Malicious clients can bypass limits by causing restarts
- Inconsistent across multiple backend instances

**Production Solution**:
```javascript
// Use Redis SET with TTL
async function checkRateLimit(apiKey) {
  const key = `rate_limit:${apiKey}`;
  const current = await redis.get(key) || 0;
  
  if (current >= MAX_TASKS) return false;
  
  const ttl = await redis.ttl(key);
  if (ttl === -1) {
    await redis.expire(key, 60);  // Set 60s expiry
  }
  
  await redis.incr(key);
  return true;
}
```

**Trade-off**: Adds Redis dependency but survives restarts and scales across instances.

### 3. Worker State Management
**Current**: In-memory Map of worker threads
**Problem**:
- Cannot distribute work to workers on other machines
- No failover if one backend instance dies

**Production Solution**:
```javascript
// Use task affinity: hash(taskId) % numWorkers determines which instance handles it
// Or implement distributed worker pool via job queue

// Option A: Task Affinity
const targetInstance = hash(taskId) % numBackendInstances;
const worker = workersByInstance[targetInstance];

// Option B: Central Job Queue (RabbitMQ)
// Backend instances get jobs from queue, execute locally
// Maintains local worker pool but gets work from central source
```

**Trade-off**: More complex orchestration but enables true distributed execution.

### 4. SSE Broadcasting
**Current**: In-memory clientMap in each backend instance
**Problem**:
- Only clients connected to that instance get events
- Cannot share events across multiple backend instances

**Production Solution**:
```javascript
// Use Redis Pub/Sub
const redis = require('redis');
const publisher = redis.createClient();
const subscriber = redis.createClient();

// On task event, publish
await publisher.publish('task:events', JSON.stringify({
  taskId, status, progress
}));

// Each backend subscribes
subscriber.subscribe('task:events', (message) => {
  const { taskId, status, progress } = JSON.parse(message);
  // Broadcast to all connected clients on this instance
  for (const res of this.clients.values()) {
    res.write(`event: task-${status}\n`);
    res.write(`data: {"taskId":${taskId},"progress":${progress}}\n\n`);
  }
});
```

**Trade-off**: Redis adds infrastructure but enables real-time updates across distributed backend.

### 5. Database Connection Pooling
**Current**: Single connection pool (default 10)
**Problem**:
- Pool can be exhausted under high load
- No connection reuse optimization

**Production Solution**:
```javascript
// Increase pool size, add retry logic
const pool = mysql.createPool({
  connectionLimit: process.env.DB_POOL_SIZE || 50,
  enableKeepAlive: true,
  keepAliveInitialDelayMs: 0,
  waitForConnections: true,
  queueLimit: 0,
  host: process.env.DB_HOST,
  // ... other config
});

// Add retry logic for pool exhaustion
async function executeWithRetry(query, params, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await pool.execute(query, params);
    } catch (err) {
      if (err.code === 'PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR' && i < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, i)));
        continue;
      }
      throw err;
    }
  }
}
```

**Trade-off**: Slightly higher resource usage for better resilience.

### 6. Structured Logging & Monitoring
**Current**: Winston logs to file + console
**Problem**:
- Logs scattered across multiple instances
- Hard to search/correlate across requests
- No real-time alerting

**Production Solution**:
```javascript
// Use ELK Stack (Elasticsearch, Logstash, Kibana) or CloudWatch

// Option A: ELK
const winston = require('winston');
const ElasticsearchTransport = require('winston-elasticsearch');

logger.add(new ElasticsearchTransport({
  level: 'info',
  clientOpts: { hosts: [process.env.ELASTICSEARCH_URL] },
}));

// Option B: AWS CloudWatch
const WinstonCloudWatch = require('winston-cloudwatch');

logger.add(new WinstonCloudWatch({
  logGroupName: '/task-engine/backend',
  logStreamName: `instance-${process.env.INSTANCE_ID}`,
}));

// Add request tracing
const requestId = req.header('x-request-id') || generateUUID();
logger.info('Processing task', { requestId, taskId, priority });
```

**Trade-off**: External logging infrastructure but enables production-grade observability.

### 7. Security Hardening
**Current**: Static API keys, no encryption
**Problem**:
- API keys in plain text in requests
- No authentication beyond key header
- No rate limiting on SSE (DOS attack vector)

**Production Solution**:
```javascript
// OAuth 2.0 with Bearer tokens
const passport = require('passport');
const BearerStrategy = require('passport-http-bearer');

passport.use(new BearerStrategy(async (token, done) => {
  try {
    const user = await validateToken(token);
    done(null, user);
  } catch (err) {
    done(err);
  }
}));

app.use(passport.authenticate('bearer', { session: false }));

// Encrypt sensitive data in database
const crypto = require('crypto');
function encryptPayload(payload) {
  const cipher = crypto.createCipher('aes-256-cbc', process.env.ENCRYPTION_KEY);
  return cipher.update(payload, 'utf8', 'hex') + cipher.final('hex');
}

// Rate limit per user/API key globally (across instances)
const redisRateLimiter = new (require('express-rate-limit'))({
  store: new (require('rate-limit-redis'))({
    client: redis,
    prefix: 'rate_limit:',
  }),
  windowMs: 60 * 1000,
  max: 10,
});

app.use(redisRateLimiter);
```

**Trade-off**: More complex auth but prevents unauthorized access and abuse.

### 8. Error Handling & Observability
**Current**: Basic error logging, no detailed traces
**Problem**:
- Difficult to debug production issues
- No visibility into slow requests
- Unhandled rejections crash worker threads

**Production Solution**:
```javascript
// Add OpenTelemetry tracing
const opentelemetry = require('@opentelemetry/api');
const { BasicTracerProvider } = require('@opentelemetry/tracing');

const tracer = opentelemetry.trace.getTracer('task-engine');

app.use((req, res, next) => {
  const span = tracer.startSpan('http_request', {
    attributes: { method: req.method, path: req.path },
  });
  
  res.on('finish', () => {
    span.setAttributes({ status: res.statusCode });
    span.end();
  });
  
  next();
});

// Capture unhandled rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled rejection', { reason, promise });
  // Alert ops team, possibly restart
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, graceful shutdown');
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});
```

**Trade-off**: OpenTelemetry adds instrumentation but provides production-grade observability.

### 9. Retry & Backoff Strategy
**Current**: Immediate retry on failure
**Problem**:
- Can cascade failures (if database is down, all retries fail immediately)
- No jitter (thundering herd effect)

**Production Solution**:
```javascript
// Exponential backoff with jitter
async function executeWithBackoff(fn, maxRetries = 3) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === maxRetries - 1) throw err;
      
      // Exponential backoff: 1s, 2s, 4s...
      const delay = Math.pow(2, attempt) * 1000;
      // Add jitter: ±25%
      const jitter = Math.random() * delay * 0.5 - delay * 0.25;
      const finalDelay = delay + jitter;
      
      logger.warn(`Retry attempt ${attempt + 1} after ${finalDelay}ms`, { error: err.message });
      await new Promise(resolve => setTimeout(resolve, finalDelay));
    }
  }
}

// Circuit breaker pattern for database
const CircuitBreaker = require('opossum');
const queryCircuit = new CircuitBreaker(async (sql, params) => {
  return pool.execute(sql, params);
}, {
  timeout: 5000,
  errorThresholdPercentage: 50,
  resetTimeout: 30000,
});

queryCircuit.on('open', () => {
  logger.error('Database circuit breaker OPEN - requests will fail fast');
});
```

**Trade-off**: More complex error handling but prevents cascading failures.

### 10. Task Timeout Enforcement
**Current**: No timeout, tasks run until completion or crash
**Problem**:
- Stuck tasks hold workers indefinitely
- Memory leaks possible
- No SLA enforcement

**Production Solution**:
```javascript
// Timeout per task type
const TASK_TIMEOUTS = {
  image: 60 * 1000,      // 1 minute
  report: 300 * 1000,    // 5 minutes
  etl: 3600 * 1000,      // 1 hour
};

class WorkerPool {
  assignTask(task) {
    const timeoutMs = TASK_TIMEOUTS[task.type] || 300000;
    
    const timeoutHandle = setTimeout(() => {
      logger.warn(`Task ${task.id} exceeded timeout`, { timeout: timeoutMs });
      // Terminate worker
      worker.terminate();
      // Mark task as failed and retry
      this._handleTaskFailure(task.id, 'Task timeout exceeded');
    }, timeoutMs);
    
    // ... send to worker
  }
}
```

**Trade-off**: May kill long-running but valid tasks; requires careful timeout tuning per task type.

## Summary: Production Checklist

- [ ] Replace in-memory queue with Redis/RabbitMQ
- [ ] Persist rate limiting state in Redis
- [ ] Implement distributed worker pools or task affinity
- [ ] Add Redis Pub/Sub for SSE broadcasting
- [ ] Increase database connection pool
- [ ] Integrate with ELK Stack or CloudWatch for centralized logging
- [ ] Implement OAuth 2.0 or mTLS for security
- [ ] Add OpenTelemetry for distributed tracing
- [ ] Implement circuit breaker for database failures
- [ ] Add exponential backoff with jitter for retries
- [ ] Enforce per-task-type timeouts
- [ ] Graceful shutdown on SIGTERM
- [ ] Set up alerting (PagerDuty, Slack) for critical errors
- [ ] Implement database migration strategy (Flyway, Liquibase)
- [ ] Add request/response schema validation (Joi, Zod)
- [ ] Set up load testing before production (k6, wrk)
- [ ] Document SLAs and runbooks
- [ ] Implement backup and disaster recovery for MySQL
- [ ] Use Kubernetes or Docker Swarm for orchestration
- [ ] Set up CI/CD pipeline with automated testing

## Estimated Effort

- Queue persistence: 1-2 days
- Rate limiter + SSE broadcast: 1 day
- Security hardening: 2-3 days
- Logging & monitoring: 2 days
- Retry strategy & timeout: 1 day
- **Total**: ~1-1.5 weeks for production-ready

## Risk Assessment

**High Risk**:
- Database failover (need RDS Multi-AZ or replication)
- Worker distribution (no native support in current architecture)

**Medium Risk**:
- SSE client management at scale (may need load balancer sticky sessions)
- Rate limiting edge cases (sync issues across instances)

**Low Risk**:
- Logging (can add progressively)
- Security auth (can wrap existing API key auth)
