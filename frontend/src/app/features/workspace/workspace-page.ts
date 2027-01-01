import { UsersDirectory, TagsDirectory } from '../../core/directories';
import { Directive, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { finalize, map, Observable } from 'rxjs';
import { Workspace } from '../../core/workspace';
import { Session } from '../../core/session';
import { errorMessage } from '../../core/api';
import { Project, Tag, Task } from '../../core/models';
import { Field } from '../../shared/dialog';
@Directive()
export class WorkspacePage {
  ws = inject(Workspace);
  session = inject(Session);
  private userDirectory = inject(UsersDirectory);
  private tagDirectory = inject(TagsDirectory);
  private route = inject(ActivatedRoute);
  page = toSignal(this.route.data.pipe(map((d) => String(d['page']))), {
    initialValue: 'projects',
  });
  query = toSignal(this.route.queryParamMap.pipe(map((p) => p.get('q') || '')), {
    initialValue: '',
  });
  searchText = signal('');
  filter = signal('');
  view = signal<'cards' | 'table'>('cards');
  modal = signal('');
  busy = signal(false);
  error = signal('');
  notice = signal('');
  selected = signal<Project | null>(null);
  selectedTask = signal<Task | null>(null);
  target = signal<Project | Tag | Task | null>(null);
  titles: Record<string, string> = {
    projects: 'Projets',
    tasks: 'Tâches',
    kanban: 'Kanban',
    users: 'Utilisateurs',
    tags: 'Tags',
    profile: 'Mon profil',
  };
  descriptions: Record<string, string> = {
    projects: 'Organisez et retrouvez vos projets.',
    tasks: 'Consultez et affectez les tâches de vos projets.',
    kanban: 'Vue des tâches de votre espace de travail.',
    users: 'Membres identifiés dans les projets chargés.',
    tags: 'Étiquettes associées aux projets connus.',
    profile: 'Informations de votre compte connecté.',
  };
  constructor() {
    this.route.queryParamMap.subscribe((p) => this.searchText.set(p.get('q') || ''));
    this.route.data.subscribe(() => {
      this.filter.set('');
      this.selected.set(null);
      this.selectedTask.set(null);
      this.notice.set('');
    });
  }
  title = computed(() => this.titles[this.page()] || '');
  matches(value: string) {
    const q = this.searchText().toLocaleLowerCase();
    return value.toLocaleLowerCase().includes(q);
  }
  projects = computed(() => this.ws.projects().filter((p) => this.matches(p.name)));
  tasks = computed(() =>
    this.ws
      .tasks()
      .filter((t) => this.matches(t.name) && (!this.filter() || t.projectId === this.filter())),
  );
  tags = computed(() => this.tagDirectory.entries().filter((t) => this.matches(t.name)));
  users = computed(() =>
    this.userDirectory.entries().filter((u) => this.matches(u.name + ' ' + u.email)),
  );
  taskCount(id: string) {
    return this.ws.tasks().filter((t) => t.projectId === id).length;
  }
  projectName(id: string) {
    return this.ws.projects().find((p) => p.id === id)?.name || id;
  }
  userName(id: string) {
    return this.ws.users().find((u) => u.id === id)?.name || id || 'Non affectée';
  }
  tagName(id: string) {
    return this.ws.tags().find((t) => t.id === id)?.name || id || 'Sans tag';
  }
  initials(name: string) {
    return name
      .split(' ')
      .map((x) => x[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  }
  inputSearch(e: Event) {
    this.searchText.set((e.target as HTMLInputElement).value);
  }
  chooseFilter(e: Event) {
    this.filter.set((e.target as HTMLSelectElement).value);
  }
  show(kind: string, task: Task | null = null) {
    this.selectedTask.set(task);
    this.error.set('');
    this.modal.set(kind);
  }
  manage(kind: string, item: Project | Tag | Task) {
    this.target.set(item);
    this.error.set('');
    this.modal.set(kind);
  }
  deleteDescription = computed(() => {
    if (!this.modal().startsWith('delete')) return '';
    return 'Supprimer « ' + (this.target()?.name || '') + ' » ? Cette action est définitive.';
  });
  fields = computed<Field[]>(() => {
    const opts = (items: { id: string; name: string }[]) =>
      items.map((x) => ({ value: x.id, label: x.name }));
    if (this.modal() === 'editProject' || this.modal() === 'editTag')
      return [{ key: 'name', label: 'Nom', required: true, value: this.target()?.name }];
    if (this.modal() === 'editTask') {
      const task = this.target() as Task;
      return [
        { key: 'name', label: 'Nom de la tâche', required: true, value: task.name },
        { key: 'assignedUserId', label: 'Identifiant du membre affecté', value: task.assignedUserId },
        {
          key: 'tagId', label: 'Tag', value: task.tagId || '',
          options: [{ value: '', label: 'Sans modification' }, ...opts(this.ws.tags().filter(t => t.projectId === task.projectId))],
        },
      ];
    }
    if (this.modal() === 'createTag')
      return [
        { key: 'name', label: 'Nom du tag', required: true, placeholder: 'Ex. Design' },
        {
          key: 'projectId', label: 'Projet', required: true,
          value: this.ws.projects()[0]?.id, options: opts(this.ws.projects()),
        },
      ];
    if (this.modal() === 'createProject')
      return [
        {
          key: 'name',
          label: 'Nom du projet',
          required: true,
          placeholder: 'Ex. Refonte du portail',
        },
      ];
    if (this.modal() === 'openProject')
      return [{ key: 'id', label: 'Identifiant du projet', required: true }];
    if (this.modal() === 'createTask')
      return [
        { key: 'name', label: 'Nom de la tâche', required: true },
        {
          key: 'projectId',
          label: 'Projet',
          required: true,
          value: this.ws.projects()[0]?.id,
          options: opts(this.ws.projects()),
        },
        {
          key: 'tagId',
          label: 'Tag',
          dependsOn: 'projectId',
          options: [
            { value: '', label: 'Sans tag' },
            ...this.ws.tags().map(t => ({ value: t.id, label: t.name, group: t.projectId })),
          ],
        },
        {
          key: 'assignedUserId',
          label: 'Identifiant du membre affecté',
          value: this.session.account()?.id,
          placeholder: 'Identifiant utilisateur',
        },
      ];
    return [];
  });
  modalTitle = computed(
    () =>
      (
        ({
          createProject: 'Créer un projet',
          createTag: 'Créer un tag',
          editProject: 'Modifier le projet',
          editTag: 'Modifier le tag',
          editTask: 'Modifier la tâche',
          deleteProject: 'Supprimer le projet',
          deleteTag: 'Supprimer le tag',
          deleteTask: 'Supprimer la tâche',
          openProject: 'Ouvrir un projet',
          createTask: 'Créer une tâche',
        }) as Record<string, string>
      )[this.modal()] || '',
  );
  save(v: Record<string, string>) {
    let request: Observable<unknown>;
    const kind = this.modal();
    const target = this.target();
    if ((kind.startsWith('edit') || kind.startsWith('delete')) && !target) return;
    if (kind.startsWith('edit') && !v['name']?.trim()) {
      this.error.set('Le nom est requis.');
      return;
    }
    if (kind === 'createProject') request = this.ws.create(v['name'].trim());
    else if (kind === 'editProject') request = this.ws.updateProject(target!.id, v['name'].trim());
    else if (kind === 'deleteProject') request = this.ws.deleteProject(target!.id);
    else if (kind === 'editTag') request = this.ws.updateTag((target as Tag).projectId, target!.id, v['name'].trim());
    else if (kind === 'deleteTag') request = this.ws.deleteTag((target as Tag).projectId, target!.id);
    else if (kind === 'editTask') request = this.ws.updateTask({
      taskId: target!.id, name: v['name'].trim(),
      assignedUserId: v['assignedUserId'] || undefined, tagId: v['tagId'] || undefined,
    });
    else if (kind === 'deleteTask') request = this.ws.deleteTask(target!.id);
    else if (kind === 'createTag') {
      const name = v['name'].trim();
      if (!name || name.length > 50) {
        this.error.set('Le nom du tag doit contenir entre 1 et 50 caractères.');
        return;
      }
      request = this.ws.createTag(v['projectId'], name);
    }
    else if (kind === 'openProject') request = this.ws.open(v['id'].trim());
    else if (kind === 'createTask')
      request = this.ws.createTask({
        name: v['name'].trim(),
        projectId: v['projectId'],
        tagId: v['tagId'] || '',
        assignedUserId: v['assignedUserId'] || '',
      });
    else return;
    this.busy.set(true);
    this.error.set('');
    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (result) => {
        if (kind === 'deleteProject') this.ws.forget(target!.id);
        if (kind === 'deleteProject' || kind === 'editProject') this.selected.set(null);
        if (kind === 'deleteTask' || kind === 'editTask') this.selectedTask.set(null);
        if (kind === 'createProject' || kind === 'openProject') {
          const p = result as Project;
          if (!p.id) {
            this.error.set('Réponse de projet incomplète.');
            return;
          }
          this.ws.remember(p.id);
        }
        this.modal.set('');
        this.notice.set(kind === 'openProject' ? 'Projet ouvert.' : 'Modification enregistrée.');
        this.ws.refresh();
      },
      error: (e) => this.error.set(errorMessage(e)),
    });
  }
  selectTask(t: Task) {
    this.selectedTask.set(this.selectedTask()?.id === t.id ? null : t);
  }
  selectProject(p: Project) {
    this.selected.set(this.selected()?.id === p.id ? null : p);
  }
}
