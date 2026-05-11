# Distributed Task Execution Engine

A full-stack distributed task execution system with Node.js/Express backend, Angular frontend, MySQL persistence, and Docker orchestration. The system supports real-time task monitoring, worker pool management, crash recovery, and fair scheduling across multiple clients.

## Overview

The Distributed Task Execution Engine is designed to:
- Submit and track long-running tasks (e.g., image processing, report generation, data imports)
- Execute tasks across configurable worker pools with priority-based scheduling
- Provide real-time progress updates via Server-Sent Events (SSE)
- Handle failures gracefully with automatic retries and dead-letter queues
- Enforce per-client rate limiting and implement fairness mechanisms to prevent queue starvation
- Persist all task state in MySQL with comprehensive analytics

## Quick Start

### Prerequisites
- Docker and Docker Compose installed
- Node.js 20+ (for local development)
- MySQL 8.0+ (for local development)

### Running with Docker Compose (Recommended)

```bash
cd task-engine
docker-compose up --build
```

This starts:
- **Backend**: http://localhost:3000
- **Frontend**: http://localhost:4200
- **MySQL**: localhost:3306 (user: task_user, password: task_pass)
- **Health check**: http://localhost:3000/health

### Local Development

#### Backend Setup
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

Backend runs on http://localhost:3000

#### Frontend Setup
```bash
cd frontend
npm install
npm start
```

Frontend runs on http://localhost:4200

## Architecture

### System Components

```
┌─────────────────────────────────────────────────────┐
│                    Frontend (Angular)                │
│  Dashboard | Tasks | Analytics                       │
│  - Real-time SSE updates                             │
│  - Task submission & management                      │
│  - Performance metrics & analytics                   │
└─────────────────────────────────────────────────────┘
                         ↓ HTTP/SSE
┌─────────────────────────────────────────────────────┐
│              Backend (Express.js)                    │
│  ┌─────────────────────────────────────────────────┐ │
│  │          API Layer                              │ │
│  │  /api/tasks        - Task management            │ │
│  │  /api/analytics    - Metrics & worker stats     │ │
│  │  /api/tasks/sse    - Real-time updates          │ │
│  └─────────────────────────────────────────────────┘ │
│  ┌─────────────────────────────────────────────────┐ │
│  │     Task Execution Engine                       │ │
│  │  ┌──────────────────────────────────────────┐   │ │
│  │  │ Scheduler (PriorityQueue)                │   │ │
│  │  │ - Fairness-aware scheduling              │   │ │
│  │  │ - Priority + client depth penalty        │   │ │
│  │  └──────────────────────────────────────────┘   │ │
│  │  ┌──────────────────────────────────────────┐   │ │
│  │  │ WorkerPool (Worker Threads)              │   │ │
│  │  │ - N parallel workers                     │   │ │
│  │  │ - Crash recovery & respawn               │   │ │
│  │  │ - Automatic retry (max 3x)               │   │ │
│  │  │ - Dead-letter queue                      │   │ │
│  │  └──────────────────────────────────────────┘   │ │
│  └─────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
                         ↓ MySQL2
┌─────────────────────────────────────────────────────┐
│                  MySQL Database                     │
│  tasks table: id, type, priority, status, payload   │
│              client_api_key, progress, retry_count  │
└─────────────────────────────────────────────────────┘
```

## Backend Features

### 1. Task API (`/api/tasks`)

**Submit Task**
```bash
curl -X POST http://localhost:3000/api/tasks \
  -H "x-api-key: alpha" \
  -H "Content-Type: application/json" \
  -d '{"type": "report", "priority": 3, "payload": {"reportId": 123}}'
```

**Query Tasks** (with filters: status, priority, type, dateFrom, dateTo)
```bash
curl 'http://localhost:3000/api/tasks?status=running&priority=3&limit=10' \
  -H "x-api-key: alpha"
```

**Cancel Task**
```bash
curl -X DELETE http://localhost:3000/api/tasks/1 \
  -H "x-api-key: alpha"
```

