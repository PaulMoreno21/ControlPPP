import { FormControl } from '@angular/forms';
import { userIdentityValidators } from './managed-user-validation';

describe('Validación de identidad de usuarios', () => {
  it.each(['1234567890', 'ABC123', '1'])('acepta identificación %s', (value) =>
    expect(new FormControl(value, userIdentityValidators.nationalId).valid).toBe(true),
  );
  it.each(['', '12345678901', '12 34', '<script>'])('rechaza identificación %s', (value) =>
    expect(new FormControl(value, userIdentityValidators.nationalId).valid).toBe(false),
  );
  it.each(['José María', 'María-José', "O'Connor"])('admite nombre %s', (value) =>
    expect(new FormControl(value, userIdentityValidators.firstName).valid).toBe(true),
  );
  it.each(['123', '<script>', '   ', 'A'.repeat(101)])('rechaza nombre inválido', (value) =>
    expect(new FormControl(value, userIdentityValidators.firstName).valid).toBe(false),
  );
  it('valida el valor recortado que se enviará sin modificar el control', () => {
    const c = new FormControl('  María  ', userIdentityValidators.firstName);
    expect(c.valid).toBe(true);
    expect(c.value).toBe('  María  ');
  });
  it.each(['sin-arroba', 'a@dominio', 'a@@dominio.ec', 'a b@dominio.ec'])(
    'rechaza correo %s',
    (value) => expect(new FormControl(value, userIdentityValidators.email).valid).toBe(false),
  );
  it('admite correo institucional válido', () =>
    expect(new FormControl('persona@espe.edu.ec', userIdentityValidators.email).valid).toBe(true));
});
