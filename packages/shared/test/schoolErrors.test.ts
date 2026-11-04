import { describe, expect, it } from 'vitest';
import {
  createSchoolErrorMessage,
  isAlreadyOwnerError,
  NETWORK_ERROR_MESSAGE,
  UNKNOWN_ERROR_MESSAGE,
} from '../src';

describe('isAlreadyOwnerError', () => {
  it('reconhece o hint do create_school', () => {
    expect(isAlreadyOwnerError({ code: 'P0001', hint: 'already_owner' })).toBe(true);
    expect(isAlreadyOwnerError({ code: 'P0001', hint: '' })).toBe(false);
  });
});

describe('createSchoolErrorMessage', () => {
  it('sem resposta do servidor → mensagem de internet', () => {
    expect(createSchoolErrorMessage({ code: '' }, 0)).toBe(NETWORK_ERROR_MESSAGE);
  });

  it('formato recusado pelo banco → pede para conferir telefone e estado', () => {
    expect(createSchoolErrorMessage({ code: '23514' }, 400)).toMatch(/telefone/);
  });

  it('qualquer outro erro → mensagem neutra', () => {
    expect(createSchoolErrorMessage({ code: 'XX000' }, 500)).toBe(UNKNOWN_ERROR_MESSAGE);
  });
});
