CREATE DATABASE IF NOT EXISTS task_engine;
CREATE USER IF NOT EXISTS 'task_user'@'%' IDENTIFIED BY 'task_pass';
GRANT ALL PRIVILEGES ON task_engine.* TO 'task_user'@'%';
FLUSH PRIVILEGES;

USE task_engine;

CREATE TABLE IF NOT EXISTS tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type VARCHAR(50) NOT NULL,
  priority INT NOT NULL,
  payload JSON,
  status VARCHAR(20) NOT NULL,
  client_api_key VARCHAR(64) NOT NULL,
  progress INT DEFAULT 0,
  retry_count INT DEFAULT 0,
  worker_id VARCHAR(64),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  started_at TIMESTAMP NULL,
  completed_at TIMESTAMP NULL,
  error_message TEXT,
  is_dead_lettered TINYINT(1) DEFAULT 0
);

CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_client ON tasks(client_api_key);
