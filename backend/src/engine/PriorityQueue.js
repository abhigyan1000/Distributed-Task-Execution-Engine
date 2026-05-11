class PriorityQueue {
  constructor({ fairnessFactor = 0.1 } = {}) {
    this.fairnessFactor = fairnessFactor;
    this.heap = [];
  }

  size() {
    return this.heap.length;
  }

  enqueue(task, clientQueueDepth = 0) {
    const effectivePriority = this._effectivePriority(
      task.priority,
      clientQueueDepth
    );
    const item = {
      task,
      effectivePriority,
      enqueuedAt: Date.now(),
    };
    this.heap.push(item);
    this._bubbleUp(this.heap.length - 1);
  }

  dequeue() {
    if (this.heap.length === 0) return null;
    if (this.heap.length === 1) return this.heap.pop();

    const top = this.heap[0];
    this.heap[0] = this.heap.pop();
    this._bubbleDown(0);
    return top;
  }

  removeById(taskId) {
    const index = this.heap.findIndex((item) => item.task.id === taskId);
    if (index === -1) return false;
    const last = this.heap.pop();
    if (index < this.heap.length) {
      this.heap[index] = last;
      this._bubbleUp(index);
      this._bubbleDown(index);
    }
    return true;
  }

  _effectivePriority(basePriority, clientQueueDepth) {
    const penalty = clientQueueDepth * this.fairnessFactor;
    return basePriority - penalty;
  }

  _bubbleUp(index) {
    let current = index;
    while (current > 0) {
      const parent = Math.floor((current - 1) / 2);
      if (this._compare(this.heap[current], this.heap[parent]) <= 0) break;
      this._swap(current, parent);
      current = parent;
    }
  }

  _bubbleDown(index) {
    let current = index;
    while (true) {
      const left = current * 2 + 1;
      const right = current * 2 + 2;
      let largest = current;

      if (
        left < this.heap.length &&
        this._compare(this.heap[left], this.heap[largest]) > 0
      ) {
        largest = left;
      }
      if (
        right < this.heap.length &&
        this._compare(this.heap[right], this.heap[largest]) > 0
      ) {
        largest = right;
      }

      if (largest === current) break;
      this._swap(current, largest);
      current = largest;
    }
  }

  _compare(a, b) {
    if (a.effectivePriority !== b.effectivePriority) {
      return a.effectivePriority - b.effectivePriority;
    }
    return b.enqueuedAt - a.enqueuedAt;
  }

  _swap(i, j) {
    const temp = this.heap[i];
    this.heap[i] = this.heap[j];
    this.heap[j] = temp;
  }
}

module.exports = PriorityQueue;
