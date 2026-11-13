import { postApi, putApi } from '../src/lib/api';
import { readApiUrl } from '../src/lib/env';
import { supabaseMock } from '../test/supabaseMock';

jest.mock('../src/lib/supabase');
jest.mock('../src/lib/env', () => ({ readApiUrl: jest.fn(() => 'http://api.test') }));

const { mockReset, mockSession, mockSetSession } = supabaseMock;
const fetchMock = jest.fn();

beforeEach(() => {
  mockReset();
  fetchMock.mockReset();
  global.fetch = fetchMock;
});

function response(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

describe('postApi', () => {
  it('manda o token do usuário e o corpo em JSON', async () => {
    mockSetSession(mockSession());
    fetchMock.mockResolvedValueOnce(response(200, { importId: 'imp-1' }));
    expect(await postApi('/imports/students', { a: 1 })).toEqual({
      data: { importId: 'imp-1' },
      error: null,
    });
    expect(readApiUrl).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/imports/students', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer token-de-teste' },
      body: '{"a":1}',
    });
  });

  it('sem sessão: não chama a API', async () => {
    expect(await postApi('/x', {})).toEqual({
      data: null,
      error: { status: 401, code: 'unauthorized' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sem internet: status 0', async () => {
    mockSetSession(mockSession());
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await postApi('/x', {})).toEqual({ data: null, error: { status: 0, code: null } });
  });

  it('erro da API: status e o código do corpo', async () => {
    mockSetSession(mockSession());
    fetchMock.mockResolvedValueOnce(response(403, { error: 'forbidden' }));
    expect(await postApi('/x', {})).toEqual({
      data: null,
      error: { status: 403, code: 'forbidden' },
    });
  });
});

describe('putApi', () => {
  it('manda PUT com o token do usuário e o corpo em JSON', async () => {
    mockSetSession(mockSession());
    fetchMock.mockResolvedValueOnce(response(200, { id: 'plano-1' }));
    expect(await putApi('/students/a/tuition-plan', { amountCents: 15000 })).toEqual({
      data: { id: 'plano-1' },
      error: null,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://api.test/students/a/tuition-plan');
    expect(init.method).toBe('PUT');
    expect(init.body).toBe(JSON.stringify({ amountCents: 15000 }));
    expect((init.headers as Record<string, string>).authorization).toMatch(/^Bearer /);
  });

  it('erro da API vira status e código', async () => {
    mockSetSession(mockSession());
    fetchMock.mockResolvedValueOnce(response(400, { error: 'student_inactive' }));
    expect(await putApi('/x', {})).toEqual({
      data: null,
      error: { status: 400, code: 'student_inactive' },
    });
  });
});
