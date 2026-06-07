import { useCallback, useRef, useState } from 'react';
import type { PanelPosition, DockSide } from './types';
import { DOCK_SNAP_THRESHOLD, HEADER_HEIGHT } from './types';

interface DragState {
  position: PanelPosition;
  isDragging: boolean;
  isDocked: boolean;
  dockSide: DockSide | null;
  panelRef: React.RefObject<HTMLDivElement | null>;
  handleProps: {
    onPointerDown: (e: React.PointerEvent) => void;
    style: React.CSSProperties;
  };
  setPosition: (pos: PanelPosition) => void;
  setDocked: (docked: boolean, side?: DockSide | null) => void;
  undock: () => void;
}

export function useDrag(): DragState {
  const [position, setPos] = useState<PanelPosition>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isDocked, setIsDocked] = useState(false);
  const [dockSide, setDockSide] = useState<DockSide | null>(null);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    elemX: number;
    elemY: number;
    pointerId: number;
  } | null>(null);

  const undock = useCallback(() => {
    setIsDocked(false);
    setDockSide(null);
  }, []);

  const setDocked = useCallback((docked: boolean, side?: DockSide | null) => {
    setIsDocked(docked);
    setDockSide(docked ? (side ?? null) : null);
  }, []);

  const setPosition = useCallback((pos: PanelPosition) => {
    setPos(pos);
  }, []);

  const handlePointerMove = (e: PointerEvent) => {
    if (!dragRef.current || !panelRef.current) return;

    const { startX, startY, elemX, elemY } = dragRef.current;
    let newX = elemX + (e.clientX - startX);
    let newY = elemY + (e.clientY - startY);

    const panel = panelRef.current;
    const rect = panel.getBoundingClientRect();
    newX = Math.max(0, Math.min(newX, window.innerWidth - rect.width - 1));
    newY = Math.max(HEADER_HEIGHT, Math.min(newY, window.innerHeight - rect.height - 1));

    panel.style.left = `${newX}px`;
    panel.style.top = `${newY}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.transform = 'none';
  };

  const handlePointerUp = (e: PointerEvent) => {
    if (!dragRef.current || !panelRef.current) return;

    const { pointerId } = dragRef.current;
    try {
      (e.target as HTMLElement).releasePointerCapture?.(pointerId);
    } catch {
      // Already released
    }

    setIsDragging(false);
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    document.body.classList.remove('dragging-panel');

    const panel = panelRef.current;
    const left = parseFloat(panel.style.left);
    const top = parseFloat(panel.style.top);

    if (!isNaN(left)) {
      setPos({ x: left, y: !isNaN(top) ? top : 0 });

      const rect = panel.getBoundingClientRect();
      const viewportW = window.innerWidth;

      if (left < DOCK_SNAP_THRESHOLD) {
        setIsDocked(true);
        setDockSide('left');
      } else if (left + rect.width > viewportW - DOCK_SNAP_THRESHOLD) {
        setIsDocked(true);
        setDockSide('right');
      } else {
        setIsDocked(false);
        setDockSide(null);
      }
    }

    dragRef.current = null;
  };

  function handlePointerDown(e: React.PointerEvent) {
    const panel = panelRef.current;
    if (!panel) return;

    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);

    const rect = panel.getBoundingClientRect();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      elemX: rect.left,
      elemY: rect.top,
      pointerId: e.pointerId,
    };

    if (isDocked) {
      const viewportW = window.innerWidth;
      const floatingX = dockSide === 'right' ? viewportW - rect.width - 20 : 20;
      panel.style.left = `${floatingX}px`;
      panel.style.top = `${rect.top}px`;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      dragRef.current.elemX = floatingX;
      dragRef.current.elemY = rect.top;
      setIsDocked(false);
      setDockSide(null);
    }

    setIsDragging(true);
    document.body.classList.add('dragging-panel');

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  }

  const handleProps = {
    onPointerDown: handlePointerDown,
    style: {
      touchAction: 'none',
      cursor: isDragging ? 'grabbing' : 'grab',
    } as React.CSSProperties,
  };

  return {
    position,
    isDragging,
    isDocked,
    dockSide,
    panelRef,
    handleProps,
    setPosition,
    setDocked,
    undock,
  };
}
