import type { Editor } from 'tldraw';

export interface BoundingBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export async function captureCanvasRegion(
  editor: Editor,
  bounds: BoundingBox,
): Promise<Blob> {
  const canvasElement = editor.getContainer().querySelector('canvas');
  if (!canvasElement) {
    throw new Error('Canvas element not found in tldraw container');
  }

  const dpr = window.devicePixelRatio || 1;
  const offscreen = document.createElement('canvas');
  offscreen.width = bounds.w * dpr;
  offscreen.height = bounds.h * dpr;

  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to get 2d context for offscreen canvas');
  }

  ctx.drawImage(
    canvasElement,
    bounds.x * dpr,
    bounds.y * dpr,
    bounds.w * dpr,
    bounds.h * dpr,
    0,
    0,
    bounds.w * dpr,
    bounds.h * dpr,
  );

  return new Promise<Blob>((resolve, reject) => {
    offscreen.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to create blob from offscreen canvas'));
      }
    }, 'image/png');
  });
}
