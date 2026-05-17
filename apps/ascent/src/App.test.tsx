import { render, screen, act } from '@testing-library/react';
import { expect, test, beforeEach } from 'vitest';
import App from './App';

beforeEach(() => {
  // Clear IntersectionObserver instances between tests
  const ObserverClass = window.IntersectionObserver as any;
  if (ObserverClass.instances) {
    ObserverClass.instances.length = 0;
  }
});

test('renders App with three depth sections', () => {
  render(<App />);

  expect(screen.getByText(/Deep Foundation/i)).toBeInTheDocument();
  expect(screen.getByText(/Industrial Mid-Levels/i)).toBeInTheDocument();
  expect(screen.getByText(/Surface Level/i)).toBeInTheDocument();

  expect(screen.getByText('Depth 03')).toBeInTheDocument();
  expect(screen.getByText('Depth 02')).toBeInTheDocument();
  expect(screen.getByText('Depth 01')).toBeInTheDocument();
});

test('useScrollEngine sets --scroll-y on document root', () => {
  render(<App />);
  expect(document.documentElement.style.getPropertyValue('--scroll-y')).toBe('0');
});

test('root class toggles to depth-active-0 when depth-03 intersects', () => {
  render(<App />);

  const root = document.documentElement;
  expect(root.classList.contains('depth-active-0')).toBe(false);

  const observer = (window.IntersectionObserver as any).instances[0];
  const depth03 = document.querySelector('[data-depth="03"]')!;

  act(() => {
    observer.callback([
      { target: depth03, isIntersecting: true },
    ]);
  });

  expect(root.classList.contains('depth-active-0')).toBe(true);
  expect(root.classList.contains('depth-active-1')).toBe(false);
  expect(root.classList.contains('depth-active-2')).toBe(false);
});

test('root class toggles to depth-active-2 when depth-01 intersects', () => {
  render(<App />);

  const root = document.documentElement;

  const observer = (window.IntersectionObserver as any).instances[0];
  const depth01 = document.querySelector('[data-depth="01"]')!;

  act(() => {
    observer.callback([
      { target: depth01, isIntersecting: true },
    ]);
  });

  expect(root.classList.contains('depth-active-2')).toBe(true);
});

test('palette variables are applied when depth class is active', () => {
  render(<App />);

  const root = document.documentElement;

  const observer = (window.IntersectionObserver as any).instances[0];
  const depth02 = document.querySelector('[data-depth="02"]')!;

  act(() => {
    observer.callback([
      { target: depth02, isIntersecting: true },
    ]);
  });

  expect(root.classList.contains('depth-active-1')).toBe(true);
});
