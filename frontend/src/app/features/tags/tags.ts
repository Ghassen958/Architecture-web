import { Component, computed, signal } from '@angular/core';
import { WorkspacePage } from '../workspace/workspace-page';
import { Icon } from '../../core/icons';
import { Dialog } from '../../shared/dialog';

@Component({
  selector: 'app-tags',
  imports: [Icon, Dialog],
  templateUrl: './tags.html',
  styleUrl: './tags.scss',
})
export class TagsPage extends WorkspacePage {
  readonly projectFilter = signal('');
  readonly order = signal<'name' | 'tasks'>('name');
  readonly visibleTags = computed(() => {
    const query = this.searchText().trim().toLocaleLowerCase('fr');
    return this.ws.tags().filter(t =>
      (!this.projectFilter() || t.projectId === this.projectFilter()) &&
      (!query || (t.name + ' ' + this.projectName(t.projectId)).toLocaleLowerCase('fr').includes(query))
    ).sort((a, b) => this.order() === 'tasks'
      ? this.tagTaskCount(b.id) - this.tagTaskCount(a.id) || a.name.localeCompare(b.name, 'fr')
      : a.name.localeCompare(b.name, 'fr'));
  });
  readonly usedTags = computed(() => this.ws.tags().filter(t => this.tagTaskCount(t.id) > 0).length);
  tagTaskCount(id: string) { return this.ws.tasks().filter(t => t.tagId === id).length; }
  tagTone(name: string) {
    const tones = ['blue', 'violet', 'cyan', 'amber'];
    return tones[Array.from(name).reduce((sum, c) => sum + c.charCodeAt(0), 0) % tones.length];
  }
  changeProject(event: Event) { this.projectFilter.set((event.target as HTMLSelectElement).value); }
  changeOrder(event: Event) {
    this.order.set((event.target as HTMLSelectElement).value === 'tasks' ? 'tasks' : 'name');
  }
  clearFilters() { this.searchText.set(''); this.projectFilter.set(''); }
}
