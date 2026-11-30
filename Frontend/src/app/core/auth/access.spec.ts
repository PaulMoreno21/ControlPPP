import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  provideRouter,
} from '@angular/router';
import { signal } from '@angular/core';
import { AuthService } from './auth.service';
import { authGuard } from './auth.guard';
import { roleGuard } from './role.guard';

describe('Protección de rutas', () => {
  let authenticated: ReturnType<typeof signal<boolean>>;
  let user: { roles: string[]; passwordChangeRequired: boolean };
  const route = {} as ActivatedRouteSnapshot;
  const state = (url: string) => ({ url }) as RouterStateSnapshot;
  beforeEach(() => {
    authenticated = signal(true);
    user = { roles: ['PRACTICANTE'], passwordChangeRequired: false };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { isAuthenticated: authenticated, session: () => ({ user }) },
        },
      ],
    });
  });
  const run = (url: string) => TestBed.runInInjectionContext(() => authGuard(route, state(url)));
  const serialized = (result: unknown) => TestBed.inject(Router).serializeUrl(result as never);
  it('redirige al login sin sesión', () => {
    authenticated.set(false);
    expect(serialized(run('/inicio'))).toBe('/login');
  });
  it('obliga a cambiar contraseña temporal', () => {
    user.passwordChangeRequired = true;
    expect(serialized(run('/inicio'))).toBe('/cuenta/seguridad');
  });
  it('permite acceder al cambio de contraseña obligatorio', () => {
    user.passwordChangeRequired = true;
    expect(run('/cuenta/seguridad')).toBe(true);
  });
  it('permite navegar con sesión válida', () => expect(run('/inicio')).toBe(true));
  it('impide acceder a administración con rol de practicante', () =>
    expect(
      serialized(
        TestBed.runInInjectionContext(() => roleGuard('ADMIN_GENERAL')(route, state('/admin'))),
      ),
    ).toBe('/inicio'));
  it('admite cualquiera de los roles autorizados en una cuenta multirrol', () => {
    user.roles = ['ADMIN_LABORATORIO', 'TUTOR_ESPE'];
    expect(
      TestBed.runInInjectionContext(() =>
        roleGuard(['ADMIN_GENERAL', 'TUTOR_ESPE'])(route, state('/tutor')),
      ),
    ).toBe(true);
  });
});
