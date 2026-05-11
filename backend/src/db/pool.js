const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'task_user',
  password: process.env.DB_PASSWORD || 'task_pass',
  database: process.env.DB_NAME || 'task_engine',
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_POOL_SIZE || 10),
  namedPlaceholders: true,
});

module.exports = { pool };
