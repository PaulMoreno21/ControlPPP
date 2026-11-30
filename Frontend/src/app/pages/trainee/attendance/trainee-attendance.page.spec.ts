import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Subject, of } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { TraineeAttendancePage } from './trainee-attendance.page';
import { AttendanceService } from '../../../core/attendance/attendance.service';
import { AuthService } from '../../../core/auth/auth.service';
import { Attendance } from '../../../core/attendance/attendance.models';

describe('Pantalla de jornada del practicante', () => {
  let fixture: ComponentFixture<TraineeAttendancePage>;
  let today: Subject<Attendance | null>;
  let mutation: Subject<Attendance>;
  let api: any;
  const row: Attendance = {
    id: 1,
    date: '2026-11-27',
    checkIn: '2026-11-27T08:00:00',
    checkOut: null,
  };
  beforeEach(async () => {
    sessionStorage.clear();
    today = new Subject();
    mutation = new Subject();
    api = {
      getToday: vi.fn(() => today),
      getHistoryPage: vi.fn(() => of({ content: [], totalElements: 0 })),
      checkIn: vi.fn(() => mutation),
      checkOut: vi.fn(() => mutation),
    };
    await TestBed.configureTestingModule({
      imports: [TraineeAttendancePage],
      providers: [
        { provide: AttendanceService, useValue: api },
        { provide: AuthService, useValue: { session: () => ({ user: { id: 3 } }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TraineeAttendancePage);
    fixture.detectChanges();
  });
  afterEach(() => {
    fixture.destroy();
    sessionStorage.clear();
  });
  it('muestra jornada existente al abrir la pestaña sin pulsar registrar', async () => {
    today.next(row);
    today.complete();
    await fixture.whenStable();
    expect(fixture.componentInstance.loading).toBe(false);
    expect(fixture.componentInstance.status).toBe('IN_PROGRESS');
    expect(fixture.nativeElement.textContent).toContain('08:00');
    expect(fixture.nativeElement.textContent).toContain('Registrar salida');
  });
  it('termina registrando y cambia el botón a salida con hora del servidor', async () => {
    today.next(null);
    today.complete();
    fixture.componentInstance.registerCheckIn();
    expect(fixture.componentInstance.saving).toBe(true);
    mutation.next(row);
    mutation.complete();
    await fixture.whenStable();
    expect(fixture.componentInstance.saving).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Registrar salida');
    expect(fixture.componentInstance.attendance?.checkIn).toBe(row.checkIn);
  });
  it('no duplica solicitudes si se pulsa dos veces', () => {
    fixture.componentInstance.registerCheckIn();
    fixture.componentInstance.registerCheckIn();
    expect(api.checkIn).toHaveBeenCalledOnce();
    mutation.complete();
  });
  it('libera el botón y muestra aviso tras fallo al registrar', async () => {
    today.next(null);
    today.complete();
    fixture.componentInstance.registerCheckIn();
    mutation.error(new HttpErrorResponse({ status: 500 }));
    today.complete();
    await fixture.whenStable();
    expect(fixture.componentInstance.saving).toBe(false);
    expect(fixture.componentInstance.errorMessage).not.toBe('');
  });
  it('calcula total de jornada cerrada de seis horas', () =>
    expect(
      fixture.componentInstance.workedDuration({ ...row, checkOut: '2026-11-27T14:00:00' }),
    ).toBe('6 h 00 min'));
  it('no presenta horas trabajadas finales si falta salida', () =>
    expect(fixture.componentInstance.workedDuration(row)).toBe('Pendiente'));
});
