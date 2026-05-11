# Quick Reference: Running the Project

## Option 1: Docker Compose (Recommended - All-in-One)

```bash
cd /Users/abhigyansharma/Downloads/task-engine

# Build and start all services (backend, frontend, MySQL)
docker-compose up --build

# Wait for services to start (30-60 seconds)
# Then access:
# - Frontend: http://localhost:4200
# - Backend: http://localhost:3000/health
# - MySQL: localhost:3306
```

**Verify Everything Works**
```bash
# Terminal 1: Check backend health
curl http://localhost:3000/health

# Terminal 2: View real-time SSE stream
curl 'http://localhost:3000/api/tasks/sse?apiKey=alpha'

# Terminal 3: Submit a task
curl -X POST http://localhost:3000/api/tasks \
  -H "x-api-key: alpha" \
  -H "Content-Type: application/json" \
  -d '{"type":"report","priority":3,"payload":{"reportId":123}}'

# Terminal 4: Check worker stats
curl http://localhost:3000/api/analytics/workers \
  -H "x-api-key: alpha"

# Open browser
# - Frontend: http://localhost:4200 → Should show dashboard with task
# - Terminal 2 (SSE): Should see task-queued → task-started → task-progress → task-completed
```

## Option 2: Local Development (Backend + Frontend Separately)

### Backend Setup
```bash
cd /Users/abhigyansharma/Downloads/task-engine/backend

# Copy environment template
cp .env.example .env

# Install dependencies
npm install

# Start development server (with auto-reload)
npm run dev

# Backend runs on http://localhost:3000
# Logs to console + logs/ directory
```

### Frontend Setup (New Terminal)
```bash
cd /Users/abhigyansharma/Downloads/task-engine/frontend

# Install dependencies
npm install

# Start development server
npm start

# Frontend runs on http://localhost:4200
# Angular dev server watches for changes
```

### Database Setup (Local Dev)
```bash
# Start MySQL (if not running)
brew services start mysql

# Create database and user (first time only)
mysql -u root -p << EOF
CREATE DATABASE IF NOT EXISTS task_engine;
CREATE USER IF NOT EXISTS 'task_user'@'localhost' IDENTIFIED BY 'task_pass';
GRANT ALL PRIVILEGES ON task_engine.* TO 'task_user'@'localhost';
FLUSH PRIVILEGES;
EXIT;
EOF

# Initialize schema
mysql -u task_user -p task_engine < init.sql
# Password: task_pass
```

## Testing the System

### 1. Rate Limiting Test
```bash
# Submit 11 tasks (limit is 10/min) → should get 429 on 11th
for i in {1..11}; do
  curl -X POST http://localhost:3000/api/tasks \
    -H "x-api-key: alpha" \
    -H "Content-Type: application/json" \
    -d "{\"type\":\"report\",\"priority\":$((1 + $i % 5)),\"payload\":{}}"
done

# Expected: First 10 succeed (201), 11th returns 429
```

### 2. Fairness Test
```bash
# Terminal 1: Submit 5 high-priority tasks from alpha
for i in {1..5}; do
  curl -X POST http://localhost:3000/api/tasks \
    -H "x-api-key: alpha" \
    -H "Content-Type: application/json" \
    -d '{"type":"report","priority":5,"payload":{}}'
done

# Terminal 2: Submit 3 low-priority tasks from beta
for i in {1..3}; do
  curl -X POST http://localhost:3000/api/tasks \
    -H "x-api-key: beta" \
    -H "Content-Type: application/json" \
    -d '{"type":"report","priority":1,"payload":{}}'
done

# Check frontend dashboard:
# - Both alpha and beta tasks should execute
# - Alpha tasks execute first (higher priority)
# - But beta gets turns too (fairness mechanism)
```

