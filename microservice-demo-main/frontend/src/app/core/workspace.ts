import { Subscription } from 'rxjs';
import { computed, inject, Injectable, signal } from '@angular/core';
import { forkJoin, of, catchError, finalize, map, switchMap } from 'rxjs';
import { ProjectsApi, TasksApi, errorMessage } from './api';
import { Session } from './session';
import { Project, Task, TaskStatus, TaskUpdate } from './models';
@Injectable({ providedIn: 'root' })
export class Workspace {
  private pending?: Subscription;
  private session = inject(Session);
  private projectsApi = inject(ProjectsApi);
  private tasksApi = inject(TasksApi);
  readonly projects = signal<Project[]>([]);
  readonly tasks = signal<Task[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly tags = computed(() => this.projects().flatMap((p) => p.tags || []));
  readonly users = computed(() => {
    const account = this.session.account();
    const people = new Map<string, { id: string; name: string; email: string }>();
    if (account) people.set(account.id, account);
    for (const task of this.tasks()) {
      if (task.assignedUser) people.set(task.assignedUser.id, task.assignedUser);
      else if (task.assignedUserId && !people.has(task.assignedUserId))
        people.set(task.assignedUserId, {
          id: task.assignedUserId,
          name: 'Membre ' + task.assignedUserId,
          email: '',
        });
    }
    return [...people.values()];
  });
  private key() {
    return 'demo.projects.' + (this.session.account()?.id || '');
  }
  private ids(): string[] {
    try {
      return JSON.parse(localStorage.getItem(this.key()) || '[]') as string[];
    } catch {
      return [];
    }
  }
  remember(id: string) {
    localStorage.setItem(this.key(), JSON.stringify([id, ...this.ids().filter((x) => x !== id)]));
  }
  forget(id: string) {
    localStorage.setItem(this.key(), JSON.stringify(this.ids().filter(x => x !== id)));
  }
  reset() {
    this.pending?.unsubscribe();
    this.loading.set(false);
    this.projects.set([]);
    this.tasks.set([]);
    this.error.set('');
  }
  refresh() {
    this.pending?.unsubscribe();
    const ids = this.ids();
    this.error.set('');
    if (!ids.length) {
      this.reset();
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    const failures: string[] = [];
    this.pending = forkJoin(
      ids.map((id) =>
        this.projectsApi.get(id).pipe(
          catchError((e) => {
            failures.push(errorMessage(e));
            return of(null);
          }),
        ),
      ),
    )
      .pipe(
        switchMap((items) => {
          const projects = items.filter((p): p is Project => !!p && !!p.id);
          this.projects.set(projects);
          return projects.length
            ? forkJoin(
                projects.map((p) =>
                  this.tasksApi.list(p.id).pipe(
                    map((r) => r.tasks || []),
                    catchError((e) => {
                      failures.push(errorMessage(e));
                      return of([] as Task[]);
                    }),
                  ),
                ),
              )
            : of([] as Task[][]);
        }),
        finalize(() => this.loading.set(false)),
      )
      .subscribe((groups) => {
        this.tasks.set(groups.flat());
        if (failures.length) this.error.set(failures[0]);
      });
  }
  open(id: string) {
    return this.projectsApi.get(id);
  }
  create(name: string) {
    return this.projectsApi.create(name);
  }
  createTag(projectId: string, name: string) {
    return this.projectsApi.createTag(projectId, name);
  }
  updateProject(id: string, name: string) { return this.projectsApi.update(id, name); }
  deleteProject(id: string) { return this.projectsApi.delete(id); }
  updateTag(projectId: string, id: string, name: string) { return this.projectsApi.updateTag(projectId, id, name); }
  deleteTag(projectId: string, id: string) { return this.projectsApi.deleteTag(projectId, id); }
  updateTask(input: TaskUpdate) { return this.tasksApi.update(input); }
  deleteTask(id: string) { return this.tasksApi.delete(id); }
  createTask(input: Parameters<TasksApi['create']>[0]) {
    return this.tasksApi.create(input);
  }
  updateTaskStatus(taskId: string, status: TaskStatus) {
    return this.tasksApi.updateStatus(taskId, status);
  }
}
