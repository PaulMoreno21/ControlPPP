import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { LoginResponse } from './auth.models';

describe('Sesión del navegador', () => {
  let service: AuthService;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.fn>;
  const response = (): LoginResponse => ({
    expiresAt: new Date(Date.now() + 28800000).toISOString(),
    idleExpiresAt: new Date(Date.now() + 900000).toISOString(),
    user: {
      id: 3,
      name: 'Cuenta de prueba',
      email: 'prueba@example.invalid',
      roles: ['PRACTICANTE'],
    },
  });
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    navigate = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { url: '/inicio', navigateByUrl: navigate } },
      ],
    });
    service = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    sessionStorage.clear();
    localStorage.clear();
  });
  const login = () => {
    service.login({ email: 'prueba@example.invalid', password: 'Contraseña ficticia' }).subscribe();
    http.expectOne('/api/v1/auth/csrf').flush(null);
    http.expectOne('/api/v1/auth/login').flush(response());
  };
  it('solicita CSRF antes del login y conserva sesión sin persistir credenciales', () => {
    login();
    expect(service.isAuthenticated()).toBe(true);
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
  });
  it('no inicia sesión con credenciales rechazadas', () => {
    const fail = vi.fn();
    service
      .login({ email: 'prueba@example.invalid', password: 'incorrecta' })
      .subscribe({ error: fail });
    http.expectOne('/api/v1/auth/csrf').flush(null);
    http.expectOne('/api/v1/auth/login').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(service.isAuthenticated()).toBe(false);
    expect(fail).toHaveBeenCalledOnce();
  });
  it('restaura sesión desde servidor al iniciar, después de obtener CSRF', () => {
    service.initialize().subscribe();
    http.expectOne('/api/v1/auth/csrf').flush(null);
    http.expectOne('/api/v1/auth/session').flush(response());
    expect(service.isAuthenticated()).toBe(true);
  });
  it('permite cargar login aunque servidor no esté disponible', () => {
    let finished = false;
    service.initialize().subscribe(() => (finished = true));
    http.expectOne('/api/v1/auth/csrf').flush({}, { status: 503, statusText: 'Unavailable' });
    expect(finished).toBe(true);
    expect(service.isAuthenticated()).toBe(false);
  });
  it('cierra sesión en servidor antes de limpiar estado y redirigir', () => {
    login();
    service.logout();
    http.expectOne('/api/v1/auth/csrf').flush(null);
    const req = http.expectOne('/api/v1/auth/logout');
    expect(req.request.method).toBe('POST');
    req.flush(null);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.closingSession()).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/login', { replaceUrl: true });
  });
  it('un fallo de logout conserva sesión y permite reintentar', () => {
    login();
    service.logout();
    http.expectOne('/api/v1/auth/csrf').flush(null);
    http.expectOne('/api/v1/auth/logout').flush({}, { status: 500, statusText: 'Error' });
    expect(service.isAuthenticated()).toBe(true);
    expect(service.closingSession()).toBe(false);
    expect(service.logoutError()).not.toBe('');
  });
  it('no restaura una respuesta de sesión que llegó después del cierre', () => {
    service.refreshSession(false).subscribe();
    const req = http.expectOne('/api/v1/auth/session');
    service.clearLocalSession(false);
    req.flush(response());
    expect(service.isAuthenticated()).toBe(false);
  });
  it('comprueba sesión al vencer inactividad y redirige cuando servidor la rechaza', () => {
    vi.useFakeTimers();
    login();
    vi.advanceTimersByTime(900000);
    http.expectOne('/api/v1/auth/session').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(service.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/login', { replaceUrl: true });
  });
  it('limita la expiración de inactividad al vencimiento absoluto', () => {
    service.refreshSession(false).subscribe();
    const data = response();
    data.idleExpiresAt = new Date(Date.now() + 40000000).toISOString();
    http.expectOne('/api/v1/auth/session').flush(data);
    expect(service.session()?.idleExpiresAt).toBe(Date.parse(data.expiresAt));
  });
});
