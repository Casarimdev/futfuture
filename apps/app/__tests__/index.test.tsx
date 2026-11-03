import { render, screen } from '@testing-library/react-native';
import HomeScreen from '../src/app/index';

describe('HomeScreen', () => {
  it('mostra o nome FUTFuture', async () => {
    await render(<HomeScreen />);

    expect(screen.getByText('FUTFuture')).toBeOnTheScreen();
  });
});
