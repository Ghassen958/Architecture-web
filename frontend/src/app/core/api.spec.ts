import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { errorMessage, ProjectsApi, TasksApi } from './api';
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
describe('Messages de service indisponible', () => {
  const message = (status: number, error: unknown) =>
    errorMessage(new HttpErrorResponse({ status, error }));
  const refused = (port: number) => ({
    message: `connection error: desc = "transport: Error while dialing dial tcp 172.20.0.7:${port}: connect: connection refused"`,
  });
  it.each([
    [50051, 'user'],
    [50052, 'project'],
    [50053, 'task'],
    [50059, 'api'],
  ])('nomme le service du port %i', (port, service) => {
    expect(message(503, refused(port))).toBe(
      `Service « ${service} » indisponible (HTTP 503) : dial tcp 172.20.0.7:${port}: connect: connection refused`,
    );
  });
  it('nomme le service introuvable par DNS', () => {
    const text = message(503, { message: 'dial tcp: lookup task on 127.0.0.11:53: no such host' });
    expect(text).toContain('Service « task » indisponible');
  });
  it('désigne la Gateway quand la réponse vient du serveur web', () => {
    expect(message(502, '<html>502 Bad Gateway</html>')).toBe(
      'Service « gateway » indisponible (HTTP 502).',
    );
  });
  it('conserve le message d’un service non identifié', () => {
    expect(message(503, { message: 'overloaded' })).toBe(
      'Un service est indisponible (HTTP 503) : overloaded',
    );
  });
});
