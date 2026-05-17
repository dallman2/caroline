import { renderHook, act } from '@testing-library/react';
import { expect, test, beforeEach } from 'vitest';
import { useDepthObserver } from './useDepthObserver';

beforeEach(() => {
  document.body.innerHTML = '';
  // Clear IntersectionObserver instances between tests
  const ObserverClass = window.IntersectionObserver as any;
  if (ObserverClass.instances) {
    ObserverClass.instances.length = 0;
  }
});

test('returns null when no depth sections exist', () => {
  const { result } = renderHook(() => useDepthObserver());
  expect(result.current).toBeNull();
});

test('returns 0 when depth-03 section intersects', () => {
  document.body.innerHTML = `
    <section class="depth" data-depth="03">03</section>
    <section class="depth" data-depth="02">02</section>
    <section class="depth" data-depth="01">01</section>
  `;

  const { result } = renderHook(() => useDepthObserver());

  const observer = (window.IntersectionObserver as any).instances[0];
  const depth03 = document.querySelector('[data-depth="03"]')!;

  act(() => {
    observer.callback([
      { target: depth03, isIntersecting: true },
    ]);
  });

  expect(result.current).toBe(0);
});

test('returns 1 when depth-02 section intersects', () => {
  document.body.innerHTML = `
    <section class="depth" data-depth="03">03</section>
    <section class="depth" data-depth="02">02</section>
    <section class="depth" data-depth="01">01</section>
  `;

  const { result } = renderHook(() => useDepthObserver());

  const observer = (window.IntersectionObserver as any).instances[0];
  const depth02 = document.querySelector('[data-depth="02"]')!;

  act(() => {
    observer.callback([
      { target: depth02, isIntersecting: true },
    ]);
  });

  expect(result.current).toBe(1);
});

test('returns 2 when depth-01 section intersects', () => {
  document.body.innerHTML = `
    <section class="depth" data-depth="03">03</section>
    <section class="depth" data-depth="02">02</section>
    <section class="depth" data-depth="01">01</section>
  `;

  const { result } = renderHook(() => useDepthObserver());

  const observer = (window.IntersectionObserver as any).instances[0];
  const depth01 = document.querySelector('[data-depth="01"]')!;

  act(() => {
    observer.callback([
      { target: depth01, isIntersecting: true },
    ]);
  });

  expect(result.current).toBe(2);
});