**Real-time Updates (SSE)**
```bash
curl 'http://localhost:3000/api/tasks/sse?apiKey=alpha'
```
Events: `task-queued`, `task-started`, `task-progress`, `task-completed`, `task-dead-letter`, `task-cancelled`, `task-retry`, `task-requeued`

**Retry Dead-lettered Task**
```bash
curl -X POST http://localhost:3000/api/tasks/1/retry \
  -H "x-api-key: alpha"
```

### 2. Analytics API (`/api/analytics`)

**Summary Metrics** (execution time, failure rates, throughput, wait times)
```bash
curl http://localhost:3000/api/analytics/summary \
  -H "x-api-key: alpha"
```

**Worker Stats** (real-time pool status)
```bash
curl http://localhost:3000/api/analytics/workers \
  -H "x-api-key: alpha"
```
Response: `{ "workerCount": 3, "idleCount": 1, "busyCount": 2, "utilization": 67 }`

### 3. Task Execution Engine

- **Worker Pool**: Configurable number of workers (Node.js worker threads)
- **Priority Scheduling**: Tasks execute by priority (5 highest, 1 lowest)
- **Crash Recovery**: Workers respawn automatically on failure
- **Retry Logic**: Failed tasks retry up to 3 times before dead-letter
- **Simulation**: Tasks run 5-30 seconds with progress updates every 2 seconds

### 4. Rate Limiting & Fairness

**Rate Limiting**
- 10 tasks per minute per API key (configurable)
- Per-client enforcement with sliding window
- Returns 429 when exceeded

**Fairness Mechanism: "Effective Priority" Scheduling**

Problem: High-priority tasks from one client can starve other clients.

Solution: Apply penalty based on client queue depth:

```
effectivePriority = basePriority - (clientQueueDepth × fairnessFactor)
```

Example:
- Client A: 10 queued P5 tasks → effective priority = 5 - (10 × 0.1) = 4.0
- Client B: 2 queued P2 tasks → effective priority = 2 - (2 × 0.1) = 1.8
- Result: A's tasks execute first, but B still gets turns (prevents starvation)

