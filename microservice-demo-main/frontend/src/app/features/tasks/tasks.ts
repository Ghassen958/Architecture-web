import { Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { errorMessage } from '../../core/api';
import { Task, TaskStatus } from '../../core/models';
import { WorkspacePage } from '../workspace/workspace-page';
import { Icon } from '../../core/icons';
import { Dialog } from '../../shared/dialog';
@Component({ selector: 'app-tasks', imports: [Icon, Dialog, RouterLink], templateUrl: './tasks.html' })
export class TasksPage extends WorkspacePage {
  readonly statusOptions: { id: TaskStatus; label: string }[] = [
    { id: 'todo', label: 'À faire' },
    { id: 'in_progress', label: 'En cours' },
    { id: 'done', label: 'Terminée' },
  ];
  readonly statusFilter = signal<TaskStatus | ''>('');
  readonly sort = signal<'recent' | 'name' | 'status'>('recent');
  readonly updating = signal<string | null>(null);
  readonly counts = computed(() => this.statusOptions.map(s => ({
    ...s, count: this.ws.tasks().filter(t => (t.status || 'todo') === s.id).length,
  })));
  readonly visibleTasks = computed(() => {
    const query = this.searchText().trim().toLocaleLowerCase('fr');
    const result = this.ws.tasks().filter(t =>
      (!this.filter() || t.projectId === this.filter()) &&
      (!this.statusFilter() || (t.status || 'todo') === this.statusFilter()) &&
      (!query || [t.name, this.projectName(t.projectId), this.userName(t.assignedUserId),
        this.tagName(t.tagId)].join(' ').toLocaleLowerCase('fr').includes(query)),
    );
    if (this.sort() === 'name') return result.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    if (this.sort() === 'status') return result.sort((a, b) =>
      this.statusIndex(a) - this.statusIndex(b) || a.name.localeCompare(b.name, 'fr'));
    return result;
  });
  statusIndex(task: Task) {
    return this.statusOptions.findIndex(s => s.id === (task.status || 'todo'));
  }
  statusLabel(task: Task) { return this.statusOptions[this.statusIndex(task)]?.label || 'À faire'; }
  clearTaskFilters() { this.searchText.set(''); this.filter.set(''); this.statusFilter.set(''); }
  chooseSort(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'recent' || value === 'name' || value === 'status') this.sort.set(value);
  }
  changeStatus(event: Event, task: Task) {
    const select = event.target as HTMLSelectElement;
    const status = select.value as TaskStatus;
    const previous = task.status || 'todo';
    if (!this.statusOptions.some(s => s.id === status) || status === previous || this.updating()) {
      select.value = previous;
      return;
    }
    this.updating.set(task.id);
    this.error.set('');
    this.notice.set('');
    this.ws.updateTaskStatus(task.id, status).pipe(finalize(() => this.updating.set(null))).subscribe({
      next: () => { this.notice.set('Statut enregistré.'); this.ws.refresh(); },
      error: error => { select.value = previous; this.error.set(errorMessage(error)); },
    });
  }
}
