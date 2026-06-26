/* eslint-disable no-restricted-syntax */
import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import type { Editor } from 'tldraw';
import { captureCanvasRegion } from '../../services/canvas/capture';
import { StorageService } from '../../services/storage.service';

interface SnippingToolProps {
  editor: Editor;
  lobbyId: string;
  onClose: () => void;
}

export const SnippingTool: React.FC<SnippingToolProps> = ({ editor, lobbyId, onClose }) => {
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
      const blob = await captureCanvasRegion(editor, bounds);
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const token = StorageService.getItem('caroline_token');
      const res = await fetch(`/api/v1/canvas/lobby/${lobbyId}/promote`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ bounds, imageDataUrl: dataUrl }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        console.error('Promote request failed:', (errBody as Record<string, unknown>).error || res.status);
      }
    } catch (err) {
      console.error('Failed to promote canvas region:', err);
    } finally {
      setPromoting(false);
      onClose();
    }
  }, [bounds, editor, lobbyId, onClose]);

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
      className="absolute inset-0 z-50 cursor-crosshair bg-black/15"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      style={{ touchAction: 'none' }}
    >
      {bounds && bounds.w >= 10 && bounds.h >= 10 && (
        <>
          <div
            className="absolute border-2 border-dashed border-primary bg-primary/10 pointer-events-none"
            style={{
              left: bounds.x,
              top: bounds.y,
              width: bounds.w,
              height: bounds.h,
            }}
          />
          {dimensions && (
            <div
              className="absolute px-2 py-0.5 bg-bg text-text-h text-xs rounded-sm font-mono pointer-events-none"
              style={{
                left: bounds.x,
                top: bounds.y - 24,
              }}
            >
              {dimensions}
            </div>
          )}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2 z-50">
            <button
              className="px-5 py-2 bg-primary text-white border-none rounded-md text-sm font-semibold cursor-pointer transition-opacity disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-90"
              onClick={handlePromote}
              disabled={promoting}
            >
              {promoting ? 'Promoting...' : 'Promote'}
            </button>
            <button className="px-5 py-2 bg-border text-text border border-border rounded-md text-sm cursor-pointer hover:bg-border" onClick={handleCancel}>
              Cancel
            </button>
          </div>
        </>
      )}
      {!dragging && !bounds && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-text text-sm text-center pointer-events-none">
          Click and drag to select a region of the canvas to promote
        </div>
      )}
    </div>
  );
};
