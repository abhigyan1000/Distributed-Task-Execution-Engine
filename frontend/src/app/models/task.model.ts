export type TaskStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'dead_letter'
  | 'cancelled';

export interface Task {
  id: number;
  type: string;
  priority: number;
  payload: Record<string, unknown> | null;
  status: TaskStatus;
  client_api_key: string;
  progress: number;
  retry_count: number;
  worker_id?: string | null;
  created_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  error_message?: string | null;
  is_dead_lettered: number;
}

export interface TaskEvent {
  type: string;
  data: Record<string, unknown>;
}
