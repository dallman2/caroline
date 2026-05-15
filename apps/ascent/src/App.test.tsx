import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import App from './App';

test('renders App with three depth sections', () => {
  render(<App />);

  expect(screen.getByText(/Deep Foundation/i)).toBeInTheDocument();
  expect(screen.getByText(/Industrial Mid-Levels/i)).toBeInTheDocument();
  expect(screen.getByText(/Surface Level/i)).toBeInTheDocument();

  expect(screen.getByText('Depth 03')).toBeInTheDocument();
  expect(screen.getByText('Depth 02')).toBeInTheDocument();
  expect(screen.getByText('Depth 01')).toBeInTheDocument();
});
