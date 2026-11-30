import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivityService } from './activity.service';

describe('Consulta y envío de actividades', () => {
  let service: ActivityService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ActivityService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('obtiene inicio real de prácticas sin imponer inicio de mes', () => {
    let range: unknown;
    service.dateRange().subscribe((r) => (range = r));
    http.expectOne('/api/v1/activities/date-range').flush({ from: '2026-10-05', to: '2026-11-27' });
    expect(range).toEqual({ from: '2026-10-05', to: '2026-11-27' });
  });
  it('conserva rango y paginación en la consulta y observación del rechazo', () => {
    let result: any;
    service.listPage('2026-10-05', '2026-11-27', 1, 15).subscribe((r) => (result = r));
    const req = http.expectOne((r) => r.url === '/api/v1/activities/page');
    expect(req.request.params.get('from')).toBe('2026-10-05');
    expect(req.request.params.get('page')).toBe('1');
    req.flush({
      content: [{ id: 9, status: 'RECHAZADA', observation: 'Detalla el resultado obtenido.' }],
      totalElements: 16,
    });
    expect(result.content[0].observation).toBe('Detalla el resultado obtenido.');
  });
  it('envía varias actividades manteniendo descripciones y horas', () => {
    const body = {
      date: '2026-11-27',
      activities: [
        { description: 'Análisis', durationHours: 2 },
        { description: 'Pruebas', durationHours: 4 },
      ],
    };
    service.createBatch(body).subscribe();
    const req = http.expectOne('/api/v1/activities/batch');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush([]);
  });
  it('propaga un rechazo de regla de negocio sin convertirlo en éxito', () => {
    const fail = vi.fn();
    service
      .create({ date: '2026-11-28', description: 'Pruebas', durationHours: 2 })
      .subscribe({ error: fail });
    http
      .expectOne('/api/v1/activities')
      .flush(
        { detail: 'No se permite registrar en fines de semana.' },
        { status: 422, statusText: 'Unprocessable Entity' },
      );
    expect(fail.mock.calls[0][0].status).toBe(422);
  });
  it('elimina la actividad identificada', () => {
    service.delete(9).subscribe();
    const req = http.expectOne('/api/v1/activities/9');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });
  it('envía a revisión sin reenviar ni modificar la descripción', () => {
    service.submit(9).subscribe();
    const req = http.expectOne('/api/v1/activities/9/submissions');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush({});
  });
});