Trade-offs:
- ✅ Prevents queue monopolization
- ✅ Maintains priority ordering overall
- ⚠️ Low queue depths may still favor one client
- ⚠️ Static penalty factor (doesn't adapt dynamically)

### 5. Logging
- JSON-formatted structured logs via Winston
- File storage: `logs/combined.log`, `logs/error.log`
- Includes: method, path, status, duration, IP

## Frontend Features

### 1. Dashboard
- Real-time task overview grouped by status
- Live progress bars for running tasks
- Worker utilization percentage

### 2. Task Management
- Submit tasks (type, priority, JSON payload)
- Cancel queued tasks
- Retry dead-lettered tasks
- Advanced filtering (status, priority, type, search)

### 3. Analytics
- Avg execution time by type
- Failure rates by type
- Throughput over time (hourly, last 24h)
- Queue wait times (average, P95, max, distribution)

## Environment Variables

### Backend (.env)
```env
PORT=3000
DB_HOST=db
DB_PORT=3306
DB_USER=task_user
DB_PASSWORD=task_pass
DB_NAME=task_engine
WORKER_COUNT=3
FAIRNESS_FACTOR=0.1
MAX_RETRIES=3
RATE_LIMIT_PER_MINUTE=10
LOG_LEVEL=info
```

### Frontend (src/environments/environment.ts)
```typescript
export const environment = {
  apiBaseUrl: 'http://localhost:3000',
};
```

## Seed Data

Generate sample tasks:
```bash
cd backend
npm run seed
```

Creates 50+ tasks with:
- Types: image, report, etl, notify, sync
- Priorities: 1-5 (random)
- API Keys: alpha, beta, gamma, delta, omega
- Status: queued (ready for execution)

## Testing

### Rate Limiting
```bash
for i in {1..11}; do
  curl -X POST http://localhost:3000/api/tasks \
    -H "x-api-key: alpha" \
    -d '{"type":"report","priority":3,"payload":{}}'
done
# 11th request returns 429
```

### Fairness
Submit 5 P5 tasks from alpha, 3 P1 tasks from beta. Dashboard shows alpha's tasks executing first, but beta still gets turns.

### SSE Real-time
```bash
# Terminal 1
curl 'http://localhost:3000/api/tasks/sse?apiKey=alpha'

# Terminal 2
curl -X POST http://localhost:3000/api/tasks \
  -H "x-api-key: alpha" \
  -d '{"type":"report","priority":3,"payload":{}}'

# Terminal 1 sees: task-queued → task-started → task-progress → task-completed
```

## Scaling Beyond Single Node

### Current Limitations
- Single backend instance (horizontal scaling requires distributed queue)
- In-memory rate limiting (resets on restart)
- SSE clients held in-memory (no multi-instance support)
- Worker threads bound to single process

### Scaling Strategy

1. **Distributed Task Queue**: Replace in-memory heap with Redis Streams or RabbitMQ
   - Multiple backend instances share queue
   - Enables true horizontal scaling

2. **Persistent Rate Limiting**: Move to Redis SET with TTL
   - Accurate limits across restarts and instances

3. **Event Broadcasting**: Use Redis Pub/Sub for SSE across instances
   - Each backend relays events from queue to clients

4. **Database-backed Scheduler**: Poll MySQL for new tasks
   - Recovers from crashes, enables task affinity

5. **Centralized Logging**: ELK Stack or CloudWatch
   - Aggregate logs from all instances

### Production Deployment

| Aspect | Development | Production |
|--------|-------------|-----------|
| Queue | In-memory heap | Redis/RabbitMQ |
| Rate Limit | Memory map | Redis SET |
| Logging | Winston file | ELK/CloudWatch |
| Monitoring | /health | Prometheus |
| Retry Strategy | Fixed | Exponential backoff |
| Security | Static API keys | OAuth 2.0 |
| Persistence | MySQL | MySQL RDS + WAL |

### Recommended Architecture for Production

```
[Frontend] ← CDN
   ↓
[Load Balancer]
   ↓
[API 1, API 2, API 3] ← All share queue
   ↓
[Redis Queue + Rate Limiter]
   ↓
[Worker Pool 1-3]
   ↓
[MySQL (RDS) + Event Log]
```

## Known Limitations

1. **SSE not persisted**: Clients reconnect on backend restart
2. **Rate limiting resets**: In-memory map doesn't survive restarts
3. **Single task pool**: All priorities compete for same workers
4. **No task timeout**: Long-running tasks run forever
5. **Synchronous crash recovery**: Can cascade failures (no backoff)

## Troubleshooting

**Backend can't connect to MySQL**
```
Error: ECONNREFUSED 127.0.0.1:3306
```
- Ensure MySQL running: `docker ps`
- Check .env variables match docker-compose.yml
- Local dev: `brew services start mysql`

**Frontend can't reach backend**
```
Error: HTTP 404 /api/tasks
```
- Verify backend: `curl http://localhost:3000/health`
- Check environment.ts apiBaseUrl
- CORS enabled; check firewall/proxy

**Tasks not executing**
```
- Check workers: curl -X GET http://localhost:3000/api/analytics/workers -H "x-api-key: alpha"
- Verify API key auth (check backend logs)
- Ensure DB connection: mysql> SELECT * FROM tasks LIMIT 1
```

## API Keys for Testing

All have 10 req/min limit:
- `alpha`
- `beta`
- `gamma`
- `delta`
- `omega`

## Project Structure

```
task-engine/
├── backend/
│   ├── src/
│   │   ├── api/             # Routes (tasks, analytics)
│   │   ├── db/              # Repository pattern
│   │   ├── engine/          # Scheduler, WorkerPool, PriorityQueue
│   │   ├── middleware/      # Auth, rate limiting
│   │   ├── workers/         # Worker thread impl
│   │   ├── sse/             # SSE broadcaster
│   │   ├── utils/           # Logging
│   │   └── index.js
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── dashboard/   # Real-time dashboard
│   │   │   ├── tasks/       # Task management
│   │   │   ├── analytics/   # Metrics & charts
│   │   │   ├── services/    # HTTP & SSE
│   │   │   └── models/      # Task interface
│   │   └── environments/
│   └── package.json
├── init.sql
├── docker-compose.yml
└── README.md
```

## License

MIT
