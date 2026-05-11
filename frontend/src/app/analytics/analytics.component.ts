import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { environment } from '../../environments/environment';

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './analytics.component.html',
  styleUrl: './analytics.component.scss',
})
export class AnalyticsComponent implements OnInit, OnDestroy {
  summary: {
    avgByType: Array<{ type: string; avgExecutionSeconds: number; total: number }>;
    failureRates: Array<{ type: string; failures: number; total: number }>;
    throughput: Array<{ bucket: string; total: number }>;
    waitTimes?: Array<{ waitSeconds: number | null }>;
  } | null = null;
  apiKey = 'alpha';

  constructor(private http: HttpClient) {}

  ngOnInit() {
    this.fetch();
  }

  ngOnDestroy() {
    this.summary = null;
  }

  fetch() {
    const headers = new HttpHeaders({ 'x-api-key': this.apiKey });
    this.http
      .get(`${environment.apiBaseUrl}/api/analytics/summary`, { headers })
      .subscribe((data) => {
        this.summary = data as {
          avgByType: Array<{ type: string; avgExecutionSeconds: number; total: number }>;
          failureRates: Array<{ type: string; failures: number; total: number }>;
          throughput: Array<{ bucket: string; total: number }>;
          waitTimes?: Array<{ waitSeconds: number | null }>;
        };
      });
  }

  updateApiKey() {
    this.fetch();
  }

  getAverageWaitTime(): number {
    if (!this.summary?.waitTimes || this.summary.waitTimes.length === 0) return 0;
    const valid = this.summary.waitTimes.filter((w) => w.waitSeconds !== null) as Array<{
      waitSeconds: number;
    }>;
    if (valid.length === 0) return 0;
    const sum = valid.reduce((acc, w) => acc + w.waitSeconds, 0);
    return Math.round(sum / valid.length);
  }

  getMaxWaitTime(): number {
    if (!this.summary?.waitTimes || this.summary.waitTimes.length === 0) return 0;
    const valid = this.summary.waitTimes.filter((w) => w.waitSeconds !== null) as Array<{
      waitSeconds: number;
    }>;
    if (valid.length === 0) return 0;
    return Math.max(...valid.map((w) => w.waitSeconds));
  }

  getP95WaitTime(): number {
    if (!this.summary?.waitTimes || this.summary.waitTimes.length === 0) return 0;
    const valid = this.summary.waitTimes
      .filter((w) => w.waitSeconds !== null)
      .map((w) => w.waitSeconds as number)
      .sort((a, b) => a - b);
    if (valid.length === 0) return 0;
    const index = Math.ceil(valid.length * 0.95) - 1;
    return valid[Math.max(0, index)];
  }

  getWaitTimeDistribution(): Array<{ range: string; count: number }> {
    if (!this.summary?.waitTimes || this.summary.waitTimes.length === 0) return [];
    const valid = this.summary.waitTimes.filter((w) => w.waitSeconds !== null) as Array<{
      waitSeconds: number;
    }>;

    const ranges = [
      { min: 0, max: 5, label: '0-5s' },
      { min: 5, max: 10, label: '5-10s' },
      { min: 10, max: 20, label: '10-20s' },
      { min: 20, max: Infinity, label: '20s+' },
    ];

    return ranges.map((r) => ({
      range: r.label,
      count: valid.filter((w) => w.waitSeconds >= r.min && w.waitSeconds < r.max).length,
    }));
  }
}