### 3. Real-time Updates Test
```bash
# Terminal 1: Watch SSE stream
curl 'http://localhost:3000/api/tasks/sse?apiKey=alpha'

# Terminal 2: Submit a task
curl -X POST http://localhost:3000/api/tasks \
  -H "x-api-key: alpha" \
  -H "Content-Type: application/json" \
  -d '{"type":"image","priority":3,"payload":{"imageId":999}}'

# Terminal 1 output (watch for real-time events):
# event: task-queued
# data: {"taskId":X}
#
# event: task-started
# data: {"taskId":X}
#
# event: task-progress
# data: {"taskId":X,"progress":20}
#
# event: task-progress
# data: {"taskId":X,"progress":40}
#
# ... (every 2 seconds)
#
# event: task-completed
# data: {"taskId":X}
```

### 4. Analytics Test
```bash
# Get summary analytics
curl http://localhost:3000/api/analytics/summary \
  -H "x-api-key: alpha" | jq

# Expected output includes:
# {
#   "avgByType": [...],
#   "failureRates": [...],
#   "throughput": [...],
#   "waitTimes": [...]
# }

# Get worker stats
curl http://localhost:3000/api/analytics/workers \
  -H "x-api-key: alpha" | jq

# Expected output:
# {
#   "workerCount": 3,
#   "idleCount": 1,
#   "busyCount": 2,
#   "utilization": 67
# }
```

### 5. Filtering Test
```bash
# Filter by status
curl 'http://localhost:3000/api/tasks?status=completed' \
  -H "x-api-key: alpha" | jq '.tasks | length'

# Filter by priority
curl 'http://localhost:3000/api/tasks?priority=5' \
  -H "x-api-key: alpha" | jq '.tasks[0].priority'

# Filter by type
curl 'http://localhost:3000/api/tasks?type=image' \
  -H "x-api-key: alpha" | jq '.tasks[0].type'

# Combined filters
curl 'http://localhost:3000/api/tasks?status=queued&priority=3&type=report&limit=5' \
  -H "x-api-key: alpha" | jq '.tasks | length'
```

### 6. Seed Data Test
```bash
# Generate 50 sample tasks
cd /Users/abhigyansharma/Downloads/task-engine/backend
npm run seed

# Output: "Seeded 50 tasks"

# Verify in database
mysql -u task_user -p task_engine -e "SELECT COUNT(*) FROM tasks;"
# Password: task_pass
# Should show count increased by 50
```

## API Keys for Testing

All API keys have 10 req/min rate limit:
- `alpha`
- `beta`
- `gamma`
- `delta`
- `omega`

Add custom API keys in `backend/src/middleware/apiKeyAuth.js` if needed.

## Common Commands

### Backend
```bash
cd backend
npm run dev          # Start development server with auto-reload
npm start            # Start production server
npm run seed         # Generate 50 sample tasks
npm audit            # Check for security vulnerabilities
```

### Frontend
```bash
cd frontend
npm start            # Start dev server with hot reload
npm run build        # Build for production
npm run test         # Run unit tests
npm run lint         # Run linter
```

### Docker
```bash
# Start all services
docker-compose up --build

# Stop services
docker-compose down

# View logs
docker-compose logs -f backend

# Access MySQL in container
docker exec -it task-engine_db_1 mysql -u task_user -p task_engine
# Password: task_pass

# Restart single service
docker-compose restart backend
```

### Database (Direct)
```bash
# Connect to MySQL locally
mysql -u task_user -p task_engine
# Password: task_pass

# Useful queries
SELECT COUNT(*) FROM tasks;
SELECT * FROM tasks WHERE status='running' LIMIT 5;
SELECT * FROM tasks WHERE client_api_key='alpha' ORDER BY created_at DESC LIMIT 10;
SELECT status, COUNT(*) FROM tasks GROUP BY status;
SELECT type, COUNT(*) as total, AVG(TIMESTAMPDIFF(SECOND, started_at, completed_at)) as avg_seconds FROM tasks WHERE status='completed' GROUP BY type;
```

## Troubleshooting

