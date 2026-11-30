import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivityReportService } from './activity-report.service';

describe('Exportación de bitácora', () => {
  let service: ActivityReportService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ActivityReportService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  it.each(['csv', 'pdf', 'xlsx', 'docx'] as const)(
    'descarga %s desde el inicio de prácticas y conserva nombre del archivo',
    (format) => {
      let response: any;
      service
        .exportBitacora(3, '2026-10-05', '2026-11-27', format)
        .subscribe((r) => (response = r));
      const req = http.expectOne((r) => r.url === '/api/v1/reports/trainees/3/bitacora');
      expect(req.request.params.get('from')).toBe('2026-10-05');
      expect(req.request.params.get('format')).toBe(format);
      expect(req.request.responseType).toBe('blob');
      const blob = new Blob(['prueba']);
      req.flush(blob, {
        headers: { 'Content-Disposition': `attachment; filename="bitacora.${format}"` },
      });
      expect(response.body).toBe(blob);
      expect(response.headers.get('Content-Disposition')).toContain(`bitacora.${format}`);
    },
  );
  it('propaga denegación de exportación para mostrar el aviso de error', () => {
    const fail = vi.fn();
    service.exportBitacora(3, '2026-10-05', '2026-11-27', 'pdf').subscribe({ error: fail });
    http
      .expectOne((r) => r.url.includes('/bitacora'))
      .flush(new Blob([]), { status: 403, statusText: 'Forbidden' });
    expect(fail).toHaveBeenCalledOnce();
  });
});
