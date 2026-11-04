// O mock que o Jest usa no lugar de src/lib/supabase (o arquivo em src/lib/__mocks__).
// Importar o __mocks__ direto daria outra instância; por isso o requireMock.
// Os testes precisam chamar jest.mock('../src/lib/supabase').
export const supabaseMock =
  jest.requireMock<typeof import('../src/lib/__mocks__/supabase')>('../src/lib/supabase');
