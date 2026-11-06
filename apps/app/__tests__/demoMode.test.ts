import { isDemoMode } from '../src/lib/env';

describe('isDemoMode', () => {
  it('liga só com EXPO_PUBLIC_DEMO_MODE=true', () => {
    expect(isDemoMode({ publicEnv: { EXPO_PUBLIC_DEMO_MODE: 'true' } })).toBe(true);
    expect(isDemoMode({ publicEnv: { EXPO_PUBLIC_DEMO_MODE: 'false' } })).toBe(false);
    expect(isDemoMode({ publicEnv: { EXPO_PUBLIC_DEMO_MODE: '1' } })).toBe(false);
    expect(isDemoMode({ publicEnv: {} })).toBe(false);
    expect(isDemoMode(undefined)).toBe(false);
  });
});
