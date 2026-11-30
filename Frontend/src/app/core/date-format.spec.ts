import { FormControl } from '@angular/forms';
import { ddMmYyyyValidator, notAfterDateValidator, toDisplayDate, toIsoDate } from './date-format';

describe('Fechas de los formularios', () => {
  it('muestra día/mes/año sin convertir de zona horaria', () =>
    expect(toDisplayDate('2026-10-05')).toBe('05/10/2026'));
  it('admite un 29 de febrero de año bisiesto', () =>
    expect(toIsoDate('29/02/2028')).toBe('2028-02-29'));
  it.each(['29/02/2026', '31/04/2026', '00/10/2026', '05/13/2026', '2026-10-05', '5/10/2026'])(
    'rechaza fecha inválida %s',
    (value) => expect(toIsoDate(value)).toBeNull(),
  );
  it('separa fecha vacía de la validación requerida', () =>
    expect(ddMmYyyyValidator(new FormControl(''))).toBeNull());
  it('informa formato inválido en el formulario', () =>
    expect(ddMmYyyyValidator(new FormControl('31/02/2026'))).toEqual({ dateFormat: true }));
  it('bloquea una fecha de creación posterior al máximo', () =>
    expect(notAfterDateValidator('2026-11-27')(new FormControl('28/11/2026'))).toEqual({
      maxDate: true,
    }));
  it('permite registrar actividades de fechas pasadas y del día', () => {
    for (const value of ['05/10/2026', '27/11/2026'])
      expect(notAfterDateValidator('2026-11-27')(new FormControl(value))).toBeNull();
  });
});
