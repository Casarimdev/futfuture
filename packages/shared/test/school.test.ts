import { describe, expect, it } from 'vitest';
import {
  createSchoolSchema,
  fieldErrors,
  greeting,
  PHONE_INVALID_MESSAGE,
  toBrazilE164,
} from '../src';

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
        ownerFullName: '  Carla   Mendes ',
        name: '  Escolinha Bola de Ouro ',
        phone: '(12) 99123-4567',
        city: ' Taubaté ',
        state: 'sp',
      }),
    ).toEqual({
      ownerFullName: 'Carla Mendes',
      name: 'Escolinha Bola de Ouro',
      phone: '+5512991234567',
      city: 'Taubaté',
      state: 'SP',
    });
  });

  it('cidade e estado vazios viram null', () => {
    const data = createSchoolSchema.parse({
      ownerFullName: 'Carla Mendes',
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
      ownerFullName: 'Carla',
      name: ' ',
      phone: '9123',
      city: '',
      state: 'XX',
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrors(result.error)).toEqual({
      ownerFullName: 'Digite nome e sobrenome.',
      name: 'Digite o nome da escola.',
      phone: PHONE_INVALID_MESSAGE,
      state: 'Digite a sigla do estado com 2 letras, ex.: SP.',
    });
  });

  it('pede o telefone quando está vazio', () => {
    const result = createSchoolSchema.safeParse({
      ownerFullName: 'Carla Mendes',
      name: 'Escola',
      phone: '',
      city: '',
      state: '',
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrors(result.error).phone).toBe('Digite o telefone ou WhatsApp da escola.');
  });
});

describe('greeting', () => {
  const SAO_PAULO = 'America/Sao_Paulo';

  it.each([
    // 08:00 em São Paulo (UTC−3) = 11:00 UTC
    ['2026-11-04T11:00:00Z', 'Bom dia'],
    // 11:59 em São Paulo
    ['2026-11-04T14:59:00Z', 'Bom dia'],
    ['2026-11-04T15:00:00Z', 'Boa tarde'],
    ['2026-11-04T21:00:00Z', 'Boa noite'],
    // 23:59 em São Paulo, já 02:59 do dia seguinte em UTC
    ['2026-11-05T02:59:00Z', 'Boa noite'],
    // 00:30 em São Paulo: madrugada ainda é "Boa noite"
    ['2026-11-05T03:30:00Z', 'Boa noite'],
  ])('%s em São Paulo → %s', (iso, expected) => {
    expect(greeting(SAO_PAULO, new Date(iso))).toBe(expected);
  });

  it('usa o fuso da escola, não o do aparelho', () => {
    // 10:00 UTC: 7h em São Paulo, 19h em Tóquio.
    const now = new Date('2026-11-04T10:00:00Z');
    expect(greeting(SAO_PAULO, now)).toBe('Bom dia');
    expect(greeting('Asia/Tokyo', now)).toBe('Boa noite');
  });
});
