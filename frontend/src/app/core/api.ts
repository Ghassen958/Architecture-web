import { Router } from '@angular/router';
import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { catchError, throwError, timeout, TimeoutError } from 'rxjs';
import { environment } from '../../environments/environment';
import { Session } from './session';
import { Account, Project, Tag, Task, TaskInput, TaskStatus, TaskUpdate } from './models';
export const gatewayInterceptor: HttpInterceptorFn = (req, next) => {
  const session = inject(Session);
  const router = inject(Router);
  const token = session.account()?.token;
  const isGateway = req.url.startsWith(environment.apiUrl + '/');
  const request =
    token && isGateway ? req.clone({ setHeaders: { Authorization: 'Bearer ' + token } }) : req;
  return next(request).pipe(
    timeout({ each: 15000 }),
    catchError((err: unknown) => {
      if (isGateway && err instanceof HttpErrorResponse && err.status === 401 && !req.url.includes('/user/')) {
        session.clear();
        void router.navigate(['/auth']);
      }
      return throwError(() => err);
    }),
  );
};
// Ports gRPC internes des services, présents dans les erreurs de connexion.
const SERVICES: Record<string, string> = {
  '50051': 'user',
  '50052': 'project',
  '50053': 'task',
  '50059': 'api',
};
function unavailableMessage(error: HttpErrorResponse): string {
  const detail = error.error?.message;
  // Sans message JSON, la réponse vient du serveur web : la Gateway elle-même est arrêtée.
  if (typeof detail !== 'string' || !detail)
    return 'Service « gateway » indisponible (HTTP ' + error.status + ').';
  const service =
    SERVICES[detail.match(/:(5005[1239])\b/)?.[1] ?? ''] ?? detail.match(/lookup ([\w-]+)/)?.[1];
  const cause = detail.match(/dial tcp[^"]*/)?.[0] ?? detail;
  return (
    (service ? 'Service « ' + service + ' » indisponible' : 'Un service est indisponible') +
    ' (HTTP ' + error.status + ') : ' + cause
  );
}
export function errorMessage(error: unknown): string {
  if (error instanceof TimeoutError)
    return 'Délai dépassé : aucune réponse du serveur après 15 secondes.';
  if (error instanceof HttpErrorResponse) {
    if (error.error?.message?.includes('Delete project tasks first'))
      return 'Supprimez d’abord les tâches de ce projet.';
    if (error.error?.message?.includes('Tag is used by tasks'))
      return 'Ce tag est utilisé par des tâches.';
    if (error.status === 404) return 'Élément introuvable.';
    if (error.status === 409) return 'Ce nom existe déjà.';
    if (error.status === 0)
      return 'Gateway inaccessible. Vérifiez que le service HTTP est démarré.';
    if (error.status === 502 || error.status === 503 || error.status === 504)
      return unavailableMessage(error);
    if (error.status === 401 || error.status === 403)
      return 'Accès refusé. Vérifiez votre session.';
    return error.error?.message || 'La requête a échoué (' + error.status + ').';
  }
  return 'Une erreur est survenue.';
}
@Injectable({ providedIn: 'root' })
export class AuthApi {
  private http = inject(HttpClient);
  login(email: string, password: string) {
    return this.http.post<Account>(environment.apiUrl + '/v1/user/login', { email, password });
  }
  register(name: string, email: string, password: string) {
    return this.http.post<Account>(environment.apiUrl + '/v1/user/register', {
      name,
      email,
      password,
    });
  }
}
@Injectable({ providedIn: 'root' })
export class ProjectsApi {
  private http = inject(HttpClient);
  create(name: string) {
    return this.http.post<Project>(environment.apiUrl + '/v1/project/create', { name });
  }
  get(id: string) {
    return this.http.get<Project>(environment.apiUrl + '/v1/project/get/' + encodeURIComponent(id));
  }
  createTag(projectId: string, name: string) {
    return this.http.post<Tag>(
      environment.apiUrl + '/v1/project/' + encodeURIComponent(projectId) + '/tag/create',
      { name },
    );
  }
  update(id: string, name: string) {
    return this.http.post<Project>(environment.apiUrl + '/v1/project/' + encodeURIComponent(id) + '/update', { name });
  }
  delete(id: string) {
    return this.http.post<Project>(environment.apiUrl + '/v1/project/' + encodeURIComponent(id) + '/delete', {});
  }
  updateTag(projectId: string, tagId: string, name: string) {
    return this.http.post<Tag>(environment.apiUrl + '/v1/project/' + encodeURIComponent(projectId) + '/tag/' + encodeURIComponent(tagId) + '/update', { name });
  }
  deleteTag(projectId: string, tagId: string) {
    return this.http.post<Tag>(environment.apiUrl + '/v1/project/' + encodeURIComponent(projectId) + '/tag/' + encodeURIComponent(tagId) + '/delete', {});
  }
}
@Injectable({ providedIn: 'root' })
export class TasksApi {
  private http = inject(HttpClient);
  list(projectId: string, assignedUserId = '', tagId = '') {
    const params: Record<string, string> = {};
    if (assignedUserId) params['assignedUserId'] = assignedUserId;
    if (tagId) params['tagId'] = tagId;
    return this.http.get<{ tasks?: Task[] }>(
      environment.apiUrl + '/v1/project/' + encodeURIComponent(projectId) + '/task/list',
      { params },
    );
  }
  create(input: TaskInput) {
    return this.http.post<Task>(environment.apiUrl + '/v1/task/create', input);
  }
  updateStatus(taskId: string, status: TaskStatus) {
    return this.http.post<Task>(environment.apiUrl + '/v1/task/update', { taskId, status });
  }
  update(input: TaskUpdate) {
    return this.http.post<Task>(environment.apiUrl + '/v1/task/update', input);
  }
  delete(id: string) {
    return this.http.post<Task>(environment.apiUrl + '/v1/task/' + encodeURIComponent(id) + '/delete', {});
  }
}
