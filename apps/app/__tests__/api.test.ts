import { postApi } from '../src/lib/api';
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
