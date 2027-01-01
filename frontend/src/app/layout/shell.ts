import { Component, computed, ElementRef, HostListener, inject, signal, ViewChild } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Icon } from '../core/icons';
import { Session } from '../core/session';
import { Workspace } from '../core/workspace';
@Component({
  selector: 'app-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, Icon],
  templateUrl: './shell.html',
})
export class Shell {
  session = inject(Session);
  workspace = inject(Workspace);
  router = inject(Router);
  menu = signal(false);
  searchOpen = signal(false);
  searchText = signal('');
  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('searchTrigger') searchTrigger?: ElementRef<HTMLButtonElement>;
  links = [
    { path: '/dashboard', label: 'Tableau de bord', icon: 'grid' },
    { path: '/projects', label: 'Projets', icon: 'folder' },
    { path: '/tasks', label: 'Tâches', icon: 'task' },
    { path: '/kanban', label: 'Kanban', icon: 'board' },
    { path: '/users', label: 'Utilisateurs', icon: 'users' },
    { path: '/tags', label: 'Tags', icon: 'tag' },
  ];
  results = computed(() => {
    const q = this.searchText().trim().toLocaleLowerCase('fr');
    const projects = this.workspace.projects()
      .filter(p => !q || p.name.toLocaleLowerCase('fr').includes(q))
      .map(p => ({ id: 'project-' + p.id, label: p.name, kind: 'Projet', icon: 'folder', path: '/projects' }));
    const tasks = q ? this.workspace.tasks()
      .filter(t => t.name.toLocaleLowerCase('fr').includes(q))
      .map(t => ({ id: 'task-' + t.id, label: t.name, kind: 'Tâche', icon: 'task', path: '/tasks' })) : [];
    return [...projects, ...tasks].slice(0, 8);
  });
  constructor() { this.workspace.refresh(); }
  title() {
    return [...this.links, { path: '/profile', label: 'Mon profil' }].find(
      l => this.router.url.split('?')[0] === l.path,
    )?.label || 'Espace de travail';
  }
  initials() {
    return (this.session.account()?.name || '?').split(' ').map(x => x[0]).slice(0, 2).join('').toUpperCase();
  }
  logout() {
    this.session.clear();
    this.workspace.reset();
    this.menu.set(false);
    void this.router.navigate(['/auth']);
  }
  openSearch() {
    this.menu.set(false);
    this.searchText.set('');
    this.searchOpen.set(true);
    setTimeout(() => this.searchInput?.nativeElement.focus());
  }
  closeSearch() {
    this.searchOpen.set(false);
    setTimeout(() => this.searchTrigger?.nativeElement.focus());
  }
  goToResult(result: {path: string; label: string}) {
    this.searchOpen.set(false);
    void this.router.navigate([result.path], {queryParams: {q: result.label}});
  }
  updateSearch(event: Event) { this.searchText.set((event.target as HTMLInputElement).value); }
  @HostListener('document:keydown', ['$event'])
  shortcuts(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (this.searchOpen()) this.closeSearch(); else this.openSearch();
    } else if (event.key === 'Escape') {
      if (this.searchOpen()) this.closeSearch();
      this.menu.set(false);
    }
  }
  trapSearchFocus(event: KeyboardEvent) {
    if (event.key !== 'Tab') return;
    const items = Array.from((event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('button, input'));
    if (!items.length) return;
    if (event.shiftKey && document.activeElement === items[0]) {
      event.preventDefault(); items[items.length - 1].focus();
    } else if (!event.shiftKey && document.activeElement === items[items.length - 1]) {
      event.preventDefault(); items[0].focus();
    }
  }
}
