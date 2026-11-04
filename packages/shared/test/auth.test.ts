import { describe, expect, it } from 'vitest';
import {
  fieldErrors,
  PASSWORD_RULE_MESSAGE,
  otpCodeSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from '../src';

describe('signUpSchema', () => {
  it('aceita e-mail e senha válidos e normaliza o e-mail', () => {
    const result = signUpSchema.parse({ email: '  Dono@Escolinha.Test ', password: 'bola-1234' });
    expect(result).toEqual({ email: 'dono@escolinha.test', password: 'bola-1234' });
  });

  it('usa a mensagem combinada com o painel', () => {
    expect(PASSWORD_RULE_MESSAGE).toBe('Use pelo menos 8 caracteres, com letras e números.');
  });

  it.each([
    ['curta', 'bola123'],
    ['só letras', 'bolabolabola'],
    ['só números', '12345678'],
    ['sem letra nem número', '!!!!!!!!'],
  ])('recusa senha %s', (_case, password) => {
    const result = signUpSchema.safeParse({ email: 'dono@escolinha.test', password });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({ password: PASSWORD_RULE_MESSAGE });
    }
  });

  it.each(['bola1234', 'Escolinha2026', 'a1b2c3d4!'])('aceita %j', (password) => {
    expect(signUpSchema.safeParse({ email: 'dono@escolinha.test', password }).success).toBe(true);
  });

  it('diz o que falta quando os campos estão vazios', () => {
    const result = signUpSchema.safeParse({ email: '', password: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({
        email: 'Digite seu e-mail.',
        password: 'Digite sua senha.',
      });
    }
  });

  it('recusa e-mail incompleto', () => {
    const result = signUpSchema.safeParse({ email: 'dono@', password: 'bola-1234' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error).email).toMatch(/incompleto/);
    }
  });
});

describe('signInSchema', () => {
  it('não cobra o tamanho mínimo da senha no login', () => {
    expect(signInSchema.safeParse({ email: 'dono@escolinha.test', password: '123' }).success).toBe(
      true,
    );
  });
});

describe('otpCodeSchema', () => {
  it('aceita 6 números, mesmo com espaços', () => {
    expect(otpCodeSchema.parse('123 456')).toBe('123456');
  });

  it.each(['12345', '1234567', 'abcdef', ''])('recusa %j', (code) => {
    expect(otpCodeSchema.safeParse(code).success).toBe(false);
  });
});

describe('resetPasswordSchema', () => {
  it('exige código e nova senha válidos', () => {
    const result = resetPasswordSchema.safeParse({
      email: 'dono@escolinha.test',
      code: '12',
      password: 'curta1',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(Object.keys(fieldErrors(result.error)).sort()).toEqual(['code', 'password']);
    }
  });
});
