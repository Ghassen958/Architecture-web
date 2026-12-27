import { Routes } from '@angular/router';
import { authGuard } from './core/guards';
export const routes: Routes = [
  { path: 'auth', loadComponent: () => import('./features/auth/auth').then((m) => m.AuthPage) },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'projects',
        data: { page: 'projects' },
        loadComponent: () => import('./features/projects/projects').then((m) => m.ProjectsPage),
      },
      {
        path: 'tasks',
        data: { page: 'tasks' },
        loadComponent: () => import('./features/tasks/tasks').then((m) => m.TasksPage),
      },
      {
        path: 'kanban',
        data: { page: 'kanban' },
        loadComponent: () => import('./features/kanban/kanban').then((m) => m.KanbanPage),
      },
      {
        path: 'users',
        data: { page: 'users' },
        loadComponent: () => import('./features/users/users').then((m) => m.UsersPage),
      },
      {
        path: 'tags',
        data: { page: 'tags' },
        loadComponent: () => import('./features/tags/tags').then((m) => m.TagsPage),
      },
      {
        path: 'profile',
        data: { page: 'profile' },
        loadComponent: () => import('./features/profile/profile').then((m) => m.ProfilePage),
      },
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
    ],
  },
  { path: '**', redirectTo: '' },
];
