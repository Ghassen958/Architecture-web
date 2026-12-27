import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Workspace } from '../../core/workspace';
import { Session } from '../../core/session';
import { Icon } from '../../core/icons';
@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, Icon],
  templateUrl: './dashboard.html',
})
export class Dashboard {
  ws = inject(Workspace);
  session = inject(Session);
  metrics = computed(() => [
    {
      label: 'Projets connus',
      value: this.ws.projects().length,
      icon: 'folder',
      tone: 'blue',
      link: '/projects',
    },
    {
      label: 'Tâches',
      value: this.ws.tasks().length,
      icon: 'task',
      tone: 'violet',
      link: '/tasks',
    },
    { label: 'Tags', value: this.ws.tags().length, icon: 'tag', tone: 'cyan', link: '/tags' },
    {
      label: 'Membres connus',
      value: this.ws.users().length,
      icon: 'users',
      tone: 'orange',
      link: '/users',
    },
  ]);
  distribution = computed(() =>
    this.ws
      .projects()
      .map((p) => ({
        name: p.name,
        count: this.ws.tasks().filter((t) => t.projectId === p.id).length,
      })),
  );
  max = computed(() => Math.max(1, ...this.distribution().map((p) => p.count)));
  statusCounts = computed(() => [
    { label: 'À faire', status: 'todo', tone: 'blue' },
    { label: 'En cours', status: 'in_progress', tone: 'orange' },
    { label: 'Terminées', status: 'done', tone: 'cyan' },
  ].map(item => ({
    ...item,
    count: this.ws.tasks().filter(task => (task.status || 'todo') === item.status).length,
  })));
  projectName(id: string) {
    return this.ws.projects().find(p => p.id === id)?.name || id;
  }
}
