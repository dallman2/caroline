import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { DepthSection } from './DepthSection';

test('renders with correct depth class and content', () => {
  render(
    <DepthSection
      depth="03"
      label="Depth 03"
      title="The Deep Foundation"
      description="Raw ideation, manual refinement."
    />,
  );

  const section = document.querySelector('section');
  expect(section).toHaveClass('depth');
  expect(section).toHaveClass('depth--03');
  expect(section).toHaveAttribute('data-depth', '03');

  expect(screen.getByText('Depth 03')).toBeInTheDocument();
  expect(screen.getByText('The Deep Foundation')).toBeInTheDocument();
  expect(screen.getByText('Raw ideation, manual refinement.')).toBeInTheDocument();
});

test('renders depth--02 class when depth prop is 02', () => {
  render(
    <DepthSection
      depth="02"
      label="Depth 02"
      title="Mid-Levels"
      description="Agentic scaffolding."
    />,
  );

  const section = document.querySelector('section');
  expect(section).toHaveClass('depth--02');
});

test('renders depth--01 class when depth prop is 01', () => {
  render(
    <DepthSection
      depth="01"
      label="Depth 01"
      title="Surface"
      description="High-speed execution."
    />,
  );

  const section = document.querySelector('section');
  expect(section).toHaveClass('depth--01');
});
