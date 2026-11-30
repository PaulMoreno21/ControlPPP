import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AttendanceService } from './attendance.service';

describe('Peticiones de asistencia', () => {
  let service: AttendanceService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(AttendanceService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it('interpreta 204 como ausencia de jornada', () => {
    let result: unknown = true;
    service.getToday().subscribe((r) => (result = r));
    http
      .expectOne('/api/v1/attendance/today')
      .flush(null, { status: 204, statusText: 'No Content' });
    expect(result).toBeNull();
  });
  it.each(['checkIn', 'checkOut'] as const)('%s no envía hora del cliente', (method) => {
    service[method]().subscribe();
    const req = http.expectOne(
      '/api/v1/attendance/' + (method === 'checkIn' ? 'check-in' : 'check-out'),
    );
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({});
    req.flush({});
  });
  it('consulta historial paginado sin descargar toda la tabla', () => {
    service.getHistoryPage(2, 15).subscribe();
    const req = http.expectOne((r) => r.url === '/api/v1/attendance/history/page');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('size')).toBe('15');
    req.flush({ content: [], totalElements: 0 });
  });
});
