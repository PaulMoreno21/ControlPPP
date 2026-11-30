import { TestBed, ComponentFixture } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of } from 'rxjs';
import { TraineeActivitiesPage } from './trainee-activities.page';
import { ActivityService } from '../../../core/activities/activity.service';
import { AuthService } from '../../../core/auth/auth.service';
import { Activity } from '../../../core/activities/activity.models';

describe('Pantalla Mis actividades', () => {
  let fixture: ComponentFixture<TraineeActivitiesPage>;
  let page: Subject<any>;
  let api: any;
  const activity: Activity = {
    id: 9,
    date: '2026-10-05',
    description: 'Preparar el informe',
    durationHours: 2,
    status: 'RECHAZADA',
    lastSubmittedAt: null,
    observation: 'Incluye los resultados de las pruebas.',
    reviewedAt: null,
  };
  beforeEach(async () => {
    page = new Subject();
    api = {
      dateRange: vi.fn(() => of({ from: '2026-10-05', to: '2026-11-27' })),
      listPage: vi.fn(() => page),
      list: vi.fn(() => of([])),
      listPending: vi.fn(() => of([])),
      delete: vi.fn(() => of(undefined)),
    };
    await TestBed.configureTestingModule({
      imports: [TraineeActivitiesPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: {}, queryParamMap: convertToParamMap({}) } },
        },
        { provide: ActivityService, useValue: api },
        { provide: AuthService, useValue: { session: () => ({ user: { id: 3 } }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TraineeActivitiesPage);
    fixture.detectChanges();
  });
  afterEach(() => fixture.destroy());
  const resolve = () => {
    page.next({ content: [activity], totalElements: 1 });
    page.complete();
  };
  it('consulta desde el primer día real y presenta rechazo sin pulsar calendario', async () => {
    resolve();
    await fixture.whenStable();
    expect(fixture.componentInstance.from).toBe('05/10/2026');
    expect(api.listPage).toHaveBeenCalledWith('2026-10-05', '2026-11-27', 0, 15);
    expect(fixture.componentInstance.loading).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Preparar el informe');
    expect(fixture.nativeElement.textContent).toContain('Incluye los resultados de las pruebas.');
  });
  it('Consultar libera indicador al terminar respuesta', async () => {
    resolve();
    page = new Subject();
    fixture.componentInstance.search();
    expect(fixture.componentInstance.loading).toBe(true);
    resolve();
    await fixture.whenStable();
    expect(fixture.componentInstance.loading).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Preparar el informe');
  });
  it('muestra error y termina carga si falla la consulta', async () => {
    page.error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();
    expect(fixture.componentInstance.loading).toBe(false);
    expect(fixture.componentInstance.errorMessage).not.toBe('');
  });
  it('no consulta rangos invertidos', () => {
    resolve();
    api.listPage.mockClear();
    fixture.componentInstance.from = '27/11/2026';
    fixture.componentInstance.to = '05/10/2026';
    fixture.componentInstance.search();
    expect(api.listPage).not.toHaveBeenCalled();
    expect(fixture.componentInstance.errorMessage).not.toBe('');
  });
  it('al corregir rechazo muestra observación y permite modificar borrador de otra fecha', () => {
    resolve();
    fixture.componentInstance.edit(activity);
    expect(fixture.componentInstance.editingObservation).toBe(activity.observation);
    fixture.componentInstance.form.controls.date.setValue('30/11/2026');
    expect(fixture.componentInstance.form.controls.date.hasError('maxDate')).toBe(false);
  });
  it('bloquea fecha futura cuando se trata de creación', () => {
    resolve();
    fixture.componentInstance.form.controls.date.setValue('31/12/2099');
    expect(fixture.componentInstance.form.controls.date.hasError('maxDate')).toBe(true);
  });
  it('permite corregir borrador o rechazo, pero no actividad aceptada', () => {
    expect(fixture.componentInstance.canEdit({ ...activity, status: 'BORRADOR' })).toBe(true);
    expect(fixture.componentInstance.canEdit(activity)).toBe(true);
    expect(fixture.componentInstance.canEdit({ ...activity, status: 'ACEPTADA' })).toBe(false);
  });
  it('cuenta actividades registradas y nuevas dentro de seis horas', () => {
    fixture.componentInstance.dailyActivities = [{ ...activity, durationHours: 4 }];
    fixture.componentInstance.activityEntries = [
      { id: 1, description: 'Pruebas', durationHours: 2 },
    ];
    expect(fixture.componentInstance.totalHours).toBe(6);
    expect(fixture.componentInstance.availableHours).toBe(0);
  });
});