### Frontend won't load
```bash
# Check if backend is running
curl http://localhost:3000/health

# Check if Angular dev server started
lsof -i :4200

# Kill stuck process and restart
kill -9 $(lsof -ti:4200)
cd frontend && npm start
```

### Backend can't connect to database
```bash
# Check MySQL is running
brew services list | grep mysql

# Verify connection
mysql -u task_user -p -e "SELECT 1"
# Password: task_pass

# Check .env file
cat backend/.env | grep DB_

# Restart MySQL
brew services restart mysql
```

### Rate limiter not working
```bash
# Reset rate limiter state (restart backend)
# Ctrl+C on backend terminal
# npm run dev

# Check rate limit in code
grep -n "MAX_TASKS\|RATE_LIMIT" backend/src/middleware/rateLimiter.js
```

### Tasks not executing
```bash
# Check worker pool status
curl http://localhost:3000/api/analytics/workers \
  -H "x-api-key: alpha"

# Check worker count in docker-compose.yml
grep "WORKER_COUNT" docker-compose.yml

# View backend logs
docker-compose logs backend | tail -50

# Check task status
mysql -u task_user -p task_engine << EOF
SELECT id, type, status, retry_count, is_dead_lettered FROM tasks ORDER BY created_at DESC LIMIT 10;
EOF
```

## File Locations

- **Backend main**: `backend/src/index.js`
- **Frontend main**: `frontend/src/main.ts`
- **Database schema**: `init.sql`
- **Docker config**: `docker-compose.yml`
- **Logs**: `backend/logs/` (created at runtime)
- **Documentation**: `README.md`, `PRODUCTION_NOTES.md`, `COMPLETION_SUMMARY.md`

## Performance Tuning

### Increase Workers
```bash
# In docker-compose.yml
WORKER_COUNT: 5  # Default is 3
```

### Adjust Rate Limit
```bash
# In docker-compose.yml
RATE_LIMIT_PER_MINUTE: 20  # Default is 10
```

### Adjust Fairness Factor
```bash
# In docker-compose.yml
FAIRNESS_FACTOR: 0.05  # Lower = more fairness, default is 0.1
```

### Database Pool Size
```bash
# Edit backend/src/db/pool.js
connectionLimit: 50  # Default is 10
```

## Production Deployment

See `PRODUCTION_NOTES.md` for:
- Redis/RabbitMQ integration
- Load balancing strategy
- Database scaling (RDS)
- Centralized logging (ELK)
- Monitoring setup (Prometheus)
- Security hardening
- Kubernetes deployment

## Quick Health Check Script

```bash
#!/bin/bash

echo "🔍 Distributed Task Engine Health Check"
echo ""

echo "✓ Backend Health"
curl -s http://localhost:3000/health | jq . || echo "❌ Backend not responding"

echo ""
echo "✓ Worker Stats"
curl -s http://localhost:3000/api/analytics/workers -H "x-api-key: alpha" | jq . || echo "❌ Can't fetch worker stats"

echo ""
echo "✓ Task Count"
TASK_COUNT=$(curl -s http://localhost:3000/api/tasks -H "x-api-key: alpha" | jq '.tasks | length')
echo "Total tasks: $TASK_COUNT"

echo ""
echo "✓ Database Connection"
mysql -u task_user -p -e "SELECT COUNT(*) as 'Task Count' FROM task_engine.tasks;" 2>/dev/null || echo "❌ Database not responding"

echo ""
echo "✓ Frontend"
curl -s http://localhost:4200 > /dev/null && echo "Frontend running on http://localhost:4200" || echo "❌ Frontend not responding"

echo ""
echo "🎉 Health check complete!"
```

Save as `health_check.sh` and run:
```bash
chmod +x health_check.sh
./health_check.sh
```

## Getting Help

- **Backend issues**: Check `backend/logs/combined.log`
- **Frontend issues**: Check browser console (F12 → Console tab)
- **Database issues**: Check MySQL error log: `docker-compose logs db`
- **General**: Read `README.md` architecture section
- **Production**: See `PRODUCTION_NOTES.md`
