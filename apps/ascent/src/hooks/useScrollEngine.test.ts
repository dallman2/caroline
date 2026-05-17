import { renderHook } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { useScrollEngine } from './useScrollEngine';

test('sets --scroll-y CSS variable on document root', () => {
  const setPropertySpy = vi.spyOn(document.documentElement.style, 'setProperty');

  renderHook(() => useScrollEngine());

  expect(setPropertySpy).toHaveBeenCalledWith('--scroll-y', String(window.scrollY));
  setPropertySpy.mockRestore();
});
