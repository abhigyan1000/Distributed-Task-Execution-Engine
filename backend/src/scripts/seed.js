const dotenv = require('dotenv');
const tasksRepository = require('../db/tasksRepository');

dotenv.config();

const types = ['image', 'report', 'etl', 'notify', 'sync'];
const apiKeys = ['alpha', 'beta', 'gamma', 'delta', 'omega'];

function randomItem(list) {
  return list[Math.floor(Math.random() * list.length)];
}

async function seed() {
  const count = Number(process.env.SEED_COUNT || 50);
  for (let i = 0; i < count; i += 1) {
    await tasksRepository.createTask({
      type: randomItem(types),
      priority: 1 + Math.floor(Math.random() * 5),
      payload: { payloadId: i + 1 },
      clientApiKey: randomItem(apiKeys),
      status: 'queued',
    });
  }

  // eslint-disable-next-line no-console
  console.log(`Seeded ${count} tasks`);
  process.exit(0);
}

seed();
