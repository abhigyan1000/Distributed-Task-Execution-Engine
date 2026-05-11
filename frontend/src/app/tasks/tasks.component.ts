import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { TaskService } from '../services/task.service';
import { Task } from '../models/task.model';

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './tasks.component.html',
  styleUrl: './tasks.component.scss',
})
export class TasksComponent implements OnInit, OnDestroy {
  tasks: Task[] = [];
  filterText = '';
  filterStatus = '';
  filterPriority = '';
  filterType = '';
  newTask = {
    type: 'report',
    priority: 3,
    payload: '{"reportId": 123}',
  };
  apiKey = 'alpha';
  taskTypes = ['report', 'image', 'etl', 'notify', 'sync'];
  taskStatuses = ['queued', 'running', 'completed', 'failed', 'dead_letter', 'cancelled'];
  priorities = [1, 2, 3, 4, 5];
  private subscriptions: Subscription[] = [];

  constructor(private taskService: TaskService) {}

  ngOnInit() {
    this.taskService.setApiKey(this.apiKey);
    this.refresh();
    this.taskService.connectSse();
    this.subscriptions.push(
      this.taskService.events$.subscribe(() => this.refresh())
    );
  }

  ngOnDestroy() {
    this.subscriptions.forEach((sub) => sub.unsubscribe());
    this.taskService.disconnectSse();
  }

  updateApiKey() {
    this.taskService.setApiKey(this.apiKey);
    this.refresh();
    this.taskService.connectSse();
  }

  refresh() {
    this.taskService.fetchTasks().subscribe((response) => {
      this.tasks = response.tasks;
    });
  }

  errorMessage = '';

  submit() {
    let parsedPayload: Record<string, unknown> = {};
    try {
      parsedPayload = JSON.parse(this.newTask.payload);
    } catch (error) {
      this.errorMessage = 'Payload must be valid JSON.';
      return;
    }

    this.errorMessage = '';

    this.taskService
      .submitTask({
        type: this.newTask.type,
        priority: this.newTask.priority,
        payload: parsedPayload,
      })
      .subscribe(() => this.refresh());
  }

  cancel(task: Task) {
    this.taskService.cancelTask(task.id).subscribe(() => this.refresh());
  }

  retry(task: Task) {
    this.taskService.retryTask(task.id).subscribe(() => this.refresh());
  }

  filteredTasks() {
    let result = this.tasks;

    if (this.filterText) {
      const needle = this.filterText.toLowerCase();
      result = result.filter((task) =>
        [task.type, task.status, String(task.id)].some((value) =>
          value.toLowerCase().includes(needle)
        )
      );
    }

    if (this.filterStatus) {
      result = result.filter((task) => task.status === this.filterStatus);
    }

    if (this.filterPriority) {
      result = result.filter((task) => task.priority === Number(this.filterPriority));
    }

    if (this.filterType) {
      result = result.filter((task) => task.type === this.filterType);
    }

    return result;
  }
}
