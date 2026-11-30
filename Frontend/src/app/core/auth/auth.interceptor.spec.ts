import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from './auth.service';
import { authInterceptor } from './auth.interceptor';

describe('Errores de sesión HTTP', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let clear: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    clear = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { clearLocalSession: clear } },
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });
  afterEach(() => backend.verify());
  it('borra sesión al recibir 401 de una consulta protegida y propaga error', () => {
    const error = vi.fn();
    http.get('/api/v1/activities').subscribe({ error });
    backend.expectOne('/api/v1/activities').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(clear).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledOnce();
  });
  it.each(['/api/v1/auth/login', '/api/v1/auth/session', 'https://externo.example/api/v1/data'])(
    'no cierra sesión por un 401 de %s',
    (url) => {
      http.get(url).subscribe({ error: () => {} });
      backend.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
      expect(clear).not.toHaveBeenCalled();
    },
  );
  it.each([403, 422, 429, 500])('conserva sesión ante error %s', (status) => {
    http.get('/api/v1/activities').subscribe({ error: () => {} });
    backend.expectOne('/api/v1/activities').flush({}, { status, statusText: 'Error' });
    expect(clear).not.toHaveBeenCalled();
  });
});
