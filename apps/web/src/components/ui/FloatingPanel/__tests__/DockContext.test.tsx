import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { DockContextProvider } from '../DockContext';
import { useDockContext } from '../useDockContext';
import { HEADER_HEIGHT, HANDLE_HEIGHT } from '../types';
import React from 'react';

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(DockContextProvider, null, children);
}

describe('DockContext', () => {
  beforeEach(() => {
    window.innerWidth = 1440;
    window.innerHeight = 900;
  });

  describe('register and unregister', () => {
    it('registers a panel and returns layout', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });

      act(() => {
        result.current!.register('panel-a', { side: 'left', collapsed: false });
      });

      const layout = result.current!.getLayout('panel-a');
      expect(layout).not.toBeNull();
      expect(layout!.top).toBe(HEADER_HEIGHT);
      expect(layout!.height).toBe(844);
    });

    it('dockedPanelCount returns 0 with no panels', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });
      expect(result.current!.dockedPanelCount('left')).toBe(0);
      expect(result.current!.dockedPanelCount('right')).toBe(0);
    });

    it('dockedPanelCount returns count per side', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });

      act(() => {
        result.current!.register('a', { side: 'left', collapsed: false });
        result.current!.register('b', { side: 'left', collapsed: false });
        result.current!.register('c', { side: 'right', collapsed: false });
      });

      expect(result.current!.dockedPanelCount('left')).toBe(2);
      expect(result.current!.dockedPanelCount('right')).toBe(1);
    });

    it('unregister removes panel and returns null layout', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });

      act(() => result.current!.register('p', { side: 'left', collapsed: false }));
      expect(result.current!.dockedPanelCount('left')).toBe(1);

      act(() => result.current!.unregister('p'));
      expect(result.current!.dockedPanelCount('left')).toBe(0);
      expect(result.current!.getLayout('p')).toBeNull();
    });
  });

  describe('layout computation', () => {
    it('two panels on same side split vertical space equally', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });

      act(() => {
        result.current!.register('a', { side: 'left', collapsed: false });
        result.current!.register('b', { side: 'left', collapsed: false });
      });

      const layoutA = result.current!.getLayout('a')!;
      const layoutB = result.current!.getLayout('b')!;

      expect(layoutA.top).toBe(HEADER_HEIGHT);
      expect(layoutA.height).toBe(422);
      expect(layoutB.top).toBe(HEADER_HEIGHT + 422);
      expect(layoutB.height).toBe(422);
    });

    it('panels on different sides each get full height', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });

      act(() => {
        result.current!.register('a', { side: 'left', collapsed: false });
        result.current!.register('b', { side: 'right', collapsed: false });
      });

      const layoutA = result.current!.getLayout('a')!;
      const layoutB = result.current!.getLayout('b')!;

      expect(layoutA.height).toBe(844);
      expect(layoutB.height).toBe(844);
    });

    it('collapsed panel shrinks to 40px, expanded panel fills remainder', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });

      act(() => {
        result.current!.register('a', { side: 'left', collapsed: false });
        result.current!.register('b', { side: 'left', collapsed: true });
      });

      const layoutA = result.current!.getLayout('a')!;
      const layoutB = result.current!.getLayout('b')!;

      expect(layoutA.top).toBe(HEADER_HEIGHT);
      expect(layoutA.height).toBe(804);
      expect(layoutB.top).toBe(HEADER_HEIGHT + 804);
      expect(layoutB.height).toBe(HANDLE_HEIGHT);
    });

    it('unregistering one panel lets the other expand', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });

      act(() => {
        result.current!.register('a', { side: 'left', collapsed: false });
        result.current!.register('b', { side: 'left', collapsed: false });
      });

      act(() => result.current!.unregister('b'));

      const layoutA = result.current!.getLayout('a')!;
      expect(layoutA.height).toBe(844);
    });

    it('re-registering with same id overwrites previous entry', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });

      act(() => result.current!.register('a', { side: 'left', collapsed: false }));
      expect(result.current!.dockedPanelCount('left')).toBe(1);

      act(() => result.current!.register('a', { side: 'right', collapsed: false }));
      expect(result.current!.dockedPanelCount('left')).toBe(0);
      expect(result.current!.dockedPanelCount('right')).toBe(1);
    });

    it('layout recalculates on viewport resize', () => {
      const { result } = renderHook(() => useDockContext(), { wrapper });

      act(() => result.current!.register('a', { side: 'left', collapsed: false }));

      const layout900 = result.current!.getLayout('a')!;
      expect(layout900.height).toBe(844);

      window.innerHeight = 700;

      const layout700 = result.current!.getLayout('a')!;
      expect(layout700.height).toBe(644);
    });
  });
});
