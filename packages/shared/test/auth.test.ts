import { describe, expect, it } from 'vitest';
import {
  fieldErrors,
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

  it('recusa senha com menos de 8 caracteres', () => {
    const result = signUpSchema.safeParse({ email: 'dono@escolinha.test', password: '1234567' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({
        password: 'A senha precisa ter pelo menos 8 caracteres.',
      });
    }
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
      password: 'curta',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(Object.keys(fieldErrors(result.error)).sort()).toEqual(['code', 'password']);
    }
  });
});
