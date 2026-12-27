import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ProjectsApi, TasksApi } from './api';
import { environment } from '../../environments/environment';
describe('Services de projets et tâches', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('charge un projet par identifiant', () => {
    TestBed.inject(ProjectsApi)
      .get('12')
      .subscribe((p) => expect(p.name).toBe('Projet'));
    const req = http.expectOne(environment.apiUrl + '/v1/project/get/12');
    expect(req.request.method).toBe('GET');
    req.flush({ id: '12', name: 'Projet' });
  });
  it('crée un tag dans le projet choisi', () => {
    TestBed.inject(ProjectsApi).createTag('12', 'Design').subscribe((tag) => {
      expect(tag.projectId).toBe('12');
    });
    const req = http.expectOne(environment.apiUrl + '/v1/project/12/tag/create');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'Design' });
    req.flush({ id: '4', name: 'Design', projectId: '12' });
  });
  it('transmet les filtres de tâches', () => {
    TestBed.inject(TasksApi).list('12', '34', '56').subscribe();
    const req = http.expectOne((r) => r.url === environment.apiUrl + '/v1/project/12/task/list');
    expect(req.request.params.get('assignedUserId')).toBe('34');
    expect(req.request.params.get('tagId')).toBe('56');
    req.flush({ tasks: [] });
  });
  it('enregistre le statut d’une tâche', () => {
    TestBed.inject(TasksApi).updateStatus('12', 'in_progress').subscribe();
    const req = http.expectOne(environment.apiUrl + '/v1/task/update');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ taskId: '12', status: 'in_progress' });
    req.flush({ id: '12', status: 'in_progress' });
  });
});
