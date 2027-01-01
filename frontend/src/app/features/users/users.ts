import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WorkspacePage } from '../workspace/workspace-page';
import { Icon } from '../../core/icons';
import { Dialog, Field } from '../../shared/dialog';
import { Session } from '../../core/session';
import { Person } from '../../core/models';

@Component({
  selector: 'app-users',
  imports: [Icon, Dialog, RouterLink],
  templateUrl: './users.html',
  styleUrl: './users.scss',
})
export class UsersPage extends WorkspacePage {
  private readonly currentSession = inject(Session);
  private readonly localEntries = signal<Person[]>(this.readDirectory());
  readonly editing = signal<Person | null>(null);
  readonly directoryModal = signal(false);
  readonly directoryError = signal('');
  readonly expanded = signal('');
  readonly directory = computed(() => {
    const entries = new Map(this.ws.users().map(u => [u.id, u]));
    for (const person of this.localEntries()) entries.set(person.id, person);
    return [...entries.values()];
  });
  readonly visiblePeople = computed(() => {
    const q = this.searchText().trim().toLocaleLowerCase('fr');
    return this.directory().filter(u => (u.name + ' ' + u.email + ' ' + u.id)
      .toLocaleLowerCase('fr').includes(q)).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  });
  readonly directoryFields = computed<Field[]>(() => {
    const person = this.editing();
    return [
      { key: 'id', label: 'Identifiant du membre existant', required: true, value: person?.id || '' },
      { key: 'name', label: 'Nom affiché localement', required: true, value: person?.name || '' },
      { key: 'email', label: 'E-mail affiché localement', value: person?.email || '' },
    ];
  });
  assignedTasks(id: string) { return this.ws.tasks().filter(t => t.assignedUserId === id); }
  private storageKey() { return 'mosaic.directory.' + (this.currentSession.account()?.id || ''); }
  private readDirectory(): Person[] {
    try {
      const data: unknown = JSON.parse(localStorage.getItem(this.storageKey()) || '[]');
      return Array.isArray(data) ? data.filter((p): p is Person =>
        !!p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.email === 'string') : [];
    } catch { return []; }
  }
  openDirectory(person: Person | null = null) {
    this.editing.set(person);
    this.directoryError.set('');
    this.directoryModal.set(true);
  }
  saveDirectory(values: Record<string, string>) {
    const person = { id: values['id'].trim(), name: values['name'].trim(), email: (values['email'] || '').trim() };
    if (!person.id || !person.name) {
      this.directoryError.set('L’identifiant et le nom sont requis.');
      return;
    }
    const original = this.editing();
    if ((!original || original.id !== person.id) && this.directory().some(p => p.id === person.id)) {
      this.directoryError.set('Cet identifiant figure déjà dans le répertoire.');
      return;
    }
    if (original && original.id !== person.id) {
      this.directoryError.set('L’identifiant d’un membre existant ne peut pas être modifié.');
      return;
    }
    const entries = [...this.localEntries().filter(p => p.id !== person.id), person];
    try { localStorage.setItem(this.storageKey(), JSON.stringify(entries)); }
    catch { this.directoryError.set('Impossible d’enregistrer dans ce navigateur.'); return; }
    this.localEntries.set(entries);
    this.directoryModal.set(false);
    this.notice.set('Répertoire local mis à jour.');
  }
  togglePerson(id: string) { this.expanded.set(this.expanded() === id ? '' : id); }
}
