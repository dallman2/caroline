import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDrag } from '../useDrag';
import { HEADER_HEIGHT } from '../types';

function makePointerEvent(type: string, clientX: number, clientY: number, pointerId = 1): PointerEvent {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId,
    pointerType: 'mouse',
  });
  Object.defineProperty(event, 'clientX', { value: clientX, configurable: true });
  Object.defineProperty(event, 'clientY', { value: clientY, configurable: true });
  return event;
}

describe('useDrag', () => {
  let mockPanel: HTMLDivElement;

  beforeEach(() => {
    mockPanel = document.createElement('div');
    mockPanel.getBoundingClientRect = () => ({
      left: 100, top: 200, right: 420, bottom: 500,
      width: 320, height: 300, x: 100, y: 200, toJSON: () => ({}),
    });
    mockPanel.style.left = '100px';
    mockPanel.style.top = '200px';
    window.innerWidth = 1440;
    window.innerHeight = 900;
  });

  afterEach(() => {
    mockPanel.remove();
  });

  it('returns initial state: floating, not dragging', () => {
    const { result } = renderHook(() => useDrag());
    expect(result.current.isDragging).toBe(false);
    expect(result.current.isDocked).toBe(false);
    expect(result.current.dockSide).toBeNull();
    expect(result.current.position).toEqual({ x: 0, y: 0 });
  });

  it('handleProps returns grab cursor and touchAction none', () => {
    const { result } = renderHook(() => useDrag());
    expect(result.current.handleProps.style.cursor).toBe('grab');
    expect(result.current.handleProps.style.touchAction).toBe('none');
  });

  it('setPosition updates position state', () => {
    const { result } = renderHook(() => useDrag());
    act(() => result.current.setPosition({ x: 400, y: 300 }));
    expect(result.current.position).toEqual({ x: 400, y: 300 });
  });

  it('setDocked updates docked state', () => {
    const { result } = renderHook(() => useDrag());
    act(() => result.current.setDocked(true, 'right'));
    expect(result.current.isDocked).toBe(true);
    expect(result.current.dockSide).toBe('right');
  });

  it('setDocked(false) clears docked state', () => {
    const { result } = renderHook(() => useDrag());
    act(() => result.current.setDocked(true, 'left'));
    act(() => result.current.setDocked(false));
    expect(result.current.isDocked).toBe(false);
    expect(result.current.dockSide).toBeNull();
  });

  it('undock clears both docked and dockSide', () => {
    const { result } = renderHook(() => useDrag());
    act(() => result.current.setDocked(true, 'left'));
    act(() => result.current.undock());
    expect(result.current.isDocked).toBe(false);
    expect(result.current.dockSide).toBeNull();
  });

  it('drag sets isDragging to true', () => {
    const { result } = renderHook(() => useDrag());
    const ref = result.current.panelRef as React.MutableRefObject<HTMLDivElement | null>;
    ref.current = mockPanel;

    const handle = document.createElement('div');
    let capturedPointerId = -1;
    handle.setPointerCapture = (id: number) => { capturedPointerId = id; };

    act(() => {
      result.current.handleProps.onPointerDown({
        clientX: 150, clientY: 250, pointerId: 1,
        currentTarget: handle,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent);
    });

    expect(result.current.isDragging).toBe(true);
    expect(capturedPointerId).toBe(1);
  });

  it('pointermove updates panel style via window listener', () => {
    const { result } = renderHook(() => useDrag());
    const ref = result.current.panelRef as React.MutableRefObject<HTMLDivElement | null>;
    ref.current = mockPanel;

    const handle = document.createElement('div');
    handle.setPointerCapture = () => {};

    act(() => {
      result.current.handleProps.onPointerDown({
        clientX: 100, clientY: 200, pointerId: 1,
        currentTarget: handle,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent);
    });

    act(() => {
      window.dispatchEvent(makePointerEvent('pointermove', 300, 400));
    });

    expect(mockPanel.style.left).toBe('300px');
    expect(mockPanel.style.top).toBe('400px');
  });

  it('boundary clamps left edge to 0', () => {
    const { result } = renderHook(() => useDrag());
    const ref = result.current.panelRef as React.MutableRefObject<HTMLDivElement | null>;
    ref.current = mockPanel;
    mockPanel.style.left = '50px';

    const handle = document.createElement('div');
    handle.setPointerCapture = () => {};

    act(() => {
      result.current.handleProps.onPointerDown({
        clientX: 50, clientY: 200, pointerId: 1,
        currentTarget: handle,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent);
    });

    act(() => {
      window.dispatchEvent(makePointerEvent('pointermove', -100, 200));
    });

    expect(mockPanel.style.left).toBe('0px');
  });

  it('boundary clamps right edge to viewport width minus panel width', () => {
    const { result } = renderHook(() => useDrag());
    const ref = result.current.panelRef as React.MutableRefObject<HTMLDivElement | null>;
    ref.current = mockPanel;

    const handle = document.createElement('div');
    handle.setPointerCapture = () => {};

    act(() => {
      result.current.handleProps.onPointerDown({
        clientX: 100, clientY: 200, pointerId: 1,
        currentTarget: handle,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent);
    });

    act(() => {
      window.dispatchEvent(makePointerEvent('pointermove', 2000, 200));
    });

    const expectedRight = window.innerWidth - mockPanel.getBoundingClientRect().width - 1;
    expect(mockPanel.style.left).toBe(`${expectedRight}px`);
  });

  it('boundary clamps top edge to HEADER_HEIGHT', () => {
    const { result } = renderHook(() => useDrag());
    const ref = result.current.panelRef as React.MutableRefObject<HTMLDivElement | null>;
    ref.current = mockPanel;

    const handle = document.createElement('div');
    handle.setPointerCapture = () => {};

    act(() => {
      result.current.handleProps.onPointerDown({
        clientX: 100, clientY: 200, pointerId: 1,
        currentTarget: handle,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent);
    });

    act(() => {
      window.dispatchEvent(makePointerEvent('pointermove', 100, -100));
    });

    expect(mockPanel.style.top).toBe(`${HEADER_HEIGHT}px`);
  });

  it('pointerup finalizes isDragging to false', () => {
    const { result } = renderHook(() => useDrag());
    const ref = result.current.panelRef as React.MutableRefObject<HTMLDivElement | null>;
    ref.current = mockPanel;
    mockPanel.style.left = '300px';
    mockPanel.style.top = '400px';

    const handle = document.createElement('div');
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};

    act(() => {
      result.current.handleProps.onPointerDown({
        clientX: 100, clientY: 200, pointerId: 1,
        currentTarget: handle,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent);
    });

    act(() => {
      window.dispatchEvent(makePointerEvent('pointerup', 300, 400));
    });

    expect(result.current.isDragging).toBe(false);
  });

  it('docked panel undocks on drag-start', () => {
    const { result } = renderHook(() => useDrag());
    const ref = result.current.panelRef as React.MutableRefObject<HTMLDivElement | null>;
    ref.current = mockPanel;

    act(() => result.current.setDocked(true, 'left'));

    const handle = document.createElement('div');
    handle.setPointerCapture = () => {};

    act(() => {
      result.current.handleProps.onPointerDown({
        clientX: 20, clientY: 200, pointerId: 1,
        currentTarget: handle,
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as React.PointerEvent);
    });

    expect(result.current.isDocked).toBe(false);
    expect(result.current.dockSide).toBeNull();
    expect(mockPanel.style.left).toBe('20px');
  });
});
