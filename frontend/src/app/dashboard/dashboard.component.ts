import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { TaskService } from '../services/task.service';
import { Task } from '../models/task.model';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit, OnDestroy {
  tasks: Task[] = [];
  workerStats: { workerCount: number; idleCount: number; busyCount: number; utilization: number } = {
    workerCount: 0,
    idleCount: 0,
    busyCount: 0,
    utilization: 0,
  };
  private subscriptions: Subscription[] = [];
  private statsInterval: any;

  constructor(private taskService: TaskService, private http: HttpClient) {}

  ngOnInit() {
    this.taskService.connectSse();
    this.subscriptions.push(
      this.taskService.fetchTasks().subscribe((response) => {
        this.tasks = response.tasks;
        this.taskService.updateTasks(this.tasks);
      })
    );

    this.subscriptions.push(
      this.taskService.events$.subscribe(() => {
        this.taskService.fetchTasks().subscribe((response) => {
          this.tasks = response.tasks;
        });
      })
    );

    this.fetchWorkerStats();
    this.statsInterval = setInterval(() => this.fetchWorkerStats(), 2000);
  }

  ngOnDestroy() {
    this.subscriptions.forEach((sub) => sub.unsubscribe());
    this.taskService.disconnectSse();
    if (this.statsInterval) clearInterval(this.statsInterval);
  }

  private fetchWorkerStats() {
    const apiKey = this.taskService.getApiKey();
    const headers = new HttpHeaders({ 'x-api-key': apiKey });
    this.http
      .get(
        `${environment.apiBaseUrl}/api/analytics/workers`,
        { headers }
      )
      .subscribe(
        (data: any) => {
          this.workerStats = data;
        },
        (error) => {
          console.error('Failed to fetch worker stats', error);
        }
      );
  }

  get queued() {
    return this.tasks.filter((task) => task.status === 'queued');
  }

  get running() {
    return this.tasks.filter((task) => task.status === 'running');
  }

  get completed() {
    return this.tasks.filter((task) => task.status === 'completed');
  }

  get failed() {
    return this.tasks.filter((task) => task.status === 'failed');
  }

  get deadLetter() {
    return this.tasks.filter((task) => task.status === 'dead_letter');
  }

  get workerUtilization() {
    return this.workerStats.utilization || 0;
  }
}
