import { Injectable, NgZone } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Task, TaskEvent } from '../models/task.model';

@Injectable({ providedIn: 'root' })
export class TaskService {
  private readonly tasksSubject = new BehaviorSubject<Task[]>([]);
  private readonly eventsSubject = new BehaviorSubject<TaskEvent | null>(null);

  tasks$ = this.tasksSubject.asObservable();
  events$ = this.eventsSubject.asObservable();

  private sse?: EventSource;
  private apiKey = 'alpha';

  constructor(private http: HttpClient, private zone: NgZone) {}

  setApiKey(key: string) {
    this.apiKey = key;
    this.disconnectSse();
  }

  getApiKey(): string {
    return this.apiKey;
  }

  fetchTasks(): Observable<{ tasks: Task[] }> {
    const headers = new HttpHeaders({ 'x-api-key': this.apiKey });
    return this.http.get<{ tasks: Task[] }>(
      `${environment.apiBaseUrl}/api/tasks`,
      { headers }
    );
  }

  submitTask(payload: {
    type: string;
    priority: number;
    payload: Record<string, unknown>;
  }) {
    const headers = new HttpHeaders({ 'x-api-key': this.apiKey });
    return this.http.post<{ id: number }>(
      `${environment.apiBaseUrl}/api/tasks`,
      payload,
      { headers }
    );
  }

  cancelTask(id: number) {
    const headers = new HttpHeaders({ 'x-api-key': this.apiKey });
    return this.http.delete<{ status: string }>(
      `${environment.apiBaseUrl}/api/tasks/${id}`,
      { headers }
    );
  }

  retryTask(id: number) {
    const headers = new HttpHeaders({ 'x-api-key': this.apiKey });
    return this.http.post<{ status: string }>(
      `${environment.apiBaseUrl}/api/tasks/${id}/retry`,
      {},
      { headers }
    );
  }

  connectSse() {
    if (this.sse) return;

    const url = `${environment.apiBaseUrl}/api/tasks/sse?apiKey=${this.apiKey}`;
    this.sse = new EventSource(url);
    this.sse.onmessage = (event) => {
      this.zone.run(() => {
        this.eventsSubject.next({ type: 'message', data: JSON.parse(event.data) });
      });
    };

    const eventTypes = [
      'task-progress',
      'task-completed',
      'task-queued',
      'task-started',
      'task-dead-letter',
      'task-cancelled',
      'task-retry',
      'task-requeued',
    ];

    eventTypes.forEach((type) => {
      this.sse?.addEventListener(type, (event) => {
        const data = JSON.parse((event as MessageEvent).data);
        this.zone.run(() => {
          this.eventsSubject.next({ type, data });
        });
      });
    });
  }

  updateTasks(tasks: Task[]) {
    this.tasksSubject.next(tasks);
  }

  disconnectSse() {
    this.sse?.close();
    this.sse = undefined;
  }
}
