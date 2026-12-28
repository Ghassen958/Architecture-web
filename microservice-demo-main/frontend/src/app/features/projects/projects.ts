import { Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WorkspacePage } from '../workspace/workspace-page';
import { Icon } from '../../core/icons';
import { Dialog } from '../../shared/dialog';
@Component({ selector: 'app-projects', imports: [Icon, Dialog, RouterLink], templateUrl: './projects.html' })
export class ProjectsPage extends WorkspacePage {
  readonly taskFilter = signal<'all' | 'with' | 'empty'>('all');
  readonly order = signal<'name' | 'tasks'>('name');
  readonly visibleProjects = computed(() => {
    const query = this.searchText().trim().toLocaleLowerCase('fr');
    const projects = this.ws.projects().filter(p => {
      const count = this.taskCount(p.id);
      return (!query || [p.name, ...(p.tags || []).map(t => t.name)].join(' ').toLocaleLowerCase('fr').includes(query))
        && (this.taskFilter() === 'all' || (this.taskFilter() === 'with' ? count > 0 : count === 0));
    });
    return projects.sort((a, b) => this.order() === 'tasks'
      ? this.taskCount(b.id) - this.taskCount(a.id) || a.name.localeCompare(b.name, 'fr')
      : a.name.localeCompare(b.name, 'fr'));
  });
  readonly totalTags = computed(() => this.ws.tags().length);
  readonly completedTasks = computed(() => this.ws.tasks().filter(t => t.status === 'done').length);
  projectTasks(id: string) { return this.ws.tasks().filter(t => t.projectId === id); }
  projectCompleted(id: string) { return this.projectTasks(id).filter(t => t.status === 'done').length; }
  projectProgress(id: string) {
    const total = this.taskCount(id);
    return total ? Math.round(100 * this.projectCompleted(id) / total) : 0;
  }
  clearProjectFilters() { this.searchText.set(''); this.taskFilter.set('all'); }
  changeTaskFilter(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'all' || value === 'with' || value === 'empty') this.taskFilter.set(value);
  }
  changeOrder(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'name' || value === 'tasks') this.order.set(value);
  }
  projectTone(name: string) {
    const tones = ['blue', 'violet', 'cyan', 'orange'];
    return tones[Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0) % tones.length];
  }
}
