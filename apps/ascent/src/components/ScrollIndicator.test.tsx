import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { ScrollIndicator } from './ScrollIndicator';

test('renders scroll up chevron', () => {
  render(<ScrollIndicator />);
  expect(screen.getByText('scroll up to ascend')).toBeInTheDocument();
});
