import { Component, computed, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { errorMessage } from '../../core/api';
import { TaskStatus } from '../../core/models';
import { Icon } from '../../core/icons';
import { Dialog } from '../../shared/dialog';
import { WorkspacePage } from '../workspace/workspace-page';
@Component({
  selector: 'app-kanban', imports: [Icon, Dialog], templateUrl: './kanban.html',
})
export class KanbanPage extends WorkspacePage {
  readonly statuses: { id: TaskStatus; label: string }[] = [
    { id: 'todo', label: 'À faire' },
    { id: 'in_progress', label: 'En cours' },
    { id: 'done', label: 'Terminée' },
  ];
  readonly visibleTasks = computed(() => {
    const query = this.searchText().trim().toLocaleLowerCase('fr');
    return this.ws.tasks().filter(task =>
      (!this.filter() || task.projectId === this.filter()) &&
      (!query || (task.name + ' ' + this.projectName(task.projectId)).toLocaleLowerCase('fr').includes(query)),
    );
  });
  readonly columns = computed(() => this.statuses.map(column => ({
    ...column,
    tasks: this.visibleTasks().filter(task => (task.status || 'todo') === column.id),
  })));
  readonly completed = computed(() => this.visibleTasks().filter(t => t.status === 'done').length);
  readonly progress = computed(() => this.visibleTasks().length
    ? Math.round(this.completed() * 100 / this.visibleTasks().length) : 0);
  readonly draggingOver = signal<TaskStatus | null>(null);
  readonly draggingId = signal<string | null>(null);
  readonly saving = signal(false);

  clearFilters() { this.searchText.set(''); this.filter.set(''); }
  leaveColumn(event: DragEvent) {
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null))
      this.draggingOver.set(null);
  }
  dragEnd() { this.draggingId.set(null); this.draggingOver.set(null); }
  dragStart(event: DragEvent, id: string) {
    if (this.saving()) { event.preventDefault(); return; }
    event.dataTransfer?.setData('text/plain', id);
    this.draggingId.set(id);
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
    this.dragEnd();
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
