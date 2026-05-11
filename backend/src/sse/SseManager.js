const { randomUUID } = require('crypto');

class SseManager {
  constructor() {
    this.clients = new Map();
  }

  addClient(res) {
    const clientId = randomUUID();
    this.clients.set(clientId, res);
    return clientId;
  }

  removeClient(clientId) {
    this.clients.delete(clientId);
  }

  broadcast(event, payload) {
    const data = JSON.stringify(payload);
    for (const res of this.clients.values()) {
      res.write(`event: ${event}\n`);
      res.write(`data: ${data}\n\n`);
    }
  }
}

module.exports = SseManager;
