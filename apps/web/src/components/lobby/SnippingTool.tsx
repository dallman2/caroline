import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import type { Editor } from 'tldraw';
import { promoteCanvasRegion } from '../../services/canvas/promote';
import styles from './SnippingTool.module.css';

interface SnippingToolProps {
  editor: Editor;
  onClose: () => void;
}

export const SnippingTool: React.FC<SnippingToolProps> = ({ editor, onClose }) => {
  const [dragging, setDragging] = useState(false);
  const [startPoint, setStartPoint] = useState({ x: 0, y: 0 });
  const [endPoint, setEndPoint] = useState({ x: 0, y: 0 });
  const [promoting, setPromoting] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);

  const bounds = useMemo(() => dragging ? {
    x: Math.min(startPoint.x, endPoint.x),
    y: Math.min(startPoint.y, endPoint.y),
    w: Math.abs(endPoint.x - startPoint.x),
    h: Math.abs(endPoint.y - startPoint.y),
  } : null, [dragging, startPoint.x, startPoint.y, endPoint.x, endPoint.y]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDragging(true);
    setStartPoint({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    setEndPoint({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragging) return;
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return;
    setEndPoint({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  }, [dragging]);

  const handlePointerUp = useCallback(() => {
    if (!dragging || !bounds) return;
    if (bounds.w < 10 || bounds.h < 10) {
      setDragging(false);
      return;
    }
    setDragging(false);
  }, [dragging, bounds]);

  const handlePromote = useCallback(async () => {
    if (!bounds || bounds.w < 10 || bounds.h < 10) return;
    setPromoting(true);
    try {
      await promoteCanvasRegion(editor, bounds);
      onClose();
    } catch (err) {
      console.error('Failed to promote canvas region:', err);
    } finally {
      setPromoting(false);
    }
  }, [bounds, editor, onClose]);

  const handleCancel = useCallback(() => {
    setDragging(false);
    setStartPoint({ x: 0, y: 0 });
    setEndPoint({ x: 0, y: 0 });
    onClose();
  }, [onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleCancel]);

  const dimensions = bounds && bounds.w >= 10 && bounds.h >= 10
    ? `${Math.round(bounds.w)} × ${Math.round(bounds.h)}`
    : null;

  return (
    <div
      ref={overlayRef}
      className={styles.overlay}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      style={{ touchAction: 'none' }}
    >
      {bounds && bounds.w >= 10 && bounds.h >= 10 && (
        <>
          <div
            className={styles.selection}
            style={{
              left: bounds.x,
              top: bounds.y,
              width: bounds.w,
              height: bounds.h,
            }}
          />
          {dimensions && (
            <div
              className={styles.dimensions}
              style={{
                left: bounds.x,
                top: bounds.y - 24,
              }}
            >
              {dimensions}
            </div>
          )}
          <div className={styles.actions}>
            <button
              className={styles.promoteBtn}
              onClick={handlePromote}
              disabled={promoting}
            >
              {promoting ? 'Promoting...' : 'Promote'}
            </button>
            <button className={styles.cancelBtn} onClick={handleCancel}>
              Cancel
            </button>
          </div>
        </>
      )}
      {!dragging && !bounds && (
        <div className={styles.hint}>
          Click and drag to select a region of the canvas to promote
        </div>
      )}
    </div>
  );
};
