import { Component, computed, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { errorMessage } from '../../core/api';
import { TaskStatus } from '../../core/models';
import { WorkspacePage } from '../workspace/workspace-page';
@Component({ selector: 'app-kanban', templateUrl: './kanban.html' })
export class KanbanPage extends WorkspacePage {
  readonly statuses: { id: TaskStatus; label: string }[] = [
    { id: 'todo', label: 'À faire' },
    { id: 'in_progress', label: 'En cours' },
    { id: 'done', label: 'Terminée' },
  ];
  readonly columns = computed(() => this.statuses.map(column => ({
    ...column,
    tasks: this.ws.tasks().filter(task => (task.status || 'todo') === column.id),
  })));
  readonly draggingOver = signal<TaskStatus | null>(null);
  readonly saving = signal(false);

  dragStart(event: DragEvent, id: string) {
    if (this.saving()) { event.preventDefault(); return; }
    event.dataTransfer?.setData('text/plain', id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }
  dragOver(event: DragEvent, status: TaskStatus) {
    if (this.saving()) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.draggingOver.set(status);
  }
  drop(event: DragEvent, status: TaskStatus) {
    event.preventDefault();
    this.draggingOver.set(null);
    const id = event.dataTransfer?.getData('text/plain');
    if (id && this.ws.tasks().some(task => task.id === id)) this.move(id, status);
  }
  selectStatus(event: Event, id: string) {
    const select = event.target as HTMLSelectElement;
    const status = select.value as TaskStatus;
    const previous = this.ws.tasks().find(task => task.id === id)?.status || 'todo';
    if (!this.statuses.some(s => s.id === status)) { select.value = previous; return; }
    this.move(id, status, () => { select.value = previous; });
  }
  private move(id: string, status: TaskStatus, onError?: () => void) {
    const task = this.ws.tasks().find(t => t.id === id);
    if (!task || (task.status || 'todo') === status || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.ws.updateTaskStatus(id, status).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.notice.set('Statut enregistré.'); this.ws.refresh(); },
      error: error => { onError?.(); this.error.set(errorMessage(error)); },
    });
  }
}
