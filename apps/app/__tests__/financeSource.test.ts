import { demoFinanceSource } from '../src/finance/demoFinance';
import { financeSource, realFinanceSource } from '../src/finance/financeSummary';
import { isDemoMode } from '../src/lib/env';

jest.mock('../src/lib/env', () => ({ isDemoMode: jest.fn(() => false) }));

describe('financeSource', () => {
  it('modo demonstração: a fonte fictícia', () => {
    jest.mocked(isDemoMode).mockReturnValue(true);
    expect(financeSource()).toBe(demoFinanceSource);
  });

  it('sem modo demonstração: a fonte real, que até a tarefa 10 não tem nada', async () => {
    jest.mocked(isDemoMode).mockReturnValue(false);
    expect(financeSource()).toBe(realFinanceSource);
    await expect(
      realFinanceSource({ schoolId: 'escola-a', today: '2026-11-09', activeStudents: [] }),
    ).resolves.toBeNull();
  });
});
