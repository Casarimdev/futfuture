import { describe, expect, it } from 'vitest';
import { createSchoolSchema, fieldErrors, PHONE_INVALID_MESSAGE, toBrazilE164 } from '../src';

describe('toBrazilE164', () => {
  it.each([
    ['(12) 99123-4567', '+5512991234567'],
    ['12991234567', '+5512991234567'],
    ['+55 12 99123-4567', '+5512991234567'],
    ['55 12 99123 4567', '+5512991234567'],
    ['012 99123-4567', '+5512991234567'],
    ['(12) 3632-1234', '+551236321234'],
    // DDD 55 (RS) sem o código do país
    ['(55) 99123-4567', '+5555991234567'],
  ])('%s → %s', (input, expected) => {
    expect(toBrazilE164(input)).toBe(expected);
  });

  it.each([
    '',
    '99123-4567', // sem DDD
    '(12) 9123-456', // curto
    '(12) 89123-4567', // 9 dígitos sem começar por 9
    '(01) 99123-4567', // DDD inválido
    '+1 212 555 0100', // outro país
    '(12) 99123-45678', // longo
  ])('recusa %s', (input) => {
    expect(toBrazilE164(input)).toBeNull();
  });
});

describe('createSchoolSchema', () => {
  it('normaliza os campos', () => {
    expect(
      createSchoolSchema.parse({
        name: '  Escolinha Bola de Ouro ',
        phone: '(12) 99123-4567',
        city: ' Taubaté ',
        state: 'sp',
      }),
    ).toEqual({
      name: 'Escolinha Bola de Ouro',
      phone: '+5512991234567',
      city: 'Taubaté',
      state: 'SP',
    });
  });

  it('cidade e estado vazios viram null', () => {
    const data = createSchoolSchema.parse({
      name: 'Escola',
      phone: '12991234567',
      city: '  ',
      state: '',
    });
    expect(data.city).toBeNull();
    expect(data.state).toBeNull();
  });

  it('mostra o erro de cada campo', () => {
    const result = createSchoolSchema.safeParse({
      name: ' ',
      phone: '9123',
      city: '',
      state: 'XX',
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrors(result.error)).toEqual({
      name: 'Digite o nome da escola.',
      phone: PHONE_INVALID_MESSAGE,
      state: 'Digite a sigla do estado com 2 letras, ex.: SP.',
    });
  });

  it('pede o telefone quando está vazio', () => {
    const result = createSchoolSchema.safeParse({ name: 'Escola', phone: '', city: '', state: '' });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrors(result.error).phone).toBe('Digite o telefone ou WhatsApp da escola.');
  });
});
